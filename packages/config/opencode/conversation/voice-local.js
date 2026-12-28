import { Buffer } from "node:buffer"
import { execFile, spawn } from "node:child_process"
import { stat } from "node:fs/promises"
import { homedir } from "node:os"
import { basename, dirname, isAbsolute, join } from "node:path"
import { deviceEnvironment, inspectDevice } from "./voice-devices.js"

export function localEnvironment(source) {
  const env = { LC_ALL: "C" }
  for (const key of [
    "PATH", "HOME", "USERPROFILE", "SystemRoot", "WINDIR", "LOCALAPPDATA", "TMP", "TEMP", "TMPDIR",
    "LD_LIBRARY_PATH", "DYLD_LIBRARY_PATH", "XDG_RUNTIME_DIR", "XDG_CACHE_HOME", "CUDA_PATH",
    "CUDA_VISIBLE_DEVICES", "HIP_VISIBLE_DEVICES", "ROCR_VISIBLE_DEVICES", "GGML_VK_VISIBLE_DEVICES",
    "VK_ICD_FILENAMES", "VK_DRIVER_FILES", "VULKAN_SDK", "GGML_METAL_PATH_RESOURCES",
  ]) if (source[key] !== undefined) env[key] = source[key]
  return env
}

function output(command, args, env, signal) {
  return new Promise((resolve) => {
    execFile(command, args, { env, signal, timeout: 3000, maxBuffer: 256 * 1024, windowsHide: true },
      (error, stdout, stderr) => resolve(error ? "" : stdout || stderr))
  })
}

let lastProbe
async function devices(signal) {
  if (lastProbe && Date.now() - lastProbe.time < 30000) return lastProbe.env
  const env = localEnvironment(process.env)
  if (process.platform === "darwin") return env // Metal is enumerated directly by ggml.
  const [vulkan, nvidia] = await Promise.all([
    output("vulkaninfo", ["--summary"], env, signal),
    output("nvidia-smi", ["--query-gpu=uuid,name,memory.free", "--format=csv,noheader,nounits"], env, signal),
  ])
  signal.throwIfAborted()
  lastProbe = { time: Date.now(), env: deviceEnvironment(vulkan, nvidia, env) }
  return lastProbe.env
}

const validBinary = (path) => typeof path === "string" && isAbsolute(path) && /^whisper-cli(?:\.exe)?$/i.test(basename(path))
const validModel = (path) => typeof path === "string" && isAbsolute(path) && /\.bin$/i.test(path) && !/[\r\n]/.test(path)

export function validLocal(config) {
  return validBinary(config.binary) && validModel(config.file)
}

function expand(value) {
  const path = value?.trim().replace(/^(["'])(.*)\1$/, "$2")
  return path?.startsWith("~/") ? join(homedir(), path.slice(2)) : path
}

export async function configureLocal(ctx, current) {
  const dialog = ctx.ui.dialog
  const binary = expand(await dialog.prompt({
    title: "Local whisper.cpp", description: "Path to a GPU build of whisper-cli (1.9.6 or compatible).",
    value: current?.binary || Bun.which("whisper-cli") || undefined,
    placeholder: process.platform === "win32" ? "C:\\whisper\\whisper-cli.exe" : "/usr/local/bin/whisper-cli",
  }))
  if (!binary) return
  if (!validBinary(binary) || !await stat(binary).then((entry) => entry.isFile(), () => false)) {
    return dialog.alert({ title: "whisper-cli not found", message: "Choose an absolute path to whisper-cli from whisper.cpp." })
  }
  const file = expand(await dialog.prompt({
    title: "Whisper model", description: "Local ggml .bin path. Choose multilingual weights for Chinese.",
    value: current?.file,
    placeholder: "~/models/ggml-large-v3-turbo-q5_0.bin",
  }))
  if (!file) return
  if (!validModel(file) || !await stat(file).then((entry) => entry.isFile(), () => false)) {
    return dialog.alert({ title: "Model not found", message: "Choose a local whisper.cpp .bin file." })
  }
  const policy = await dialog.select({
    title: "Local acceleration",
    options: [
      { title: "GPU only", description: "Stop if no GPU can be verified", value: "gpu" },
      { title: "GPU first", description: "Allow CPU only as a last resort", value: "fallback" },
    ],
  })
  if (!policy) return
  const allowed = await dialog.confirm({
    title: "Keep audio on this device?",
    message: "Run " + binary + " with " + file + ". Audio goes only to this local process. The draft receives the transcript.",
    label: { confirm: "Allow", cancel: "Cancel" },
  })
  if (!allowed) return
  const help = await output(binary, ["--help"], localEnvironment(process.env))
  if (!["--device", "--no-gpu", "--output-json", "--ov-e-device"].every((flag) => help.includes(flag))) {
    return dialog.alert({ title: "Incompatible whisper-cli", message: "Use whisper.cpp 1.9.6 or a compatible GPU build." })
  }
  return { kind: "local", binary, file, allowCPU: policy === "fallback" }
}

function transcript(output) {
  // Some builds also print diagnostics on stdout. Never insert those into a draft.
  const invalid = new Error("Invalid local transcript")
  let data
  try {
    data = JSON.parse(output)
  } catch {
    throw invalid
  }
  if (!Array.isArray(data?.transcription)) throw invalid
  return data.transcription.map((part) => {
    if (typeof part?.text !== "string") throw invalid
    return part.text
  }).join("").replaceAll("\r\n", "\n")
}

// The CLI initializes before reading stdin. Keep the pipe empty until release
// and until the decoder and weight buffer on the selected device are verified.
function openWorker(config, signal, index, launch, env, discover) {
  const device = index === null ? ["--no-gpu"] : ["--device", String(index), "-oved", "GPU"]
  const child = launch(config.binary, [
    ...device, "-m", config.file, "-l", "auto", "-nt", "-oj", "-of", "-", "-f", "-",
  ], { env, cwd: dirname(config.binary), windowsHide: true, stdio: ["pipe", "pipe", "pipe"] })
  const ready = Promise.withResolvers()
  const exit = Promise.withResolvers()
  let log = ""
  let text = ""
  let closed = false
  let initialized = false
  let stopped = false
  const stop = () => {
    if (!closed && !stopped) {
      stopped = true
      child.kill("SIGKILL")
    }
    return exit.promise
  }
  const timer = setTimeout(stop, 30000)
  signal.addEventListener("abort", stop, { once: true })
  child.on("error", stop)
  child.stdin.on("error", stop)
  child.stdout.setEncoding("utf8")
  child.stdout.on("data", (chunk) => {
    text += chunk
    if (text.length > 64000) void stop()
  })
  child.stderr.setEncoding("utf8")
  child.stderr.on("data", (chunk) => {
    if (initialized || stopped) return
    log += chunk
    if (log.length > 65536) return void stop()
    // ggml reports its inventory before loading weights. On a CPU-only build
    // or a hybrid laptop, stop the probe as soon as a better order is known.
    if (discover && /^whisper_init_with_params_no_state: devices\s*=\s*\d+\r?\n/m.test(log)) {
      discover = false
      const { order } = inspectDevice(log, index)
      if (order && order[0] !== index) return void stop()
    }
    if (!/^whisper_init_state: compute buffer \(decode\)[^\r\n]*\r?\n/m.test(log)) return
    initialized = true
    clearTimeout(timer)
    ready.resolve(inspectDevice(log, index))
  })
  child.on("close", (code) => {
    closed = true
    clearTimeout(timer)
    signal.removeEventListener("abort", stop)
    if (!initialized) ready.resolve(inspectDevice(log, index))
    exit.resolve(code === 0 && !stopped)
  })
  return {
    ready: ready.promise,
    stop,
    async send(audio) {
      signal.throwIfAborted()
      if (closed || stopped) throw new Error("Local transcription failed")
      child.stdin.end(Buffer.from(audio.data, "base64"))
      const ok = await exit.promise
      signal.throwIfAborted()
      if (!ok) throw new Error("Local transcription failed")
      return transcript(text)
    },
  }
}

export async function prepareLocal(config, signal, notify, runtime = {}) {
  if (!validLocal(config)) throw new Error("Check local paths in /voice")
  signal.throwIfAborted()
  const env = runtime.env ?? await devices(signal)
  signal.throwIfAborted()
  const open = (index, discover = false) => openWorker(config, signal, index, runtime.spawn ?? spawn, env, discover)
  const probe = open(0, true)
  const inventory = await probe.ready
  signal.throwIfAborted()
  const order = inventory.order ?? Array.from({ length: inventory.count }, (_, i) => i)
  if (order[0] !== 0) await probe.stop()
  let integrated
  for (const [position, index] of order.entries()) {
    signal.throwIfAborted()
    const worker = index === 0 && position === 0 ? probe : open(index)
    const info = await worker.ready
    signal.throwIfAborted()
    if (info.device && (inventory.order || !info.integrated || position === order.length - 1)) {
      notify(info.device, info.name)
      return worker.send
    }
    if (info.device && info.integrated) integrated = index
    await worker.stop()
  }
  // The first integrated adapter can still work after a discrete card ran out of VRAM.
  if (integrated !== undefined) {
    signal.throwIfAborted()
    const worker = open(integrated)
    const info = await worker.ready
    signal.throwIfAborted()
    if (info.device) {
      notify(info.device, info.name)
      return worker.send
    }
    await worker.stop()
  }
  signal.throwIfAborted()
  if (config.allowCPU === true) {
    const worker = open(null)
    const info = await worker.ready
    signal.throwIfAborted()
    if (info.device === "CPU") {
      notify("CPU")
      return worker.send
    }
    await worker.stop()
    throw new Error("Local transcription unavailable. Check the whisper.cpp build and model in /voice.")
  }
  throw new Error("No verified GPU. Check the whisper.cpp build and model in /voice.")
}

import { Database } from "bun:sqlite"
import { execFile, spawnSync } from "node:child_process"
import { createHash } from "node:crypto"
import { chmod, mkdir, mkdtemp, readdir, rename, rm } from "node:fs/promises"
import { join, resolve } from "node:path"
import { promisify } from "node:util"
import { dataHome } from "./prompts.js"
import { silentPreview } from "./voice-audio.js"
import { download, fileHash, SetupError } from "./voice-download.js"
import { compatibleEngine, devices, localEnvironment, prepareLocal } from "./voice-local.js"

// Pin both the download and the extracted CLI + all its dynamically loaded
// backends. The installer never follows a floating "latest" link.
function engine(name, backend, size, sha256, files) {
  return {
    urls: ["https://github.com/URUWorks/UW_WhisperCPP/releases/download/v1.9.6/whisper_" + name + ".zip"],
    backend, size, sha256, files,
  }
}

const engines = {
  "linux-x64": engine("linux", "Vulkan", 20959176,
    "182d821abe05075c66346571aede2b92787236579e34268b63f300bcd142be60",
    "e7add518626520c19e956e302d2ac9de6083dcf05a979af99a4ab7783d59cc5a"),
  "linux-arm64": engine("linux_arm64", "CPU", 4151860,
    "a0ecbba3da81f3a636c25e3dba2d7d85af875e21c6c41c1d0187674830b1bc1e",
    "12de063eb77084086b8febe038060278c5b8b1a4e8f36f82a502f4ab6270a344"),
  "darwin-arm64": engine("macos_arm64", "Metal", 2138730,
    "3cd6dda8132ef2ef00779d3eb89163f92897971e9237b05ac0f638ae3cd45773",
    "1a7deba37e196902e52315812deb725828b42c4b7bd9540f5c9c18c2e3a8abe3"),
  "darwin-x64": engine("macos_x86_64", "CPU", 9734232,
    "999f6ad235d8fdba05a3920208805de4be4d78a68a3e28a8079c74ac3c14cced",
    "8b95fb2efad5d65100e45a3d5bb2512136d04921ec6e13faf078717b16e2f499"),
  "win32-x64": engine("win64", "Vulkan", 18280628,
    "58912e73233a112742f9e55f4b977350ba7193afd62154c08839f4b531382eb5",
    "503a858fbd0c6aba16c6589b6d497dac2753208d0418bf9233511a322723fd5e"),
  "win32-arm64": {
    urls: ["https://github.com/ggml-org/whisper.cpp/releases/download/b5907/whisper-bin-win-opencl-adreno-arm64.zip"],
    backend: "OpenCL", folder: "Release", size: 5142074,
    sha256: "570835f6b58fec40b8199f38c26362264c676a4cf7e291d3910d266fdcf3619c",
    files: "0782a33a8411cab7477e6b4e2aa77d18c73ee847387ce514f62c547e44c1741f",
    fallback: engine("winarm64", "CPU", 1772675,
      "6b36ab7bc6dd4a2952a24798eac0cfc056cab8df34a8d174bd2aa606ca8053e1",
      "c0ead208f1ba90dee9c73b7feca77f6100e09d75907dff257c614e96bd271a5f"),
  },
}

// An x64 terminal can run under translation on an ARM machine. The decoder
// runs in a separate process and can still use the native GPU backend.
export function nativeArch(platform, arch, env, run = spawnSync) {
  if (arch !== "x64") return arch
  if (platform === "darwin") {
    const probe = run("/usr/sbin/sysctl", ["-in", "sysctl.proc_translated", "hw.optional.arm64"],
      { encoding: "utf8", timeout: 1000, env: { LC_ALL: "C" } })
    if (/^1$/m.test(probe.stdout ?? "")) return "arm64"
  }
  if (platform === "win32" && [env.PROCESSOR_ARCHITECTURE, env.PROCESSOR_ARCHITEW6432, env.PROCESSOR_IDENTIFIER]
    .some((value) => /^ARM/i.test(value))) return "arm64"
  return arch
}

let detected
function hostArch() {
  return detected ??= nativeArch(process.platform, process.arch, process.env)
}

export function preferredBackend() {
  return engines[process.platform + "-" + hostArch()]?.backend
}

const name = "ggml-large-v3-turbo-q5_0.bin"
const revision = "5359861c739e955e79d9a303bcbc70fb988958b1"
const model = {
  name, size: 574041195, sha256: "394221709cd5ad1f40c46e6031ca61bce88931e6e088c188294c6d5a55ffa7e2",
  urls: ["huggingface.co", "hf-mirror.com"].map((site) => "https://" + site + "/ggerganov/whisper.cpp/resolve/" + revision + "/" + name),
}

export function voiceAssets(platform = process.platform, arch = hostArch()) {
  const engine = engines[platform + "-" + arch]
  if (!engine) throw new SetupError("unsupported")
  return { engine, model, executable: platform === "win32" ? "whisper-cli.exe" : "whisper-cli" }
}

async function extract(zip, dest, signal) {
  const run = promisify(execFile)
  const options = { signal, env: localEnvironment(process.env), windowsHide: true, timeout: 60000 }
  if (process.platform === "win32") {
    // Git Bash can put GNU tar (no ZIP support) ahead of Windows' libarchive.
    const system = join(process.env.SystemRoot || process.env.WINDIR, "System32")
    try {
      return await run(join(system, "tar.exe"), ["-xf", zip, "-C", dest], options)
    } catch (error) {
      if (error.code !== "ENOENT") throw error
      return run(join(system, "WindowsPowerShell", "v1.0", "powershell.exe"), [
        "-NoProfile", "-NonInteractive", "-Command",
        "Expand-Archive -LiteralPath $env:UC_ZIP -DestinationPath $env:UC_DEST -Force -ErrorAction Stop",
      ], { ...options, env: { ...options.env, UC_ZIP: zip, UC_DEST: dest } })
    }
  }
  if (process.platform === "darwin") return run("/usr/bin/ditto", ["-x", "-k", zip, dest], options)
  if (Bun.which("unzip")) return run("unzip", ["-qo", zip, "-d", dest], options)
  if (Bun.which("bsdtar")) return run("bsdtar", ["-xf", zip, "-C", dest], options)
  if (Bun.which("python3")) return run("python3", ["-I", "-m", "zipfile", "-e", zip, dest], options)
  throw new SetupError("unzip")
}

// SHA256 over sorted "name sha256\n" lines. Account for every file, including
// optional ggml backends discovered at runtime, before launching the CLI.
async function verified(dir, asset, signal) {
  const files = await readdir(dir, { withFileTypes: true }).catch((error) => {
    if (error.code !== "ENOENT") throw error
    return []
  })
  if (!files.length || files.some((item) => !item.isFile())) return false
  const hash = createHash("sha256")
  for (const name of files.map((file) => file.name).sort()) {
    hash.update(name + " " + await fileHash(join(dir, name), signal) + "\n")
  }
  return hash.digest("hex") === asset.files
}

async function installEngine(asset, executable, root, signal, report, runtime) {
  const target = join(root, "whisper-" + asset.sha256.slice(0, 16))
  const binary = join(target, executable)
  if (!await verified(target, asset, signal)) {
    const zip = target + ".zip"
    report("engine", 0)
    await download(asset, zip, signal, (percent) => report("engine", percent), runtime.fetch)
    report("unpack")
    const work = await mkdtemp(join(root, ".unpack-"))
    try {
      await (runtime.extract ?? extract)(zip, work, signal)
      const source = asset.folder ? join(work, asset.folder) : work
      if (!await verified(source, asset, signal)) throw new SetupError("checksum")
      if (process.platform !== "win32") await chmod(join(source, executable), 0o700)
      signal.throwIfAborted()
      await rm(target, { recursive: true, force: true })
      await rename(source, target)
      await rm(zip)
    } finally {
      await rm(work, { recursive: true, force: true })
    }
  }
  signal.throwIfAborted()
  if (await (runtime.compatible ?? compatibleEngine)(binary, signal)) return binary
  signal.throwIfAborted()
  // The upstream Adreno archive needs the Visual C++ runtime. The static build
  // can still run on machines without it.
  if (asset.fallback) return installEngine(asset.fallback, executable, root, signal, report, runtime)
  throw new SetupError("engine")
}

export async function setupLocal(signal, report, runtime = {}) {
  const { engine, model, executable } = runtime.assets ?? voiceAssets()
  const root = runtime.root ?? resolve(dataHome(), "runtime", "voice")
  signal.throwIfAborted()
  await mkdir(root, { recursive: true, mode: 0o700 })
  // One writer per machine, including independent TUI processes. SQLite drops
  // the lock on process exit; a killed download leaves a resumable .part only.
  const lock = new Database(join(root, "setup.lock"))
  const probe = new AbortController()
  try {
    lock.run("BEGIN IMMEDIATE")
    report("devices")
    await (runtime.devices ?? devices)(signal)
    const binary = await installEngine(engine, executable, root, signal, report, runtime)
    const file = join(root, model.name)
    report("model", 0)
    await download(model, file, signal, (percent) => report("model", percent), runtime.fetch)
    report("verify")
    signal.throwIfAborted()
    const selection = { kind: "local", managed: true, binary, file, allowCPU: true }
    let device
    const checking = AbortSignal.any([signal, probe.signal, AbortSignal.timeout(120000)])
    const send = await (runtime.prepare ?? prepareLocal)(selection, checking, (id, name) => {
      device = name || id
    })
    checking.throwIfAborted()
    if (!device) throw new SetupError("engine")
    // GPU drivers can compile kernels on first inference, after the decoder
    // reports ready. Pay this cost here without opening the microphone.
    if (device !== "CPU") {
      report("warm")
      await send(silentPreview())
      checking.throwIfAborted()
    }
    return { selection, device }
  } finally {
    probe.abort()
    lock.close()
  }
}

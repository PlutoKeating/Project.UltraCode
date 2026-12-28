import { existsSync } from "node:fs"
import { setupLocal, preferredBackend } from "./voice-setup.js"
import { configureLocal, prepareLocal, validLocal } from "./voice-local.js"
import { startCapture } from "./voice-audio.js"
import { mountVoiceInput } from "./voice-input.js"

export function transcriptionModels(models) {
  return models.filter((model) => model.enabled && (
    model.type === "transcription" ||
    ((model.type ?? "chat") === "chat" && model.capabilities?.input?.some((input) => input.startsWith("audio")))
  )).sort((a, b) => Number(b.type === "transcription") - Number(a.type === "transcription"))
    .map(({ providerID, id, type }) => ({
      title: providerID + "/" + id,
      value: { providerID, id },
      category: type === "transcription" ? "Transcription" : "Audio chat",
    }))
}

export function voiceChoice(client, selection) {
  if (selection?.kind === "off") return selection
  if (selection?.kind === "local" && validLocal(selection)) return selection
  if (selection?.kind !== "opencode" || !client.experimental?.generate?.transcription) return
  const model = selection.model
  if ([model?.providerID, model?.id].every((key) => typeof key === "string" && key.trim())) return selection
}

export async function transcribe(client, selection, audio, signal) {
  signal.throwIfAborted()
  if (voiceChoice(client, selection)?.kind !== "opencode") {
    throw new Error("Choose a voice model with /voice")
  }
  const { providerID, id } = selection.model
  let result
  try {
    result = await client.experimental.generate.transcription({ model: { providerID, id }, audio }, { signal })
  } catch (error) {
    signal.throwIfAborted()
    // Never expose a provider's response or request body in the UI.
    if (error?._tag === "ProviderRequestError" && error.reason === "authentication") {
      throw new Error("Voice authentication failed. Sign in with /connect.")
    }
    throw new Error("OpenCode transcription failed. Check /voice.")
  }
  if (typeof result?.text !== "string") throw new Error("Invalid OpenCode transcription response.")
  return result.text
}

const zh = /^zh(?:[-_.]|$)/i.test(process.env.LC_ALL || process.env.LC_MESSAGES || process.env.LANG || Intl.DateTimeFormat().resolvedOptions().locale)
const label = (en, cn) => zh ? cn : en

function setupIssue(code, firstHold) {
  const retry = firstHold ? label("Hold Space to retry.", "长按空格重试。") : label("Retry with /voice.", "用 /voice 重试。")
  switch (code) {
    case "network": return firstHold
      ? label("Check your connection. Hold Space to resume.", "下载中断。网络恢复后长按空格续传。")
      : label("Check your connection. Run /voice to resume.", "下载中断。检查网络后用 /voice 续传。")
    case "checksum": return label("File verification failed. ", "文件校验失败。") + retry
    case "SQLITE_BUSY": return label("Another terminal is preparing dictation. Try /voice when it finishes.", "另一个终端正在准备听写。完成后再用 /voice。")
    case "ENOSPC": case "EDQUOT": case "SQLITE_FULL": return label("Free up disk space. ", "磁盘空间不足，请清理。") + retry
    case "EACCES": case "EROFS": case "EPERM": case "SQLITE_CANTOPEN": case "SQLITE_READONLY": case "storage":
      return label("Check write access to the UltraCode data folder.", "请检查 UltraCode 数据目录的写入权限。")
    case "unzip": return label("Install unzip or use custom files in /voice.", "请安装 unzip，或用 /voice 手动选择文件。")
    case "unsupported": return label("No build for this platform. Choose custom files or OpenCode in /voice.", "暂无适配的引擎。用 /voice 选择本地文件或云端服务。")
    default: return label("Whisper could not start. Check your drivers or choose another option in /voice.", "Whisper 启动失败。检查驱动或用 /voice 换一种方式。")
  }
}

async function chooseRemote(ctx) {
  const dialog = ctx.ui.dialog
  if (!ctx.client.experimental?.generate?.transcription || !ctx.client.model?.list) {
    return dialog.alert({ title: "Voice input", message: "OpenCode transcription is unavailable. Check the OpenCode version." })
  }
  const result = await ctx.client.model.list({ types: ["transcription", "chat"] }, { signal: AbortSignal.timeout(15000) })
  const options = transcriptionModels(result.data)
  if (!options.length) {
    return dialog.alert({ title: label("No voice models", "暂无语音模型"), message: label("Sign in with /connect, then use /voice to pick a transcription model.", "用 /connect 连接服务，再用 /voice 选择转写模型。") })
  }
  const model = await dialog.select({
    title: label("Send audio via OpenCode", "通过 OpenCode 发送音频"),
    placeholder: label("Search models · Charges may apply", "搜索模型 · 可能按段计费"),
    options,
  })
  if (model) return { kind: "opencode", model }
}

export function setupVoice(ctx, Audio, setStatus, local = {}) {
  if (!ctx.storage?.store) return () => {}
  // 2.6.7's TUI store scopes server-owned IDs to an explicit --server endpoint.
  const [state, write] = ctx.storage.store("voice", { initial: {}, perServer: true })
  // OpenCode can retain a selection across an uninstall that removed our cache.
  const saved = voiceChoice(ctx.client, state.selection)
  let missing = saved?.kind === "local" && saved.managed && (!existsSync(saved.binary) || !existsSync(saved.file))
    ? { binary: saved.binary, file: saved.file } : undefined
  function choice() {
    const value = voiceChoice(ctx.client, state.selection)
    if (missing && value?.managed && value.binary === missing.binary && value.file === missing.file) return
    return value
  }
  const error = (message) => ctx.ui.toast.show({ message, variant: "error" })
  let configuring = false
  let disposed = false
  let preparing
  let device = ""
  async function automatic(firstHold) {
    const abort = new AbortController()
    preparing = abort
    const view = local.progress?.(label("Local dictation", "本地语音识别"), () => abort.abort())
    const stages = {
      devices: label("Detecting hardware…", "正在识别显卡…"),
      engine: label("Downloading Whisper", "下载识别引擎"),
      unpack: label("Checking engine…", "正在校验引擎…"),
      model: label("Whisper Turbo · 547 MiB", "多语模型 · 547 MiB"),
      verify: label("Checking model and device…", "正在验证模型和设备…"),
      warm: label("Warming up GPU…", "正在预热显卡…"),
    }
    let failure
    try {
      const result = await (local.install ?? setupLocal)(abort.signal, (stage, percent) => {
        if (!abort.signal.aborted) view?.update(stages[stage], percent)
      })
      if (!abort.signal.aborted) return result
    } catch (cause) {
      if (!abort.signal.aborted) failure = setupIssue(cause.code, firstHold)
    } finally {
      view?.close()
      preparing = undefined
    }
    if (failure && !disposed) await ctx.ui.dialog.alert({ title: label("Local setup paused", "本地听写尚未就绪"), message: failure })
  }

  async function configure(firstHold = false) {
    if (configuring || disposed) return
    configuring = true
    try {
      if (!Audio?.prototype?.openCapture) {
        return await ctx.ui.dialog.alert({ title: "Voice input", message: "This terminal needs OpenCode with microphone support." })
      }
      const current = choice()
      const description = current?.model ? current.model.providerID + "/" + current.model.id : "OpenCode"
      const backend = preferredBackend()
      const options = [
        { title: label("On this device (recommended)", "本地语音识别（推荐）"), description: backend, value: "local" },
        { title: label("Existing cloud service", "使用已有云端服务"), description, value: "opencode" },
      ]
      if (!firstHold) options.push(
        { title: label("Custom local files", "手动选择本地文件"), description: "whisper.cpp", value: "custom" },
        { title: label("Off", "关闭听写"), value: "off" },
      )
      const kind = await ctx.ui.dialog.select({
        title: label("Voice input · Hold Space", "语音输入 · 长按空格"),
        placeholder: backend === "CPU"
          ? label("Whisper Turbo · 547 MiB · CPU", "本地模型 547 MiB · CPU")
          : label("Whisper Turbo · 547 MiB · GPU first", "本地模型 547 MiB · 优先使用显卡"),
        current: current?.kind === "local" && !current.managed ? "custom" : current?.kind,
        options,
      })
      if (!kind || disposed) return
      let selection, ready
      if (kind === "local") {
        const result = await automatic(firstHold)
        selection = result?.selection
        ready = result?.device
      } else if (kind === "custom") {
        selection = await (local.configure ?? configureLocal)(ctx, current?.kind === "local" ? current : undefined)
      } else if (kind === "opencode") selection = await chooseRemote(ctx)
      else if (kind === "off") selection = { kind }
      if (!selection || disposed) return
      await write((draft) => { draft.selection = selection })
      missing = undefined
      device = ready || ""
      const next = kind === "off" ? label("Voice input off", "已关闭听写") : label("Hold Space to speak", "长按空格说话")
      const cpu = ready === "CPU"
      ctx.ui.toast.show({
        message: ready ? next + " · " + (cpu ? label("Using CPU", "使用 CPU") : ready) : next,
        duration: ready ? 3500 : 1500,
        ...(cpu ? { variant: "warning" } : {}),
      })
    } catch {
      if (!disposed) error(label("Voice setup failed. Try /voice again.", "设置失败。请用 /voice 重试。"))
    } finally {
      configuring = false
    }
  }

  ctx.keymap.layer(() => ({
    mode: "global",
    commands: [{
      id: "ultracode.voice", title: "Voice input", group: "UltraCode",
      palette: true, slash: { name: "voice" }, run: () => configure(),
    }],
  }))
  if (!Audio?.prototype?.openCapture) return () => {}

  const stopInput = mountVoiceInput(ctx, {
    choice,
    configure: () => configure(true),
    capture: (signal, fail, sink) => startCapture(Audio, signal, fail, sink),
    transcribe: (selection, audio, signal) => transcribe(ctx.client, selection, audio, signal),
    prepare: (selection, signal) => (local.prepare ?? prepareLocal)(selection, signal, (name, description) => {
      const next = description || name
      if (device === next || signal.aborted) return
      device = next
      ctx.ui.toast.show(name === "CPU"
        ? { message: "GPU unavailable · Using CPU", variant: "warning" }
        : { message: "Local voice · " + next, duration: 2000 })
    }),
    status: setStatus,
    error,
  })
  return () => {
    disposed = true
    preparing?.abort()
    stopInput()
  }
}

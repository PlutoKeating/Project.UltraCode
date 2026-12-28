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

async function chooseRemote(ctx) {
  const dialog = ctx.ui.dialog
  if (!ctx.client.experimental?.generate?.transcription || !ctx.client.model?.list) {
    return dialog.alert({ title: "Voice input", message: "OpenCode transcription is unavailable. Check the OpenCode version." })
  }
  const result = await ctx.client.model.list({ types: ["transcription", "chat"] }, { signal: AbortSignal.timeout(15000) })
  const options = transcriptionModels(result.data)
  if (!options.length) {
    return dialog.alert({ title: "No voice models", message: "Connect a transcription or audio chat model in OpenCode, then use /voice." })
  }
  const model = await dialog.select({ title: "Transcription model", options })
  if (!model) return
  const allowed = await dialog.confirm({
    title: "Send voice recordings?",
    message: "Each recording will go to this OpenCode server and " + model.providerID + "/" + model.id +
      ". Audio may leave this device and incur charges. Only the transcript is inserted into the draft.",
    label: { confirm: "Allow", cancel: "Cancel" },
  })
  if (allowed) return { kind: "opencode", model }
}

export function setupVoice(ctx, Audio, setStatus, local = { configure: configureLocal, prepare: prepareLocal }) {
  if (!ctx.storage?.store) return () => {}
  // 2.6.7's TUI store scopes server-owned IDs to an explicit --server endpoint.
  const [state, write] = ctx.storage.store("voice", { initial: {}, perServer: true })
  const choice = () => voiceChoice(ctx.client, state.selection)
  const error = (message) => ctx.ui.toast.show({ message, variant: "error" })
  let configuring = false
  let device = ""
  async function configure() {
    if (configuring) return
    configuring = true
    try {
      if (!Audio?.prototype?.openCapture) {
        return await ctx.ui.dialog.alert({ title: "Voice input", message: "This terminal needs OpenCode with microphone support." })
      }
      const current = choice()
      const description = current?.model ? current.model.providerID + "/" + current.model.id : "Choose a provider and model"
      const kind = await ctx.ui.dialog.select({
        title: "Voice input · Hold Space",
        current: current?.kind,
        options: [
          { title: "On this device", description: device || "whisper.cpp", value: "local" },
          { title: "Through OpenCode", description, value: "opencode" },
          { title: "Off", description: "Keep normal space repeat", value: "off" },
        ],
      })
      if (!kind) return
      const selection = kind === "off" ? { kind } :
        kind === "local" ? await local.configure(ctx, current?.kind === "local" ? current : undefined) : await chooseRemote(ctx)
      if (!selection) return
      await write((draft) => { draft.selection = selection })
      device = ""
      ctx.ui.toast.show({ duration: 1500, message: kind === "off" ? "Voice input off" : "Hold Space to speak · Esc cancels" })
    } catch {
      error("Voice setup failed. Check your settings and try /voice again.")
    } finally {
      configuring = false
    }
  }

  ctx.keymap.layer(() => ({
    mode: "global",
    commands: [{
      id: "ultracode.voice", title: "Voice input", group: "UltraCode",
      palette: true, slash: { name: "voice" }, run: configure,
    }],
  }))
  if (!Audio?.prototype?.openCapture) return () => {}

  return mountVoiceInput(ctx, {
    choice,
    configure,
    capture: (signal, fail) => startCapture(Audio, signal, fail),
    transcribe: (selection, audio, signal) => transcribe(ctx.client, selection, audio, signal),
    prepare: (selection, signal) => local.prepare(selection, signal, (name, description) => {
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
}

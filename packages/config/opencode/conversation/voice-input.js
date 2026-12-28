// OpenTUI counts terminal cells, including wide characters and tab stops.
// Read text only in the managed composer or the custom answer of a question.
function target(ctx) {
  const editor = ctx.renderer.currentFocusedEditor
  if (!editor || editor.isDestroyed || editor.editBuffer?.isDestroyed || editor.hasSelection?.()) return
  const route = ctx.ui.router.current()
  const mode = ctx.keymap.mode.current()
  const traits = editor.traits
  if (mode === "base" && (route.type === "home" || route.type === "session") &&
      traits?.owner === "opencode" && traits.role === "prompt" && traits.status !== "SHELL") {
    return { editor, page: route.sessionID || "home" }
  }
  if (mode !== "form" || traits?.status !== "ANSWER" || route.type !== "session") return

  // Mirror SessionRoute's displayed form order. Other ANSWER fields can contain secrets.
  const session = ctx.data.session
  const id = route.sessionID
  const current = session.get(id)
  const ids = current?.parentID ? [] : [id, ...session.family(id).filter((child) => child !== id)]
  const form = ids.map((sid) => session.form.list(sid)?.[0]).find(Boolean) ??
    session.form.list("global", current?.location)?.[0]
  if (form?.metadata?.kind === "question") return { editor, page: id, form: form.id }
}

function anchor(place, now) {
  const { editor } = place
  const offset = editor.cursorOffset
  // OpenCode 2.3.2 exposes cell ranges but no direct UTF-16 conversion.
  const index = editor.editBuffer.cellOffsetToStringIndex?.(offset) ?? editor.getTextRange(0, offset).length
  return {
    ...place, offset, cursor: editor.logicalCursor, text: editor.plainText,
    index, last: now, spaces: 1, gaps: [],
  }
}

function matches(original, place, spaces = 0) {
  if (!place || original.editor !== place.editor || original.page !== place.page || original.form !== place.form) return false
  const { editor, offset, text, index } = original
  return editor.cursorOffset === offset + spaces &&
    editor.plainText === (spaces ? text.slice(0, index) + " ".repeat(spaces) + text.slice(index) : text)
}

// A busy terminal can deliver several repeats together. Require two distinct
// repeat intervals even then, so a single burst of spaces cannot open the mic.
function pulse(first, gap, key) {
  if (key.repeated || key.eventType === "repeat") return "hold"
  if (first.spaces === 1) return gap >= 140 && gap <= 1400 ? "wait" : "restart"
  const gaps = first.gaps
  if (gap > 230 || (gap > 125 && gaps.some((ms) => ms > 125))) return "restart"
  gaps.push(gap)
  if (gaps.length < 3) return "wait"
  const repeats = gaps.filter((ms) => ms >= 5 && ms <= 125)
  if (repeats.length >= 2 && Math.max(...repeats) <= Math.max(60, 2.5 * Math.min(...repeats)) &&
      (gaps.length === repeats.length || gaps.some((ms) => ms < 5))) return "hold"
  return gaps.length < 6 ? "wait" : "restart"
}

const clock = { now: () => performance.now(), set: setTimeout, clear: clearTimeout }

export function mountVoiceInput(ctx, io, time = clock) {
  const renderer = ctx.renderer
  const keys = renderer.keyInput
  let focused = true
  let first, hold, job, idle, deadline

  function reset() {
    time.clear(idle)
    first = hold = undefined
  }

  function finish(reason) {
    if (!job) return
    const active = job
    job = undefined
    time.clear(deadline)
    active.editor.editBuffer.off?.("cursor-changed", changed)
    active.editor.editBuffer.off?.("content-changed", changed)
    active.abort.abort()
    io.status("")
    if (reason) io.error(reason)
  }

  function cancel() {
    if (hold) hold.setup = false // Keep swallowing repeats until the user lets go.
    first = undefined
    finish()
  }

  function blur() {
    focused = false
    cancel()
  }

  function focus() {
    focused = true
  }

  function lostRelease() {
    reset()
    finish()
  }

  function valid(active) {
    return job === active && matches(active, target(ctx)) && JSON.stringify(io.choice()) === active.choice
  }

  function changed() {
    if (job && !valid(job)) cancel()
  }

  async function begin(original) {
    const choice = io.choice()
    if (!choice) {
      hold.setup = true
      return
    }
    const active = { ...original, abort: new AbortController(), choice: JSON.stringify(choice) }
    job = active
    const fail = (error) => {
      if (job === active) finish(error.message)
    }
    active.editor.editBuffer.on?.("cursor-changed", changed)
    active.editor.editBuffer.on?.("content-changed", changed)
    deadline = time.set(() => finish("Recording limit reached (60 s)"), 60000)
    io.status("Opening mic…")
    try {
      active.mic = await io.capture(active.abort.signal, fail)
      if (!valid(active)) return failIfCurrent(active)
      io.status("Listening · Esc cancels")
      if (choice.kind === "local") {
        active.prepared = io.prepare(JSON.parse(active.choice), active.abort.signal).catch(fail)
      }
    } catch (error) {
      fail(error)
    }
  }

  function failIfCurrent(active) {
    if (job === active) finish()
  }

  async function release() {
    const held = hold
    reset()
    if (!held) return
    if (held.setup && matches(held, target(ctx))) return io.configure()
    const active = job
    if (!active) return
    if (!active.mic || !valid(active)) return finish()
    time.clear(deadline)
    deadline = time.set(() => finish("Transcription timed out"), 120000)
    io.status("Preparing…")
    try {
      const audio = await active.mic.stop()
      if (!valid(active)) return failIfCurrent(active)
      const send = await active.prepared
      if (!valid(active)) return failIfCurrent(active)
      io.status("Transcribing…")
      const result = send ? await send(audio) : await io.transcribe(JSON.parse(active.choice), audio, active.abort.signal)
      if (!valid(active)) return failIfCurrent(active)
      const text = result.trim()
      if (!text) return finish(send
        ? "Local model returned no text."
        : "Model returned no text. Try another in /voice.")
      finish()
      active.editor.insertText(text)
    } catch (error) {
      if (job === active) finish(error.message)
    }
  }

  function consume(key, gap) {
    key.preventDefault()
    key.stopPropagation()
    time.clear(idle)
    // A reported repeat promises a real release. Never send the recording
    // because of an idle timer on that path, even if a key-up is lost.
    if (key.repeated || key.eventType === "repeat") hold.explicit = true
    idle = hold.explicit ? time.set(lostRelease, 2000) : time.set(release, Math.min(360, Math.max(190, 2.5 * gap)))
  }

  function press(key) {
    const space = key.name === "space" && !key.ctrl && !key.meta && !key.shift && !key.super &&
      !key.hyper && !key.alt && !key.option && !key.defaultPrevented
    if (!space) {
      cancel()
      if (key.sequence?.length === 1 && key.sequence >= " ") reset()
      return
    }
    if (!focused && io.choice()?.kind !== "off") {
      key.preventDefault()
      key.stopPropagation()
      return
    }
    const now = time.now()
    if (hold) {
      const gap = now - hold.last
      hold.last = now
      consume(key, gap)
      changed()
      return
    }
    if (job) finish()
    if (io.choice()?.kind === "off") return
    const place = target(ctx)
    if (!place) return reset()
    time.clear(idle)
    const gap = first && now - first.last
    // Two plausible initial delays can mean a separator followed by a hold,
    // or a stalled PTY. A batch arriving together identifies the latter.
    if (first?.alternate) {
      if (gap >= 5) first = first.alternate
      else first.alternate = undefined
    }
    let action = first && matches(first, place, first.spaces) ? pulse(first, gap, key) : "restart"
    // A typed space can be followed immediately by the start of a new hold.
    // Reconsider only the last space, preserving every preceding separator.
    if (action === "restart" && first?.latest && matches(first.latest, place, 1)) {
      first = first.latest
      action = pulse(first, gap, key)
    }
    if (action === "restart") {
      first = anchor(place, now)
    } else if (action === "wait") {
      const latest = anchor(place, now)
      if (first.spaces === 2 && gap >= 140) {
        first.alternate = { ...first.latest, last: now, spaces: 2, latest }
      }
      first.latest = latest
      first.last = now
      first.spaces++
    } else {
      const { editor, cursor } = first
      const end = editor.logicalCursor
      hold = first
      first = undefined
      hold.last = now
      consume(key, hold.gaps.length ? gap : 60)
      editor.deleteRange(cursor.row, cursor.col, end.row, end.col)
      if (matches(hold, target(ctx))) void begin(hold)
      return
    }
    idle = time.set(reset, 1450)
  }

  function keyup(key) {
    if (key.name === "space") void release()
  }

  ctx.keymap.layer(() => ({
    mode: "global",
    priority: 10000,
    commands: [
      { id: "ultracode.voice-cancel", bind: "escape,ctrl+c", enabled: () => !!job || !!hold?.setup, run: cancel },
      { id: "ultracode.voice-wait", bind: "return", enabled: () => !!job, run: () => {} },
    ],
  }))
  keys.on("keypress", press)
  keys.on("keyrelease", keyup)
  keys.on("paste", cancel)
  renderer.on("blur", blur)
  renderer.on("focus", focus)
  renderer.on("focused_editor", cancel)
  return () => {
    keys.off("keypress", press)
    keys.off("keyrelease", keyup)
    keys.off("paste", cancel)
    renderer.off("blur", blur)
    renderer.off("focus", focus)
    renderer.off("focused_editor", cancel)
    reset()
    finish()
  }
}

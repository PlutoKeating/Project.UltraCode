import { Database } from "bun:sqlite"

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

function stringIndex(editor, offset) {
  // OpenCode 2.3.2 exposes cell ranges but no direct UTF-16 conversion.
  return editor.editBuffer.cellOffsetToStringIndex?.(offset) ?? editor.getTextRange(0, offset).length
}

function anchor(place, now) {
  const { editor } = place
  const offset = editor.cursorOffset
  return {
    ...place, offset, cursor: editor.logicalCursor, text: editor.plainText,
    index: stringIndex(editor, offset), last: now, spaces: 1, gaps: [],
  }
}

function matches(original, place, spaces = 0) {
  if (!place || original.editor !== place.editor || original.page !== place.page || original.form !== place.form) return false
  const { editor, offset, text, index } = original
  return editor.cursorOffset === offset + spaces &&
    editor.plainText === (spaces ? text.slice(0, index) + " ".repeat(spaces) + text.slice(index) : text)
}

const graphemes = new Intl.Segmenter(undefined, { granularity: "grapheme" })

function boundary(spans, index) {
  if (!index) return true
  const before = spans.containing(index - 1)
  return before.index + before.segment.length === index
}

// Only revise the current local hypothesis. Separate recordings never share
// audio, so matching words across a boundary are intentional repetitions.
function insert(active, text, preview) {
  const { editor, index, cursor } = active
  const start = active.partial ?? { index, cursor }
  const old = active.text.slice(start.index, index)
  const space = /[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Arabic}\p{N}.,!?]$/u.test(active.committed ?? "") &&
    /^[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Arabic}\p{N}]/u.test(text)
  let next = text ? (space ? " " : "") + text : old
  if (next !== old) {
    const prefix = active.text.slice(0, start.index)
    const suffix = active.text.slice(index)
    // Never turn an adjacent character into part of a revisable flag, accent
    // or emoji. Wait for context or separate a final fragment with a space.
    const spans = graphemes.segment(prefix + next + suffix)
    const left = !boundary(spans, start.index)
    const right = !boundary(spans, start.index + next.length)
    if (preview && (left || right)) return true
    if (left) next = " " + next
    if (right) next += " "
    const end = start.index + next.length
    active.writing = true
    if (next.startsWith(old)) editor.insertText(next.slice(old.length))
    else {
      editor.deleteRange(start.cursor.row, start.cursor.col, cursor.row, cursor.col)
      editor.insertText(next)
    }
    // Buffer events can arrive on the next microtask. Refresh the anchor
    // synchronously so our own writes don't look like a user edit.
    active.writing = false
    const actual = editor.plainText
    if (actual !== prefix + next + suffix || stringIndex(editor, editor.cursorOffset) !== end) return false
    active.text = actual
    active.offset = editor.cursorOffset
    active.cursor = editor.logicalCursor
    active.index = end
  }
  active.partial = preview ? start : undefined
  if (!preview && next) active.committed = next
  return true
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

// A model slower than real time must not grow the JS heap with every WAV.
// SQLite pages this private TEMP table out and unlinks it on close. There is
// no database on the normal path and no filename to manage across platforms.
function overflow(signal) {
  const db = new Database(":memory:")
  signal.addEventListener("abort", () => db.close(), { once: true })
  db.exec("PRAGMA temp_store = FILE; CREATE TEMP TABLE audio(data TEXT)")
  const save = db.query("INSERT INTO audio VALUES (?)")
  const take = db.query("DELETE FROM audio WHERE rowid = ? RETURNING data")
  return {
    save: (data) => save.run(data).lastInsertRowid,
    take: (id) => take.get(id).data,
  }
}

export function mountVoiceInput(ctx, io, time = clock) {
  const renderer = ctx.renderer
  const keys = renderer.keyInput
  let focused = true
  let first, hold, job, idle

  function reset() {
    time.clear(idle)
    first = hold = undefined
  }

  function finish(reason) {
    if (!job) return
    const active = job
    job = undefined
    time.clear(active.deadline)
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

  function valid(active) {
    return job === active && matches(active, target(ctx)) && JSON.stringify(io.choice()) === active.choice
  }

  function changed() {
    if (job && !job.writing && !valid(job)) cancel()
  }

  async function begin(original) {
    const choice = io.choice()
    if (!choice) {
      hold.setup = true
      return
    }
    const active = { ...original, abort: new AbortController(), choice: JSON.stringify(choice) }
    job = active
    const local = choice.kind === "local"
    const signal = active.abort.signal
    const fail = (error) => {
      if (job === active) finish(error.message)
    }
    // One ordered decoder lane. Never wait for the model in the capture loop.
    let pending = 0
    let work = Promise.resolve()
    let prepared, decoding = false, reportedEmpty = false
    let queue, memoryOnly = false, skipPreview = false
    function progress() {
      const count = pending > 1 ? " (" + pending + " pending)" : ""
      if (!active.released) io.status("Listening" + count + " · Esc stops")
      else io.status((decoding ? "Transcribing…" : "Preparing…") + count)
    }
    function prepare() {
      if (prepared) return prepared
      const abort = new AbortController()
      const ready = io.prepare(JSON.parse(active.choice), AbortSignal.any([signal, abort.signal])).then(
        (send) => ({ send }),
        (error) => {
          // A speculative warm-up can fail before there is a phrase to send.
          if (prepared?.abort === abort) prepared = undefined
          return { error }
        },
      )
      return prepared = { abort, ready }
    }
    async function decode(worker, audio) {
      const { send, error } = worker ? await worker.ready : {}
      if (error) throw error
      if (!valid(active) || worker?.abort.signal.aborted) return ""
      decoding = true
      if (active.released) progress()
      return local ? send(audio) : io.transcribe(JSON.parse(active.choice), audio, signal)
    }
    // A snapshot can be abandoned without losing audio. Its samples are still
    // in the recorder. Give the complete phrase priority after a failed probe.
    async function snapshot(worker, audio) {
      const expired = Promise.withResolvers()
      active.deadline = time.set(() => {
        skipPreview = true
        worker.abort.abort()
        expired.resolve("")
      }, 15000)
      try {
        return await Promise.race([decode(worker, audio), expired.promise])
      } catch {
        skipPreview = true
        return ""
      }
    }
    function write(audio, preview = false) {
      if (job !== active || (preview && skipPreview)) return
      pending++
      if (pending > 1) progress()
      if (pending > 4 && !memoryOnly) {
        try {
          queue ??= overflow(signal)
          audio = { ...audio, data: queue.save(audio.data) }
        } catch {
          // The OS temp directory can be read-only or out of space.
          memoryOnly = true
          io.error("Temporary storage unavailable. Keeping pending audio in memory.")
        }
      }
      work = work.then(async () => {
        if (!valid(active)) return finishIfCurrent(active)
        if (typeof audio.data === "number") audio.data = queue.take(audio.data)
        const worker = local ? prepare() : undefined
        prepared = undefined
        if (!preview) active.deadline = time.set(() => fail(new Error("Transcription timed out")), 120000)
        const result = preview ? await snapshot(worker, audio) : await decode(worker, audio)
        time.clear(active.deadline)
        if (!valid(active)) return finishIfCurrent(active)
        if (!preview) skipPreview = false
        const text = result.trim().replace(/\r\n?/g, "\n")
        if (!text && !preview && !active.partial && !reportedEmpty) {
          reportedEmpty = true
          io.error(local ? "Local model returned no text." : "Model returned no text. Try another in /voice.")
        }
        if (text || (!preview && active.partial)) {
          if (!insert(active, text, preview)) return finishIfCurrent(active)
        }
        decoding = false
        pending--
        if (pending) progress()
        if (local && !active.released && !skipPreview) prepare()
      }).catch(fail)
    }
    active.drain = async (audio) => {
      if (audio) write(audio)
      if (pending) progress()
      await work
      finishIfCurrent(active)
    }
    active.editor.editBuffer.on?.("cursor-changed", changed)
    active.editor.editBuffer.on?.("content-changed", changed)
    io.status("Opening mic…")
    try {
      active.mic = await io.capture(signal, fail, { local, pending: () => pending, write })
      if (!valid(active)) return finishIfCurrent(active)
      progress()
      if (local) prepare()
    } catch (error) {
      fail(error)
    }
  }

  function finishIfCurrent(active) {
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
    active.released = true
    io.status("Preparing…")
    try {
      const audio = await active.mic.stop()
      if (!valid(active)) return finishIfCurrent(active)
      await active.drain(audio)
    } catch (error) {
      if (job === active) finish(error.message)
    }
  }

  function consume(key, gap) {
    key.preventDefault()
    key.stopPropagation()
    time.clear(idle)
    // Prefer real key-up. If the terminal loses it, flush the tail exactly once.
    if (key.repeated || key.eventType === "repeat") hold.explicit = true
    idle = time.set(release, hold.explicit ? 2000 : Math.min(360, Math.max(190, 2.5 * gap)))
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

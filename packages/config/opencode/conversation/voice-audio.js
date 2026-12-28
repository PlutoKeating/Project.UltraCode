import { Buffer } from "node:buffer"

const rate = 16_000
const header = 44
const frame = rate * 0.02
const windowFrames = rate * 28
const previewStep = rate * 1.6
const tailFrames = rate * 0.16

function wav(buffer, size) {
  buffer.write("RIFF", 0)
  buffer.writeUInt32LE(size - 8, 4)
  buffer.write("WAVEfmt ", 8)
  buffer.writeUInt32LE(16, 16)
  buffer.writeUInt16LE(1, 20)
  buffer.writeUInt16LE(1, 22)
  buffer.writeUInt32LE(rate, 24)
  buffer.writeUInt32LE(rate * 2, 28)
  buffer.writeUInt16LE(2, 32)
  buffer.writeUInt16LE(16, 34)
  buffer.write("data", 36)
  buffer.writeUInt32LE(size - header, 40)
  return { data: buffer.toString("base64", 0, size), mime: "audio/wav" }
}

export function silentPreview() {
  const size = header + previewStep * 2
  return wav(Buffer.alloc(size), size)
}

// Keep a single microphone open. Transcription runs separately and must never
// stall the OpenTUI reader. Only whole, immutable WAVs cross that boundary.
function recorder(sink) {
  const buffer = Buffer.alloc(header + windowFrames * 2)
  let frames = 0
  let audible = 0
  let delivered = false
  let total = 0
  let pending
  let energy = 0
  let peak = 0
  let quiet = 0
  let active = 0
  let previewAt = previewStep

  function boundary() {
    // A release just after a cut would leave a tail too short to decode.
    // Keep the previous part until we have enough audio for the next one.
    if (pending && frames >= tailFrames) {
      sink.write(wav(pending, pending.length))
      pending = undefined
      delivered = true
    }
    // Prefer pauses over cutting a word. Measure the relative drop in short
    // frames so a steady fan need not fall below the absolute silence gate.
    const power = energy / frame
    energy = 0
    peak = Math.max(power, peak * 0.985)
    const floor = Math.max(0.003 ** 2, Math.min(0.032 ** 2, peak * 0.035))
    quiet = power < floor ? quiet + frame : 0
    if (!quiet) active += frame
    // A tap or breath can pass the level check. Give short sounds context
    // before decoding them independently. Release still accepts short words.
    const pendingCount = sink.pending()
    const pause = frames >= rate * 1.5 && quiet >= rate * 0.34
    // A long lead-in must not make a dip between syllables a short pause.
    const brief = quiet >= rate * 0.14 && frames >= rate * 4 && active >= rate * 3
    // Keep the pause even if a preview is still decoding. Once a final is
    // already waiting, batch further samples into longer windows instead.
    const ready = sink.local ? pendingCount <= 1 : pendingCount === 0
    const next = ready && active >= rate * 0.5 && (pause || brief || (!sink.local && frames >= rate * 6))
    if (!next && frames < windowFrames) {
      // Local previews only. A busy model skips updates, never the final audio.
      if (!pendingCount && sink.local && frames >= previewAt && active >= rate * 1.1 && !quiet) {
        sink.write(wav(buffer, header + 2 * frames), true)
        previewAt = frames + previewStep
      }
      return
    }
    if (audible >= frame) pending = Buffer.from(buffer.subarray(0, header + 2 * frames))
    frames = audible = peak = quiet = active = 0
    previewAt = previewStep
  }

  function write(samples) {
    total += samples.length
    for (const sample of samples) {
      const value = Math.max(-1, Math.min(1, sample))
      if (Math.abs(value) >= 0.003) audible++
      energy += value * value
      buffer.writeInt16LE(Math.round(value * (value < 0 ? 32768 : 32767)), header + 2 * frames++)
      if (frames % frame === 0) boundary()
    }
  }

  function end() {
    if (pending) {
      const last = Buffer.concat([pending, buffer.subarray(header, header + 2 * frames)])
      return wav(last, last.length)
    }
    if (audible >= frame) return wav(buffer, header + 2 * frames)
    if (delivered) return
    if (!total) throw new Error("No audio from microphone. Check input device.")
    if (total < frame) throw new Error("Recording too short. Hold Space longer.")
    throw new Error("Microphone too quiet. Check input volume.")
  }
  return { write, end }
}

export async function startCapture(Audio, signal, onError, sink) {
  signal.throwIfAborted()
  const done = Promise.withResolvers()
  let audio, stream, timeout
  let stopping = false
  let ended = false

  const abort = () => finish(signal.reason)
  const fail = () => finish(new Error("Microphone capture failed"))
  function finish(error) {
    if (ended) return
    ended = true
    clearTimeout(timeout)
    signal.removeEventListener("abort", abort)
    // The engine owns the stream, even while openCapture is still pending.
    try {
      audio?.dispose()
    } catch {
      error ??= new Error("Could not release the microphone")
    }
    done.resolve(error)
    if (error && stream && !stopping && !signal.aborted) onError?.(error)
  }

  try {
    audio = Audio.create({ sampleRate: rate })
    audio.on("error", fail)
    signal.addEventListener("abort", abort, { once: true })
    const opening = audio.openCapture({ channels: 1, signal }).then((capture) => {
      // OpenTUI may emit a deferred error even when cancellation won the race.
      capture.on("error", fail)
      return capture
    })
    stream = await Promise.race([opening, done.promise])
    if (ended) throw new Error("Microphone unavailable")
  } catch {
    finish()
    signal.throwIfAborted()
    throw new Error("Could not open the microphone. Check microphone access.")
  }

  const recording = recorder(sink)
  async function drain() {
    for await (const samples of stream.readable) {
      if (ended) return
      if (stream.getStats().framesDropped > 0n) return finish(new Error("Microphone dropped audio frames"))
      recording.write(samples)
    }
    if (ended) return
    if (!stopping) return fail()
    if (stream.getStats().framesDropped > 0n) return finish(new Error("Microphone dropped audio frames"))
    finish()
  }
  void drain().catch(fail)

  return {
    async stop() {
      if (!ended && !stopping) {
        stopping = true
        timeout = setTimeout(() => finish(new Error("Microphone stop timed out")), 1000)
        stream.stop()
      }
      const error = await done.promise
      signal.throwIfAborted()
      if (error) throw error
      return recording.end()
    },
  }
}

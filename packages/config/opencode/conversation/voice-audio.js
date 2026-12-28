import { Buffer } from "node:buffer"

const rate = 16_000
const header = 44
const minimumFrames = rate * 0.02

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

export async function startCapture(Audio, signal, onError) {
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

  const buffer = Buffer.alloc(header + rate * 60 * 2)
  let size = header
  let audible = 0
  async function drain() {
    for await (const samples of stream.readable) {
      if (ended) return
      if (stream.getStats().framesDropped > 0n) return finish(new Error("Microphone dropped audio frames"))
      if (size + samples.length * 2 > buffer.length) return finish(new Error("Voice recording exceeds 60 seconds"))
      for (const sample of samples) {
        const value = Math.max(-1, Math.min(1, sample))
        if (Math.abs(value) >= 0.003) audible++
        buffer.writeInt16LE(Math.round(value * (value < 0 ? 32768 : 32767)), size)
        size += 2
      }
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
      // The level check rejects silence and isolated clicks. It cannot classify speech.
      if (size === header) throw new Error("No audio from microphone. Check input device.")
      if ((size - header) / 2 < minimumFrames) throw new Error("Recording too short. Hold Space longer.")
      if (audible < minimumFrames) throw new Error("Microphone too quiet. Check input volume.")
      return wav(buffer, size)
    },
  }
}

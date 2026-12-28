import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { ReadableStream, type ReadableStreamDefaultController } from "node:stream/web";

const audioModule = new URL("../../config/opencode/conversation/voice-audio.js", import.meta.url).href;
const { startCapture } = await import(audioModule);

function microphone() {
  const abort = new AbortController();
  const errors: Error[] = [];
  let input!: ReadableStreamDefaultController<Float32Array>;
  let ended = false;
  const source = {
    enqueue(samples: Float32Array) { input.enqueue(samples); },
    close() {
      if (!ended) input.close();
      ended = true;
    },
    fail() {
      input.error(new Error("sensitive device details"));
      ended = true;
    },
  };
  const capture = Object.assign(new EventEmitter(), {
    readable: new ReadableStream<Float32Array>({
      start(controller) { input = controller; },
      cancel() { ended = true; },
    }, { highWaterMark: 0 }),
    getStats: () => ({ framesDropped: 0n }),
    stop: () => source.close(),
    dispose: () => source.close(),
  });
  const engine = Object.assign(new EventEmitter(), {
    disposed: false,
    async openCapture(opts: { channels: number; signal: AbortSignal }) {
      if (opts.channels !== 1 || opts.signal !== abort.signal) throw new Error("invalid capture options");
      return capture;
    },
    dispose() {
      capture.dispose();
      this.disposed = true;
    },
  });
  const Audio = {
    create(opts: { sampleRate: number }) {
      if (opts.sampleRate !== 16000) throw new Error("invalid sample rate");
      return engine;
    },
  };
  const start = (sink: object = { local: false, pending: () => 0, write() { throw new Error("Unexpected segment"); } }) =>
    startCapture(Audio, abort.signal, (error: Error) => errors.push(error), sink);
  return { start, Audio, engine, capture, source, abort, errors };
}

test("voice encodes 16 kHz mono PCM16 and drains the final partial block on release", async () => {
  const mic = microphone();
  mic.capture.stop = () => {
    expect(mic.capture.readable.locked).toBe(true);
    mic.source.enqueue(Float32Array.of(-2, -0.5, 0, 0.5, 2));
    mic.source.close();
  };
  const take = await mic.start();
  mic.source.enqueue(new Float32Array(1600).fill(0.25));
  const { data, mime } = await take.stop();
  const wav = Buffer.from(data, "base64");
  expect(data).toBe(wav.toString("base64"));
  expect(mime).toBe("audio/wav");
  expect(wav.length).toBe(3254);
  expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
  expect(wav.readUInt32LE(4)).toBe(3246);
  expect(wav.toString("ascii", 8, 16)).toBe("WAVEfmt ");
  expect(wav.toString("hex", 16, 36)).toBe("1000000001000100803e0000007d000002001000");
  expect(wav.toString("ascii", 36, 40)).toBe("data");
  expect(wav.readUInt32LE(40)).toBe(3210);
  expect(wav.readInt16LE(44)).toBe(8192);
  expect(wav.toString("hex", 3244)).toBe("008000c000000040ff7f");
  expect(mic.engine.disposed).toBe(true);
  expect(mic.errors).toEqual([]);
});

test("voice distinguishes missing input, short taps and weak signals before transcription", async () => {
  for (const [samples, message] of [
    [new Float32Array(), /no audio from microphone/i],
    [Float32Array.of(1), /too short/i],
    [new Float32Array(319).fill(0.5), /too short/i],
    [new Float32Array(1600), /microphone.*quiet/i],
    [new Float32Array(1600).fill(0.0029), /microphone.*quiet/i],
    [new Float32Array(1600).fill(0.5, 0, 319), /microphone.*quiet/i],
  ] as const) {
    const mic = microphone();
    const take = await mic.start();
    mic.source.enqueue(samples);
    await expect(take.stop()).rejects.toThrow(message);
    expect(mic.engine.disposed).toBe(true);
  }
  const mic = microphone();
  const take = await mic.start();
  mic.source.enqueue(new Float32Array(1600).fill(0.003, 0, 320));
  expect((await take.stop()).mime).toBe("audio/wav");
});

test("one open mic streams past two minutes without losing, duplicating or reordering a single sample", async () => {
  const mic = microphone();
  const parts: Buffer[] = [];
  const write = (audio: { data: string }, preview = false) => {
    expect(preview).toBe(false);
    const wav = Buffer.from(audio.data, "base64");
    expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
    expect(wav.length).toBeLessThanOrEqual(44 + 30 * 16000 * 2);
    parts.push(wav.subarray(44));
  };
  const take = await mic.start({ local: false, pending: () => 0, write });
  const samples = new Float32Array(125 * 16000 + 7777);
  const expected = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const value = -500 - i % 12037;
    samples[i] = value / 32768;
    expected.writeInt16LE(value, i * 2);
  }
  for (let i = 0; i < samples.length; i += 7319) mic.source.enqueue(samples.subarray(i, i + 7319));
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(parts.length).toBeGreaterThan(4);
  expect(mic.engine.disposed).toBeFalse();
  const tail = await take.stop();
  if (tail) write(tail);
  expect(Buffer.concat(parts).equals(expected)).toBeTrue();
  expect(mic.errors).toEqual([]);
  expect(mic.engine.disposed).toBeTrue();
});

test("local live updates grow until a pause, while remote audio is delivered just once", async () => {
  for (const local of [true, false]) {
    const mic = microphone();
    const previews: number[] = [];
    const parts: number[] = [];
    const take = await mic.start({
      local, pending: () => 0,
      write(audio: { data: string }, preview = false) {
        (preview ? previews : parts).push(Buffer.from(audio.data, "base64").readUInt32LE(40) / 2);
      },
    });
    mic.source.enqueue(new Float32Array(16000 * 4).fill(0.15));
    await new Promise<void>((resolve) => setImmediate(resolve));
    if (local) {
      expect(previews.length).toBeGreaterThanOrEqual(2);
      expect(previews[0]!).toBeLessThan(previews[1]!);
    } else expect(previews).toEqual([]);
    expect(parts).toEqual([]);
    mic.source.enqueue(new Float32Array(8000).fill(0.001));
    await new Promise<void>((resolve) => setImmediate(resolve));
    expect(parts).toHaveLength(1);
    mic.source.enqueue(new Float32Array(12003).fill(0.08));
    const tail = await take.stop();
    expect(parts[0]! + Buffer.from(tail.data, "base64").readUInt32LE(40) / 2).toBe(64000 + 8000 + 12003);
  }
});

test("a short noise in the lead-in cannot turn into a separate dictated sentence", async () => {
  const mic = microphone();
  const parts: string[] = [];
  const take = await mic.start({
    local: true, pending: () => 0, write: () => parts.push("emitted"),
  });
  mic.source.enqueue(new Float32Array(32000).fill(0.01, 12000, 12800));
  mic.source.enqueue(new Float32Array(3200).fill(0.15));
  const audio = await take.stop();
  expect(parts).toEqual([]);
  expect(Buffer.from(audio.data, "base64").readUInt32LE(40)).toBe(35200 * 2);
});

test("a long lead-in does not turn a short mid-word dip into a sentence boundary", async () => {
  const mic = microphone();
  const final: string[] = [];
  const take = await mic.start({
    local: true, pending: () => 0,
    write(_: unknown, preview = false) { if (!preview) final.push("cut"); },
  });
  mic.source.enqueue(new Float32Array(32000));
  mic.source.enqueue(new Float32Array(35200).fill(0.12));
  mic.source.enqueue(new Float32Array(2560));
  mic.source.enqueue(new Float32Array(16000).fill(0.12));
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(final).toEqual([]);
  mic.source.enqueue(new Float32Array(5120));
  await take.stop();
  expect(final).toEqual(["cut"]);
});

test("a pause while a local preview is decoding closes the phrase exactly at the pause", async () => {
  const mic = microphone();
  let pending = 0;
  const sizes: number[] = [];
  const take = await mic.start({
    local: true, pending: () => pending,
    write(audio: { data: string }, preview = false) {
      if (!preview) sizes.push(Buffer.from(audio.data, "base64").readUInt32LE(40) / 2);
      pending++;
    },
  });
  mic.source.enqueue(new Float32Array(64000).fill(0.12));
  mic.source.enqueue(new Float32Array(2240));
  mic.source.enqueue(new Float32Array(16000).fill(0.12));
  await new Promise<void>((resolve) => setImmediate(resolve));
  expect(pending).toBe(2);
  expect(sizes).toEqual([66240]);
  const tail = await take.stop();
  expect(Buffer.from(tail.data, "base64").readUInt32LE(40)).toBe(32000);
});

test("a busy decoder skips previews, emits bounded chunks and preserves even a one-sample tail", async () => {
  for (const local of [false, true]) {
    for (const extra of [0, 1, 1599]) {
      const mic = microphone();
      const sizes: number[] = [];
      const write = (audio: { data: string }, preview = false) => {
        expect(preview).toBeFalse();
        sizes.push(Buffer.from(audio.data, "base64").readUInt32LE(40) / 2);
      };
      const take = await mic.start({ local, pending: () => 2, write });
      mic.source.enqueue(new Float32Array(16000 * 84 + extra).fill(0.12));
      const last = await take.stop();
      if (last) write(last);
      expect(sizes).toEqual([28 * 16000, 28 * 16000, 28 * 16000 + extra]);
      expect(mic.errors).toEqual([]);
    }
  }
});

test("voice rejects a gap reported in the final device statistics", async () => {
  const mic = microphone();
  const take = await mic.start();
  mic.source.enqueue(new Float32Array(1600).fill(0.1));
  await new Promise<void>((resolve) => setImmediate(resolve));
  mic.capture.getStats = () => ({ framesDropped: 2n });
  await expect(take.stop()).rejects.toThrow(/lost|dropped/i);
  expect(mic.engine.disposed).toBe(true);
  expect(mic.errors).toEqual([]);
});

test("a cancelled voice request never touches the device", async () => {
  const mic = microphone();
  mic.abort.abort();
  let opened = false;
  mic.Audio.create = () => { opened = true; return mic.engine; };
  await expect(mic.start()).rejects.toMatchObject({ name: "AbortError" });
  expect(opened).toBe(false);
});

test("voice releases the engine when microphone access is denied without exposing device errors", async () => {
  const mic = microphone();
  mic.engine.openCapture = async () => { throw new Error("sensitive device details"); };
  await expect(mic.start()).rejects.toThrow(/microphone/i);
  expect(mic.engine.disposed).toBe(true);
  expect(mic.errors).toEqual([]);
});

test("cancel releases a pending microphone open without waiting for the device", async () => {
  const mic = microphone();
  const pending = Promise.withResolvers<typeof mic.capture>();
  mic.engine.openCapture = () => pending.promise;
  const opening = mic.start();
  mic.abort.abort();
  expect(mic.engine.disposed).toBe(true);
  await expect(opening).rejects.toMatchObject({ name: "AbortError" });
  pending.resolve(mic.capture);
  await new Promise<void>((resolve) => setImmediate(resolve));
  mic.capture.emit("error", new Error("device failed during abort"));
  expect(mic.errors).toEqual([]);
});

test("cancel immediately releases a live mic or one waiting for tail samples and yields no audio", async () => {
  for (const draining of [false, true]) {
    const mic = microphone();
    mic.capture.stop = () => {};
    const take = await mic.start();
    mic.source.enqueue(new Float32Array(1600).fill(0.25));
    const stopping = draining ? take.stop() : undefined;
    mic.abort.abort();
    expect(mic.engine.disposed).toBe(true);
    await expect(stopping ?? take.stop()).rejects.toMatchObject({ name: "AbortError" });
    expect(mic.errors).toEqual([]);
  }
});

test("voice surfaces a device failure once during recording and discards any partial audio", async () => {
  for (const failure of ["disconnect", "read", "drop", "engine"]) {
    const mic = microphone();
    const take = await mic.start();
    mic.source.enqueue(new Float32Array(1600).fill(0.25));
    if (failure === "disconnect") mic.source.close();
    if (failure === "read") mic.source.fail();
    if (failure === "drop") mic.capture.getStats = () => ({ framesDropped: 1n });
    if (failure === "engine") mic.engine.emit("error", new Error("sensitive device details"));
    await new Promise<void>((resolve) => setImmediate(resolve));
    if (failure === "read") mic.capture.emit("error", new Error("same error, emitted late"));
    expect(mic.engine.disposed).toBe(true);
    expect(mic.errors).toHaveLength(1);
    expect(mic.errors[0]?.message).not.toContain("sensitive");
    await expect(take.stop()).rejects.toThrow(/microphone/i);
  }
});

test("voice reports a live failure at stop when no error callback was registered", async () => {
  const mic = microphone();
  const take = await startCapture(mic.Audio, mic.abort.signal);
  mic.capture.emit("error", new Error("sensitive device details"));
  expect(mic.engine.disposed).toBe(true);
  await expect(take.stop()).rejects.toThrow(/microphone/i);
});

test("voice rejects failed final reads and cleanup without leaking device details", async () => {
  for (const stage of ["read", "dispose"]) {
    const mic = microphone();
    const take = await mic.start();
    mic.source.enqueue(new Float32Array(1600).fill(0.25));
    if (stage === "read") mic.capture.stop = () => mic.source.fail();
    if (stage === "dispose") {
      const dispose = mic.engine.dispose.bind(mic.engine);
      mic.engine.dispose = () => { dispose(); throw new Error("sensitive device details"); };
    }
    await expect(take.stop()).rejects.toThrow(/microphone/i);
    expect(mic.engine.disposed).toBe(true);
    expect(mic.errors).toEqual([]);
  }
});

test("a stalled final read times out and releases the microphone", async () => {
  const mic = microphone();
  mic.capture.stop = () => {};
  const take = await mic.start();
  await expect(take.stop()).rejects.toThrow(/timed out|timeout/i);
  expect(mic.engine.disposed).toBe(true);
  expect(mic.errors).toEqual([]);
}, 2500);

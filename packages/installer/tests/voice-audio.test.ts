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
  const start = () => startCapture(Audio, abort.signal, (error: Error) => errors.push(error));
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

test("voice accepts 60 seconds and rejects a single frame over the memory limit", async () => {
  const minute = new Float32Array(960_000).fill(0.1);
  for (const excess of [false, true]) {
    const mic = microphone();
    const take = await mic.start();
    mic.source.enqueue(minute);
    if (excess) {
      mic.source.enqueue(Float32Array.of(0.1));
      await expect(take.stop()).rejects.toThrow(/60|long/i);
    } else {
      expect(Buffer.from((await take.stop()).data, "base64").length).toBe(1_920_044);
    }
    expect(mic.engine.disposed).toBe(true);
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

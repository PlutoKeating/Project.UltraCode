import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { PassThrough } from "node:stream";
import { setImmediate as settle } from "node:timers/promises";
import { join, resolve } from "node:path";

const file = new URL("../../config/opencode/conversation/voice-local.js", import.meta.url);
const { prepareLocal, localEnvironment, configureLocal } = await import(file.href);

const configuration = {
  kind: "local", binary: resolve("bin", "whisper-cli"), file: resolve("models", "a b;model.bin"), allowCPU: false,
};
const wav = { data: Buffer.from("RIFFtest").toString("base64"), mime: "audio/wav" };
const ready = "whisper_init_state: compute buffer (decode) = 96.83 MB\n";
const cpu = "whisper_init_with_params_no_state: use gpu = 0\nwhisper_model_load: CPU total size = 12.00 MB\n" + ready;

test("the detected engine is editable, saved paths are reusable and cancelling never runs the executable", async () => {
  const dir = await mkdtemp(join(tmpdir(), "uc-voice-"));
  const binary = join(dir, process.platform === "win32" ? "whisper-cli.exe" : "whisper-cli");
  const file = join(dir, "local model.bin");
  const shown: any[] = [];
  try {
    await writeFile(binary, "");
    await writeFile(file, "");
    const dialog = {
      prompt(input: any) { shown.push(input); return input.value; },
      select(input: any) { shown.push(input); return undefined; },
      alert() { throw new Error("no process should have been launched"); },
    };
    expect(await configureLocal({ ui: { dialog } }, { binary, file })).toBeUndefined();
    expect(shown[0].value).toBe(binary);
    expect(shown[1].value).toBe(file);
    expect(shown[2].options[0].value).toBe("gpu");
    expect(shown).toHaveLength(3);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
function gpu(index: number, type = 1) {
  return `whisper_init_with_params_no_state: devices    = 3
whisper_model_load: Vulkan${index} total size = 77.11 MB
whisper_backend_init_gpu: found GPU device ${index}: Vulkan${index} (type: ${type}, cnt: ${index})
whisper_backend_init_gpu: using Vulkan${index} backend
`;
}

function harness(logs: string[], code = 0, response = JSON.stringify({ transcription: [{ text: "前半" }, { text: "后半" }] }),
  config: typeof configuration & { managed?: boolean } = configuration) {
  const abort = new AbortController();
  const devices: string[] = [];
  const calls: Array<{ args: string[]; process: any; data: string; killed: boolean }> = [];
  const spawn = (command: string, args: string[], options: any) => {
    expect(command).toBe(config.binary);
    expect(options.shell).not.toBe(true);
    const model = args[args.indexOf("-m") + 1]!;
    expect(resolve(options.cwd, model)).toBe(config.file);
    if (!config.managed) expect(model).toBe(config.file);
    expect(args.includes("auto")).toBe(true);
    expect(args.slice(-2)).toEqual(["-f", "-"]);
    const stream = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(),
      kill: () => { call.killed = true; queueMicrotask(() => stream.emit("close", null)); },
    });
    const call = { args, process: stream, data: "", killed: false };
    calls.push(call);
    const output = logs.shift();
    if (output === undefined) throw new Error("unexpected extra process");
    setImmediate(() => {
      stream.stderr.write(output);
      if (output.includes("fatal")) stream.emit("close", 3);
    });
    stream.stdin.on("data", (chunk) => { call.data += chunk; });
    stream.stdin.on("end", () => {
      stream.stdout.write(response.slice(0, 10));
      stream.stdout.write(response.slice(10) + "\r\n");
      stream.emit("close", code);
    });
    return stream;
  };
  const run = (allowCPU = false) => prepareLocal({ ...config, allowCPU }, abort.signal,
    (device: string) => devices.push(device), { spawn, env: {} });
  return { calls, abort, devices, run };
}

test("managed model arguments stay ASCII even under a non-ASCII home directory", async () => {
  const root = resolve("模拟 用户", "runtime", "voice");
  const h = harness([gpu(0) + ready], 0, undefined, {
    ...configuration, managed: true, binary: join(root, "engine", "whisper-cli"), file: join(root, "model.bin"),
  });
  const send = await h.run();
  expect(h.calls[0]?.args).toContain(join("..", "model.bin"));
  expect(await send(wav)).toBe("前半后半");
});

test("local engine runs without provider credentials or unrequested device mask changes", () => {
  const env = localEnvironment({ PATH: "local", CUDA_VISIBLE_DEVICES: "2", OPENCODE_PASSWORD: "dummy", SECRET: "dummy", LD_PRELOAD: "unwanted" });
  expect(env.PATH).toBe("local");
  expect(env.CUDA_VISIBLE_DEVICES).toBe("2");
  expect(JSON.stringify(env)).not.toContain("dummy");
  expect(env.LD_PRELOAD).toBeUndefined();
});

test("audio for each part only enters a verified decoder via stdin", async () => {
  const t = harness([gpu(0)]);
  const pending = t.run();
  await settle();
  await settle();
  expect(t.calls[0]?.data).toBe("");
  expect(t.devices).toEqual([]);
  t.calls[0]!.process.stderr.write(ready);
  const send = await pending;
  expect(t.calls[0]?.data).toBe("");
  expect(t.devices).toEqual(["Vulkan0"]);
  expect(await send(wav)).toBe("前半后半");
  expect(t.calls[0]?.args).toContain("-oj");
  expect(t.calls[0]?.args.join(" ")).toContain("-oved GPU");
  expect(t.calls[0]?.data).toBe("RIFFtest");
  expect(t.calls[0]?.args).not.toContain(wav.data);
});

test("GPU-first tries another GPU after allocation failure and postpones integrated memory", async () => {
  for (const first of [gpu(0, 2) + ready, gpu(0) + "whisper_backend_init_gpu: failed to initialize Vulkan0 backend\nfatal"]) {
    const t = harness([first, gpu(1) + ready]);
    const send = await t.run(true);
    await send(wav);
    expect(t.devices).toEqual(["Vulkan1"]);
    expect(t.calls[0]?.data).toBe("");
    expect(t.calls[1]?.args.join(" ")).toContain("--device 1");
    expect(t.calls[1]?.data).toBe("RIFFtest");
  }
});

test("integrated GPU beats CPU if no discrete card can be initialized", async () => {
  const t = harness([gpu(0, 2) + ready, gpu(1) + "fatal", gpu(0, 2) + ready]);
  const send = await t.run(true);
  await send(wav);
  expect(t.devices).toEqual(["Vulkan0"]);
  expect(t.calls.some((call) => call.args.includes("--no-gpu"))).toBe(false);
});

test("an unverified GPU cannot silently receive audio on CPU, explicitly allowed CPU is last", async () => {
  const blocked = harness([cpu]);
  await expect(blocked.run()).rejects.toThrow("GPU");
  expect(blocked.calls[0]?.data).toBe("");
  expect(blocked.calls[0]?.killed).toBe(true);
  const allowed = harness([cpu, cpu]);
  const send = await allowed.run(true);
  expect(allowed.devices).toEqual(["CPU"]);
  expect(allowed.calls[1]?.args).toContain("--no-gpu");
  await send(wav);
  expect(allowed.calls.map((call) => call.data)).toEqual(["", "RIFFtest"]);
});

test("stop a CPU-only GPU probe as soon as the engine reports only one device, before waiting for model load", async () => {
  const t = harness(["whisper_init_with_params_no_state: devices = 1\r\n"]);
  const result = t.run().catch((error: Error) => error);
  await settle(); await settle();
  const stoppedBeforeModelLoad = t.calls[0]!.killed;
  t.abort.abort();
  expect(stoppedBeforeModelLoad).toBe(true);
  expect((await result).message).toContain("GPU");
  expect(t.calls[0]?.data).toBe("");
});

test("aborting during device startup or while held kills the local worker without forwarding audio", async () => {
  for (const log of [gpu(0), gpu(0) + ready]) {
    const t = harness([log]);
    const pending = t.run(true);
    await settle(); await settle();
    t.abort.abort();
    if (log.includes(ready)) {
      const send = await pending;
      await expect(send(wav)).rejects.toThrow();
    } else await expect(pending).rejects.toThrow();
    expect(t.calls[0]?.killed).toBe(true);
    expect(t.calls[0]?.data).toBe("");
  }
});

test("a failed decode is not retried on CPU and never returns partial text", async () => {
  const t = harness([gpu(0) + ready], 2);
  const send = await t.run(true);
  await expect(send(wav)).rejects.toThrow("transcription failed");
  expect(t.calls).toHaveLength(1);
});

test("untrusted relative paths never start a local process", async () => {
  const config = { ...configuration, binary: join("project", "whisper-cli") };
  await expect(prepareLocal(config, new AbortController().signal, () => {}, { env: {}, spawn: () => { throw new Error("spawned"); } })).rejects.toThrow("path");
});

test("the Windows decoder readiness line may split across stderr chunks and use CRLF", async () => {
  const t = harness([gpu(0).replaceAll("\n", "\r\n") + ready.trimEnd() + "\r"]);
  const pending = t.run();
  await settle(); await settle();
  expect(t.devices).toEqual([]);
  t.calls[0]!.process.stderr.write("\n");
  await settle();
  const devices = [...t.devices];
  t.abort.abort();
  await pending.catch(() => {});
  expect(devices).toEqual(["Vulkan0"]);
});

test("a local diagnostic, malformed result or mixed stdout never becomes draft text", async () => {
  for (const output of ["OpenVINO error: private/path", '{}', '{"transcription":[{"word":"bad"}]}',
    'warning\n{"transcription":[{"text":"ok"}]}']) {
    const t = harness([gpu(0) + ready], 0, output);
    const send = await t.run();
    await expect(send(wav)).rejects.toThrow("Invalid local transcript");
  }
});

test("without helper tools, stop an integrated probe from the inventory before it loads the model", async () => {
  const inventory = "ggml_vulkan: 0 = Intel Graphics | uma: 1 | rebar: 1\n" +
    "ggml_vulkan: 1 = NVIDIA RTX | uma: 0 | rebar: 1\n" +
    "whisper_init_with_params_no_state: devices = 3\n";
  for (const discreteWorks of [true, false]) {
    const t = harness([inventory, gpu(1) + (discreteWorks ? ready : "fatal"), inventory + gpu(0, 2) + ready]);
    const pending = t.run(true).catch((error: Error) => error);
    await settle(); await settle();
    const skippedBeforeLoading = t.calls[0]?.killed;
    if (!skippedBeforeLoading) t.abort.abort();
    expect(skippedBeforeLoading).toBe(true);
    const send = await pending;
    await send(wav);
    expect(t.devices).toEqual([discreteWorks ? "Vulkan1" : "Vulkan0"]);
    expect(t.calls.map((c) => c.args[1])).toEqual(discreteWorks ? ["0", "1"] : ["0", "1", "0"]);
    expect(t.calls.map((c) => c.data)).toEqual(discreteWorks ? ["", "RIFFtest"] : ["", "", "RIFFtest"]);
  }
});

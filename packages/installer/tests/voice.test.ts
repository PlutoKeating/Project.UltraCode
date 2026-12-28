import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { readFile } from "node:fs/promises";
import { setImmediate as settle } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { resolvePaths } from "../src/paths";
import { assetsFor } from "../src/assets";

const moduleUrl = new URL("../../config/opencode/conversation/voice.js", import.meta.url);
const { setupVoice, transcriptionModels, transcribe } = await import(moduleUrl.href);
const audio = { mime: "audio/wav", data: "c3ludGhldGlj" };
const model = { providerID: "example", id: "dictate" };
const selected = { kind: "opencode", model };
const asr = { ...model, type: "transcription", enabled: true, name: "Multilingual" };

function setup() {
  const state: Record<string, any> = {};
  const keyInput = new EventEmitter();
  const selections: any[] = [];
  const confirmations: any[] = [];
  const notices: any[] = [];
  const writes: any[] = [];
  const commands: any[] = [];
  const log: any[] = [];
  const answers: any[] = [];
  const storage: any[] = [];
  const ctx = {
    app: { version: "2.6.7" },
    renderer: Object.assign(new EventEmitter(), { keyInput }),
    storage: { store: (name: string, options: any) => {
      storage.push([name, options]);
      return [state, async (write: any) => { write(state); writes.push(JSON.stringify(state)); }];
    } },
    keymap: { layer: (factory: () => any) => commands.push(...factory().commands) },
    ui: {
      dialog: {
        select: async (options: any) => { selections.push(options); return answers.shift(); },
        confirm: async (options: any) => { confirmations.push(options); return answers.shift(); },
        alert: async (options: any) => { notices.push(options); },
      },
      toast: { show: (options: any) => notices.push(options) },
    },
    client: {
      model: { async list(input: any) { log.push(input); return { data: [asr] }; } },
      experimental: { generate: { async transcription(body: any, options: any) {
        log.push({ body, options }); return { text: "转写" };
      } } },
    },
  };
  const Audio = { create() { throw new Error("Unexpected microphone request"); }, prototype: { openCapture() {} } };
  const local = {
    async configure() { return { kind: "local", file: "/offline/model.bin" }; },
    async install() { return { selection: { kind: "local", managed: true, file: "/offline/model.bin" }, device: "Mock GPU" }; },
  };
  const mount = (options = {}) => setupVoice(ctx, Audio, () => {}, { ...local, ...options });
  const configure = async () => commands.find((command) => command.slash?.name === "voice").run();
  return { ctx, state, mount, configure, log, answers, storage, writes, notices, selections, confirmations, keyInput };
}

test("model discovery accepts enabled ASR or audio input chat, never speech output, text or disabled models", () => {
  const ref = (id: string) => ({ providerID: model.providerID, id });
  const list = transcriptionModels([
    { ...ref("silent"), type: "chat", enabled: true, capabilities: { input: ["text"], output: ["audio"] } },
    { ...ref("chat"), enabled: true, capabilities: { input: ["audio/wav"] } },
    { ...ref("speak"), type: "speech", enabled: true, capabilities: { input: ["audio"] } },
    { ...asr, ...ref("off"), enabled: false },
    asr,
    { ...asr, ...ref("chat2"), type: "chat", capabilities: { input: ["audio"] } },
  ]);
  expect(list.map((item: any) => item.value)).toEqual([model, ref("chat"), ref("chat2")]);
});

test("choosing the destination and exact model once is sufficient, dismissing the picker changes nothing", async () => {
  const h = setup();
  const dispose = h.mount();
  expect(h.storage).toEqual([["voice", { initial: {}, perServer: true }]]);
  expect(h.log).toEqual([]);
  expect(h.writes).toEqual([]);
  h.answers.push("opencode", undefined);
  await h.configure();
  expect(h.writes).toEqual([]);
  expect(h.selections[1].title).toMatch(/audio.*OpenCode|OpenCode.*音频/i);
  expect(h.selections[1].options[0].title).toContain("example/dictate");
  expect(h.log).toEqual([{ types: ["transcription", "chat"] }]);
  h.answers.push("opencode", model);
  await h.configure();
  expect(h.state.selection).toEqual(selected);
  expect(h.confirmations).toEqual([]);
  expect(h.writes.length).toBe(1);
  expect(h.writes[0]).not.toContain("audio");
  h.answers.push("off");
  await h.configure();
  expect(h.state.selection).toEqual({ kind: "off" });
  dispose();
  expect(h.keyInput.listenerCount("keypress")).toBe(0);
});

test("local setup never queries a provider even when remote choices are available", async () => {
  const h = setup();
  const dispose = h.mount();
  h.answers.push("local");
  await h.configure();
  expect(h.log).toEqual([]);
  expect(h.state.selection.kind).toBe("local");
  expect(h.state.selection.managed).toBe(true);
  expect(h.selections).toHaveLength(1);
  expect(h.notices.at(-1).message).toContain("Mock GPU");
  h.answers.push("custom");
  await h.configure();
  expect(h.state.selection.managed).toBeUndefined();
  dispose();
});

test("no model, dismissed picker, old host and unreachable catalog do not auto-select, store or reveal errors", async () => {
  for (const reason of ["empty", "dismiss", "missing", "failure"]) {
    const h = setup();
    if (reason === "empty") h.ctx.client.model.list = async () => ({ data: [] });
    if (reason === "failure") h.ctx.client.model.list = async () => { throw new Error("private_details"); };
    if (reason === "missing") Object.assign(h.ctx.client, { experimental: undefined });
    const dispose = h.mount();
    h.answers.push("opencode", undefined);
    await h.configure();
    expect(h.writes).toEqual([]);
    expect(JSON.stringify(h.notices)).not.toContain("private_details");
    if (reason !== "dismiss") expect(h.notices.length).toBeGreaterThan(0);
    dispose();
  }
});

test("OpenCode receives only the selected ref, WAV and AbortSignal, with no credentials, draft, language or session", async () => {
  const h = setup();
  const { signal } = new AbortController();
  expect(await transcribe(h.ctx.client, selected, audio, signal)).toBe("转写");
  expect(h.log).toEqual([{ body: { model, audio }, options: { signal } }]);
  h.ctx.client.experimental.generate.transcription = async () => { throw new Error("private_details"); };
  await expect(transcribe(h.ctx.client, selected, audio, signal)).rejects.toThrow("OpenCode transcription failed");
  await expect(transcribe(h.ctx.client, { kind: "unknown", model }, audio, signal)).rejects.toThrow();
  expect(h.log).toHaveLength(1);
});

test("installation embeds every imported voice module without an external plugin or config dependency", async () => {
  const assets = await assetsFor(resolvePaths({ HOME: "/virtual" }));
  const root = "ultracode/conversation/";
  const files = new Map(assets.map((asset) => [asset.target, asset.content]));
  for (const file of ["voice.js", "voice-audio.js", "voice-input.js", "voice-local.js", "voice-devices.js", "voice-setup.js", "voice-download.js"]) {
    expect(files.get(root + file)).toBe(await readFile(new URL(file, moduleUrl), "utf8"));
  }
  expect(files.get(root + "tui.tsx")).toContain("setupVoice(");
});

test("invalid, missing and unsupported stored choices cannot authorize recording", async () => {
  const { voiceChoice } = await import(moduleUrl.href);
  const h = setup();
  const read = (choice: any) => voiceChoice(h.ctx.client, choice);
  for (const value of [undefined, {}, { kind: "unknown" }, { kind: "opencode" },
    { kind: "opencode", model: { id: " ", providerID: "provider" } },
    { kind: "local", binary: "./whisper-cli", file: "x.bin" }]) {
    expect(read(value)).toBeUndefined();
  }
  expect(read({ kind: "off" })).toEqual({ kind: "off" });
  expect(read(selected)).toEqual(selected);
  Object.assign(h.ctx.client, { experimental: undefined });
  expect(read(selected)).toBeUndefined();
});

test("an older TUI without the storage contract still loads existing commands with no voice listeners", () => {
  const h = setup();
  Object.assign(h.ctx, { storage: undefined });
  const dispose = h.mount();
  expect(h.keyInput.listenerCount("keypress")).toBe(0);
  dispose();
});

async function openCodeSDK() {
  // Exercise the client used by the actual plugin SDK, with the network replaced.
  const manifest = new URL("../../plugin-gui/package.json", import.meta.url);
  const sdk = import.meta.resolve("@opencode/plugin/tui", fileURLToPath(manifest));
  const { OpenCode } = await import(import.meta.resolve("@opencode/client", fileURLToPath(sdk)));
  return OpenCode;
}

test("a successful empty response, a malformed response and a provider login error stay distinct", async () => {
  const OpenCode = await openCodeSDK();
  const replies = [
    Response.json({ data: { text: "", tokens: { input: 105, output: 6 } } }),
    Response.json({ data: { text: 42, native: "private_details" } }),
    Response.json({ data: {} }),
    Response.json({
      _tag: "ProviderRequestError", providerID: "example", reason: "authentication", status: 401, message: "private_details",
    }, { status: 502 }),
    Response.json({ message: "private_details", reason: "authentication" }, { status: 502 }),
  ];
  let calls = 0;
  const client = OpenCode.make({
    baseUrl: "https://fixture.invalid",
    async fetch() { return replies[calls++]; },
  });
  const request = () => transcribe(client, selected, audio, new AbortController().signal);
  expect(await request()).toBe("");
  for (const expected of [/invalid.*response/i, /invalid.*response/i, /sign in.*\/connect/i, /OpenCode transcription failed/]) {
    const result = await request().catch((error: Error) => error);
    expect(result).toBeInstanceOf(Error);
    expect(result.message).toMatch(expected);
    expect(result.message).not.toContain("private_details");
  }
  expect(calls).toBe(replies.length);
});

test("the pinned OpenCode SDK lists voice models and unwraps the transcription HTTP envelope", async () => {
  const OpenCode = await openCodeSDK();
  const calls: unknown[] = [];
  const client = OpenCode.make({
    baseUrl: "https://fixture.invalid",
    async fetch(input: string, init: RequestInit) {
      const req = new Request(input, init);
      const url = new URL(req.url);
      calls.push([req.method, url.pathname, url.searchParams.getAll("types"), req.method === "POST" ? await req.json() : null]);
      return Response.json({ data: req.method === "GET" ? [asr] : { text: "听写" } });
    },
  });
  const h = setup();
  h.ctx.client = client;
  h.answers.push("opencode", model);
  const dispose = h.mount();
  await h.configure();
  expect(h.state.selection).toEqual(selected);
  expect(await transcribe(client, h.state.selection, audio, new AbortController().signal)).toBe("听写");
  expect(calls).toEqual([
    ["GET", "/api/model", ["transcription", "chat"], null],
    ["POST", "/api/experimental/generate/transcription", [], { model, audio }],
  ]);
  dispose();
});

test("one hold feeds the SDK disjoint WAVs, inserts before release and drains the queued tail", async () => {
  const OpenCode = await openCodeSDK();
  const h = setup();
  h.state.selection = selected;
  const requests: Array<ReturnType<typeof Promise.withResolvers<Response>>> = [];
  const sizes: number[] = [];
  h.ctx.client = OpenCode.make({
    baseUrl: "https://fixture.invalid",
    async fetch(input: string, init: RequestInit) {
      const req = new Request(input, init);
      expect(req.method).toBe("POST");
      expect(new URL(req.url).pathname).toBe("/api/experimental/generate/transcription");
      const body = await req.json() as { model: unknown; audio: typeof audio };
      expect(body.model).toEqual(model);
      expect(body.audio.mime).toBe("audio/wav");
      const bytes = Buffer.from(body.audio.data, "base64");
      expect(bytes.readUInt32LE(40)).toBe(bytes.length - 44);
      sizes.push((bytes.length - 44) / 2);
      const response = Promise.withResolvers<Response>();
      requests.push(response);
      return response.promise;
    },
  });
  let draft = "首尾";
  let offset = 1;
  const editor = {
    traits: { owner: "opencode", role: "prompt" },
    editBuffer: { cellOffsetToStringIndex: (n: number) => n },
    get plainText() { return draft; },
    get logicalCursor() { return { row: 0, col: offset }; },
    get cursorOffset() { return offset; },
    insertText(value: string) {
      draft = draft.slice(0, offset) + value + draft.slice(offset);
      offset += value.length;
    },
    deleteRange(_: number, start: number, _row: number, end: number) {
      draft = draft.slice(0, start) + draft.slice(end);
      offset = start;
    },
  };
  Object.assign(h.ctx.renderer, { currentFocusedEditor: editor });
  Object.assign(h.ctx.keymap, { mode: { current: () => "base" } });
  Object.assign(h.ctx.ui, { router: { current: () => ({ type: "home" }) } });
  let source!: ReadableStreamDefaultController<Float32Array>;
  const mic = new ReadableStream<Float32Array>({ start(c) { source = c; } });
  let opened = 0, stopped = 0;
  const capture = Object.assign(new EventEmitter(), {
    readable: mic, getStats: () => ({ framesDropped: 0n }),
    stop() { source.close(); stopped++; },
  });
  const Audio = {
    prototype: { openCapture() {} },
    create() {
      opened++;
      return Object.assign(new EventEmitter(), { openCapture: async () => capture, dispose() {} });
    },
  };
  const statuses: string[] = [];
  const dispose = setupVoice(h.ctx, Audio, (message: string) => statuses.push(message));
  const key = { name: "space", preventDefault() {}, stopPropagation() {} };
  h.keyInput.emit("keypress", key);
  editor.insertText(" ");
  h.keyInput.emit("keypress", { ...key, repeated: true });
  await settle();
  source.enqueue(new Float32Array(16000 * 7).fill(0.12));
  await settle();
  expect(sizes).toEqual([16000 * 6]);
  requests[0]!.resolve(Response.json({ data: { text: "壹" } }));
  await settle();
  expect(draft).toBe("首壹尾");
  expect(stopped).toBe(0);
  source.enqueue(new Float32Array(16000 * 118 + 1).fill(0.12));
  await settle();
  expect(requests).toHaveLength(2);
  h.keyInput.emit("keyrelease", key);
  await settle();
  expect(stopped).toBe(1);
  for (let i = 1; i < 7; i++) {
    requests[i]!.resolve(Response.json({ data: { text: "贰" } }));
    await settle();
  }
  expect(sizes).toEqual([6, 6, 28, 28, 28, 28].map((n) => n * 16000).concat(16001));
  expect(opened).toBe(1);
  expect(h.confirmations).toEqual([]);
  expect(h.notices).toEqual([]);
  expect(statuses.at(-1)).toBe("");
  expect(draft).toBe("首壹贰贰贰贰贰贰尾");
  dispose();
});

test("an interrupted setup preserves the previous model, even if a worker finishes after Esc or teardown", async () => {
  for (const mode of ["cancel", "dispose", "failure"]) {
    const h = setup();
    h.state.selection = selected;
    const stop = Promise.withResolvers<() => void>();
    const complete = Promise.withResolvers<any>();
    const events: string[] = [];
    const dispose = h.mount({
      progress(_title: string, cancel: () => void) {
        stop.resolve(cancel);
        return { close() { events.push("close"); }, update() { events.push("step"); } };
      },
      install(signal: AbortSignal, progress: (name: string) => void) {
        signal.addEventListener("abort", () => events.push("cancel"));
        progress("devices");
        return complete.promise;
      },
    });
    h.answers.push("local");
    const action = h.configure();
    const cancel = await stop.promise;
    await h.configure();
    expect(h.selections).toHaveLength(1);
    if (mode === "dispose") dispose();
    if (mode === "cancel") cancel();
    if (mode === "failure") complete.reject(Object.assign(new Error("private_details"), { code: "network" }));
    else complete.resolve({ selection: { kind: "local" }, device: "CPU" });
    await action;
    expect(events).toEqual(mode === "failure" ? ["step", "close"] : ["step", "cancel", "close"]);
    expect(h.writes).toEqual([]);
    expect(h.state.selection).toEqual(selected);
    expect(h.notices.length).toBe(mode === "failure" ? 1 : 0);
    expect(JSON.stringify(h.notices)).not.toContain("private_details");
    if (mode !== "dispose") dispose();
  }
});

test("when OpenCode reconciles objects in place a removed managed cache can be replaced without restart", async () => {
  const h = setup();
  h.state.selection = { kind: "local", managed: true, binary: resolve("gone/whisper-cli"), file: resolve("gone/model.bin") };
  // Model the stable identity of the Solid store's reconciled selection.
  Object.assign(h.ctx.storage, { store: () => [h.state, (write: (draft: any) => void) => {
    const next: any = {};
    write(next);
    for (const key in h.state.selection) delete h.state.selection[key];
    Object.assign(h.state.selection, next.selection);
  }] });
  const dispose = h.mount({ install: async () => ({
    selection: { kind: "local", managed: true, binary: resolve("restored/whisper-cli"), file: resolve("restored/model.bin") },
    device: "CPU",
  }) });
  h.answers.push("local", "off", undefined);
  await h.configure();
  expect(h.notices.at(-1).message).toContain("CPU");
  expect(h.notices.at(-1).variant).toBe("warning");
  await h.configure();
  await h.configure();
  expect(h.selections.map((item) => item.current)).toEqual([undefined, "local", "off"]);
  dispose();
});

test("the first hold offers just local and cloud, saves once, and leaves the existing draft intact", async () => {
  const h = setup();
  let draft = "开头";
  const editor = {
    traits: { owner: "opencode", role: "prompt" },
    editBuffer: { cellOffsetToStringIndex: (n: number) => n },
    get plainText() { return draft; },
    get logicalCursor() { return { row: 0, col: draft.length }; },
    get cursorOffset() { return draft.length; },
    deleteRange(_row: number, col: number) { draft = draft.slice(0, col); },
  };
  Object.assign(h.ctx.renderer, { currentFocusedEditor: editor });
  Object.assign(h.ctx.keymap, { mode: { current: () => "base" } });
  Object.assign(h.ctx.ui, { router: { current: () => ({ type: "home" }) } });
  const dispose = h.mount();
  const key = { name: "space", preventDefault() {}, stopPropagation() {} };
  h.answers.push("local");
  h.keyInput.emit("keypress", key);
  draft += " ";
  h.keyInput.emit("keypress", { ...key, repeated: true });
  expect(h.selections.length).toBe(0);
  h.keyInput.emit("keyrelease", key);
  await settle();
  expect(h.selections).toHaveLength(1);
  expect(h.selections[0].options.map((opt: any) => opt.value)).toEqual(["local", "opencode"]);
  expect(h.confirmations).toEqual([]);
  expect(h.log).toEqual([]);
  expect(h.writes).toHaveLength(1);
  expect(draft).toBe("开头");
  dispose();
});

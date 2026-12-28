import { expect, test } from "bun:test";
import { EventEmitter } from "node:events";
import { setImmediate as settle } from "node:timers/promises";

const source = new URL("../../config/opencode/conversation/voice-input.js", import.meta.url);
const { mountVoiceInput } = await import(source.href);

function clock() {
  let time = 1;
  let id = 0;
  const jobs = new Map<number, { at: number; fn: () => void }>();
  return {
    now: () => time,
    set(fn: () => void, delay: number) {
      jobs.set(++id, { at: time + delay, fn });
      return id;
    },
    clear(key: number) { jobs.delete(key); },
    tick(ms: number) {
      const end = time + ms;
      while (jobs.size) {
        const [key, job] = [...jobs].sort((a, b) => a[1].at - b[1].at)[0]!;
        if (job.at > end) break;
        time = job.at;
        jobs.delete(key);
        job.fn();
      }
      time = end;
    },
    jobs,
  };
}

// A fixed wide prefix means cell offsets and string indices deliberately disagree.
function editor(prefix = "中🙂  ", suffix = "文") {
  let text = prefix + suffix;
  let index = prefix.length;
  const origin = { row: 1, col: 8 };
  return {
    traits: { owner: "opencode", role: "prompt", status: "" } as Record<string, string>,
    selected: false,
    hasSelection() { return this.selected; },
    get plainText() { return text; },
    get logicalCursor() { return { row: origin.row, col: origin.col + index - prefix.length }; },
    get cursorOffset() { return 42 + index; },
    editBuffer: { cellOffsetToStringIndex: (n: number) => n - 42 },
    getTextRange(start: number, end: number) { return text.slice(start === 0 ? 0 : start - 42, end - 42); },
    insertText(value: string) {
      text = text.slice(0, index) + value + text.slice(index);
      index += value.length;
    },
    deleteRange(row: number, col: number, endRow: number, endCol: number) {
      expect([row, endRow, endCol]).toEqual([origin.row, origin.row, this.logicalCursor.col]);
      index = prefix.length + col - origin.col;
      text = text.slice(0, index) + text.slice(index + endCol - col);
    },
    move() { index++; },
  };
}

function setup(prefix?: string, suffix?: string) {
  const time = clock();
  const keys = new EventEmitter();
  const target = editor(prefix, suffix);
  const renderer = Object.assign(new EventEmitter(), { currentFocusedEditor: target, keyInput: keys });
  const commands = new Map<string, any>();
  const session = { id: "s1", parentID: "" };
  const route = { type: "session", sessionID: session.id };
  const form = { id: "form1", metadata: { kind: "question" } };
  const ui = { mode: "base", route, form, forms: ["s1"] };
  const ctx = {
    renderer,
    keymap: {
      mode: { current: () => ui.mode },
      layer: (factory: () => any) => factory().commands.forEach((c: any) => commands.set(c.bind, c)),
    },
    ui: { router: { current: () => route } },
    data: { session: {
      get: () => session, family: () => ["s1", "s2"],
      form: { list: (id: string) => ui.forms.includes(id) ? [form] : [] },
    } },
  };
  const transcripts: Array<ReturnType<typeof Promise.withResolvers<string>>> = [];
  const signals: AbortSignal[] = [];
  const errors: string[] = [];
  const statuses: string[] = [];
  const log: string[] = [];
  const io = {
    selection: { kind: "opencode", model: "test" } as any,
    choice: () => io.selection,
    configure: () => { log.push("setup"); },
    status: (value: string) => statuses.push(value),
    error: (value: string) => errors.push(value),
    async capture(signal: AbortSignal, _fail: (e: Error) => void) {
      signals.push(signal);
      log.push("open");
      return { async stop() { log.push("stop"); return { data: "audio" }; } };
    },
    async transcribe(_choice: any, audio: any, signal: AbortSignal) {
      expect(audio.data).toBe("audio");
      expect(signal.aborted).toBe(false);
      log.push("transcribe");
      const req = Promise.withResolvers<string>();
      transcripts.push(req);
      return req.promise;
    },
  };
  const dispose = mountVoiceInput(ctx, io, time);
  function press(delta = 0, extra: Record<string, unknown> = {}) {
    time.tick(delta);
    const key = {
      name: "space", sequence: " ", eventType: "press", source: "raw", stopped: false, defaultPrevented: false,
      preventDefault() { this.defaultPrevented = true; },
      stopPropagation() { this.stopped = true; },
      ...extra,
    };
    keys.emit("keypress", key);
    if (!key.stopped && !key.defaultPrevented) renderer.currentFocusedEditor.insertText(key.sequence);
    return key;
  }
  async function hold() {
    for (const interval of [0, 350, 33, 34, 33, 34, 33]) press(interval);
    await settle();
  }
  function release() { keys.emit("keyrelease", { name: "space", source: "kitty" }); }
  const cancel = () => commands.get("escape,ctrl+c").run();
  return { press, hold, release, cancel, time, target, keys, renderer, io, dispose, signals, log, statuses, errors, transcripts, ui, session, commands };
}

test("normal taps, rapid bursts, modified spaces and bracketed paste keep normal typing and never open audio", () => {
  const t = setup("", "");
  for (const gap of [0, 240, 150, 90, 200, 0, 1, 0, 1, 0]) expect(t.press(gap).defaultPrevented).toBe(false);
  t.keys.emit("paste", {});
  for (let i = 0; i < 12; i++) t.press(i === 1 ? 270 : 30, { shift: true });
  t.time.tick(2000);
  expect(t.log).toEqual([]);
  expect(t.target.plainText).toBe(" ".repeat(22));
  t.dispose();
});

test("raw repeats rewind only new spaces, release by idle gap inserts at the original wide cursor", async () => {
  const t = setup();
  await t.hold();
  expect(t.log).toEqual(["open"]);
  expect(t.target.plainText).toBe("中🙂  文");
  const repeat = t.press(30);
  expect(repeat.stopped && repeat.defaultPrevented).toBe(true);
  t.time.tick(100);
  expect(t.log).toEqual(["open"]);
  t.time.tick(100);
  await settle();
  expect(t.log).toEqual(["open", "stop", "transcribe"]);
  t.transcripts[0]!.resolve("  听写\n第二行  ");
  await settle();
  expect(t.target.plainText).toBe("中🙂  听写\n第二行文");
  expect(t.errors).toEqual([]);
  expect(t.statuses.at(-1)).toBe("");
  t.dispose();
  expect(t.time.jobs.size).toBe(0);
});

test("recordings rejected at release never show Transcribing or reach the model", async () => {
  const t = setup();
  t.io.capture = async () => ({ async stop() { throw new Error("Microphone too quiet"); } });
  await t.hold();
  t.release();
  await settle();
  expect(t.statuses).not.toContain("Transcribing…");
  expect(t.errors).toEqual(["Microphone too quiet"]);
  expect(t.transcripts).toHaveLength(0);
  expect(t.target.plainText).toBe("中🙂  文");
  t.dispose();
});

test("a model returning no text leaves the draft intact and never retries or switches providers", async () => {
  for (const local of [false, true]) {
    const t = setup();
    if (local) Object.assign(t.io, {
      selection: { kind: "local", file: "/private/model.bin" },
      prepare: async () => async () => { t.log.push("local"); return "  \n"; },
    });
    await t.hold();
    t.release();
    await settle();
    if (!local) t.transcripts[0]!.resolve("");
    await settle();
    expect(t.statuses).toContain("Transcribing…");
    expect(t.statuses.at(-1)).toBe("");
    expect(t.errors).toHaveLength(1);
    expect(t.errors[0]).toMatch(local ? /local model returned no text/i : /model returned no text.*\/voice/i);
    expect(t.errors[0]).not.toMatch(/microphone|speech|private/i);
    expect(t.log).toEqual(["open", "stop", local ? "local" : "transcribe"]);
    expect(t.target.plainText).toBe("中🙂  文");
    expect(t.signals[0]?.aborted).toBe(true);
    expect(t.time.jobs.size).toBe(0);
    t.dispose();
  }
});

test("Kitty repeated and release events finish directly even with an empty home prompt", async () => {
  const t = setup("", "");
  t.ui.route.type = "home";
  t.press(0, { source: "kitty" });
  t.press(230, { source: "kitty", repeated: true });
  await settle();
  expect(t.log).toEqual(["open"]);
  t.release();
  await settle();
  t.transcripts[0]!.resolve("Hello");
  await settle();
  expect(t.target.plainText).toBe("Hello");
  expect(t.log).toEqual(["open", "stop", "transcribe"]);
  t.dispose();
});

test("first hold opens settings only after release, with no mic or upload, and off disables detection", async () => {
  const t = setup();
  t.io.selection = undefined;
  await t.hold();
  expect(t.log).toEqual([]);
  t.time.tick(220);
  expect(t.log).toEqual(["setup"]);
  expect(t.target.plainText).toBe("中🙂  文");
  t.io.selection = { kind: "off" };
  await t.hold();
  t.release();
  expect(t.log).toEqual(["setup"]);
  expect(t.target.plainText).toBe("中🙂  " + " ".repeat(7) + "文");
  t.dispose();
});

test("Esc cancels while holding, drains only continued repeats, and does not consume the next tap", async () => {
  const t = setup();
  await t.hold();
  expect(t.commands.get("escape,ctrl+c").enabled()).toBe(true);
  t.cancel();
  expect(t.signals[0]?.aborted).toBe(true);
  for (let i = 0; i < 6; i++) expect(t.press(35).stopped).toBe(true);
  t.release();
  expect(t.press(10).stopped).toBe(false);
  expect(t.target.plainText).toBe("中🙂   文");
  expect(t.log).toEqual(["open"]);
  expect(t.commands.get("escape,ctrl+c").enabled()).toBe(false);
  t.dispose();
});

test("blur, paste, focus loss, route change, moved cursor, new text, consent change and disposal drop stale results", async () => {
  for (const reason of ["blur", "paste", "focus", "session", "cursor", "text", "choice", "dispose", "escape"]) {
    const t = setup();
    await t.hold();
    t.release();
    await settle();
    switch (reason) {
      case "blur": t.renderer.emit("blur"); break;
      case "paste": t.keys.emit("paste", {}); break;
      case "focus": t.renderer.currentFocusedEditor = editor(); break;
      case "session": t.ui.route.sessionID = "s2"; break;
      case "cursor": t.target.move(); break;
      case "text": t.target.insertText("typing"); break;
      case "choice": t.io.selection.model = "other"; break;
      case "dispose": t.dispose(); break;
      case "escape": t.cancel(); break;
    }
    t.transcripts[0]!.resolve("wrong!");
    await settle();
    expect(t.target.plainText).toBe(reason === "text" ? "中🙂  typing文" : "中🙂  文");
    expect(t.renderer.currentFocusedEditor.plainText).not.toContain("wrong!");
    t.dispose();
    expect(t.time.jobs.size).toBe(0);
    expect(t.keys.listenerCount("keypress")).toBe(0);
  }
});

test("an edited draft is discarded before sending audio and Enter cannot submit while recording", async () => {
  const t = setup();
  await t.hold();
  expect(t.commands.get("return").enabled()).toBe(true);
  t.target.move();
  t.release();
  await settle();
  expect(t.log).toEqual(["open"]);
  expect(t.signals[0]?.aborted).toBe(true);
  t.dispose();
});

test("a second dictation cancels a pending result and does not leak spaces", async () => {
  const t = setup();
  await t.hold();
  t.release();
  await settle();
  await t.hold();
  expect(t.signals[0]?.aborted).toBe(true);
  t.release();
  await settle();
  t.transcripts[1]!.resolve("second");
  t.transcripts[0]!.resolve("first");
  await settle();
  expect(t.target.plainText).toBe("中🙂  second文");
  t.dispose();
});

test("only owned prompts and actual custom question answers are eligible, never password dialogs or shell", async () => {
  for (const mode of ["modal", "shell", "selected", "other", "secret", "question", "child-question"]) {
    const t = setup();
    if (mode === "modal") t.ui.mode = "modal";
    if (mode === "shell") t.target.traits.status = "SHELL";
    if (mode === "selected") t.target.selected = true;
    if (mode === "other") t.target.traits.owner = "plugin";
    if (["secret", "question", "child-question"].includes(mode)) {
      t.ui.mode = "form";
      t.target.traits = { status: "ANSWER" };
      if (mode === "secret") t.ui.form.metadata.kind = "auth";
      if (mode === "child-question") t.ui.forms = ["s2"];
    }
    await t.hold();
    if (mode.endsWith("question")) {
      expect(t.log).toEqual(["open"]);
      t.ui.form.id = "other";
      t.release();
      await settle();
      expect(t.signals[0]?.aborted).toBe(true);
    } else expect(t.log).toEqual([]);
    t.dispose();
  }
});

test("release while opening, capture failure and transcription timeout clean up without inserting", async () => {
  for (const reason of ["open", "failure", "timeout"]) {
    const t = setup();
    if (reason === "open") t.io.capture = (signal) => { t.signals.push(signal); return new Promise(() => {}); };
    if (reason === "failure") t.io.capture = async (signal) => { t.signals.push(signal); throw new Error("Microphone unavailable"); };
    await t.hold();
    t.release();
    await settle();
    t.time.tick(130000);
    expect(t.signals[0]?.aborted).toBe(true);
    expect(t.target.plainText).toBe("中🙂  文");
    if (reason !== "open") expect(t.errors.length).toBe(1);
    t.dispose();
  }
});

test("queued spaces after focus loss are drained through release, with the microphone already closed", async () => {
  const t = setup();
  await t.hold();
  t.renderer.emit("blur");
  expect(t.signals[0]?.aborted).toBe(true);
  for (let i = 0; i < 9; i++) t.press(30);
  t.release();
  expect(t.target.plainText).toBe("中🙂  文");
  expect(t.log).toEqual(["open"]);
  t.dispose();
});

test("start the local decoder while listening, stop the microphone on release even if the GPU is still loading", async () => {
  const t = setup();
  const ready = Promise.withResolvers<(audio: any) => Promise<string>>();
  const requests: any[] = [];
  Object.assign(t.io, {
    selection: { kind: "local", file: "model" },
    prepare: (choice: any, signal: AbortSignal) => {
      expect(choice.kind).toBe("local");
      expect(signal.aborted).toBe(false);
      t.log.push("init");
      return ready.promise;
    },
  });
  await t.hold();
  expect(t.log).toEqual(["open", "init"]);
  t.release();
  await settle();
  expect(t.log).toEqual(["open", "init", "stop"]);
  ready.resolve(async (wav) => { requests.push(wav); return "设备"; });
  await settle();
  expect(requests).toEqual([{ data: "audio" }]);
  expect(t.target.plainText).toBe("中🙂  设备文");
  t.dispose();
});

test("revoking consent while preparing the GPU prevents sending the recording", async () => {
  const t = setup();
  const ready = Promise.withResolvers<(audio: any) => Promise<string>>();
  let sent = false;
  Object.assign(t.io, { selection: { kind: "local" }, prepare: () => ready.promise });
  await t.hold();
  t.release();
  await settle();
  t.io.selection = { kind: "off" };
  ready.resolve(async () => { sent = true; return "discard"; });
  await settle();
  expect(sent).toBe(false);
  expect(t.signals[0]?.aborted).toBe(true);
  t.dispose();
});

test("a delayed PTY batch still detects a hold, while a pasted or irregular burst stays literal", async () => {
  for (const gaps of [[0, 362, 189, 0, 1, 0, 59, 20], [0, 365, 30, 0, 58, 0, 32]]) {
    const t = setup();
    for (const gap of gaps) t.press(gap);
    await settle();
    expect(t.log).toEqual(["open"]);
    expect(t.target.plainText).toBe("中🙂  文");
    t.dispose();
  }
  const t = setup("", "");
  for (const gap of [0, 360, 0, 1, 0, 0, 2, 0, 1, 0]) t.press(gap);
  expect(t.log).toEqual([]);
  expect(t.target.plainText).toBe(" ".repeat(10));
  t.dispose();
});

test("an explicit repeat waits for release even with slow repeats, a lost release discards audio", async () => {
  for (const lost of [false, true]) {
    const t = setup();
    t.press(0, { source: "kitty" });
    for (const delta of [360, 270, 335]) {
      t.press(delta, { source: "kitty", repeated: true });
      await settle();
    }
    expect(t.log).toEqual(["open"]);
    if (lost) t.time.tick(4000);
    t.release();
    await settle();
    expect(t.log).toEqual(lost ? ["open"] : ["open", "stop", "transcribe"]);
    if (lost) expect(t.signals[0]?.aborted).toBe(true);
    t.dispose();
  }
});

test("no late input can restart the microphone while this terminal has lost focus", async () => {
  const t = setup("", "");
  await t.hold();
  t.renderer.emit("blur");
  t.time.tick(1000);
  await t.hold();
  t.release();
  expect(t.log).toEqual(["open"]);
  expect(t.target.plainText).toBe("");
  t.renderer.emit("focus");
  await t.hold();
  expect(t.log).toEqual(["open", "open"]);
  t.dispose();
});

test("typing after cancellation immediately restores ordinary space taps", async () => {
  const t = setup("", "");
  await t.hold();
  t.cancel();
  t.press(10, { name: "a", sequence: "a" });
  expect(t.press(60).stopped).toBe(false);
  expect(t.target.plainText).toBe("a ");
  t.dispose();
});

test("a tap just before a hold or a subsequent dictation keeps its separator", async () => {
  for (const taps of [1, 2]) {
    const t = setup("前", "后");
    for (let i = 0; i < taps; i++) t.press(210);
    t.time.tick(190);
    await t.hold();
    expect(t.log).toEqual(["open"]);
    t.release();
    await settle();
    t.transcripts[0]!.resolve("第一句");
    await settle();
    t.press(60);
    t.time.tick(320);
    await t.hold();
    expect(t.log).toEqual(["open", "stop", "transcribe", "open"]);
    t.release();
    await settle();
    t.transcripts[1]!.resolve("第二句");
    await settle();
    expect(t.target.plainText).toBe("前" + " ".repeat(taps) + "第一句 第二句后");
    t.dispose();
  }
});

test("OpenCode 2.3.2 can measure the wide prefix without cellOffsetToStringIndex", async () => {
  const t = setup("前🙂", "后");
  Reflect.deleteProperty(t.target.editBuffer, "cellOffsetToStringIndex");
  await t.hold();
  expect(t.log).toEqual(["open"]);
  t.release();
  await settle();
  t.transcripts[0]!.resolve("输入");
  await settle();
  expect(t.target.plainText).toBe("前🙂输入后");
  t.dispose();
});

test("a fast keyboard repeat delay after a separator is distinct from a stalled PTY batch", async () => {
  for (const between of [140, 190, 250, 400]) {
    for (const delay of [140, 175, 200, 230, 240, 350]) {
      const t = setup("前", "后");
      for (const gap of [0, between, delay, 33, 33, 33, 33]) t.press(gap);
      await settle();
      expect(t.log).toEqual(["open"]);
      expect(t.target.plainText).toBe("前 后");
      t.dispose();
    }
  }
});

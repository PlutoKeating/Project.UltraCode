import { expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { setImmediate as settle } from "node:timers/promises";

const gui = fileURLToPath(new URL("../../config/opencode/conversation/gui/", import.meta.url));

function signal() {
  const callbacks = new Set<(...args: any[]) => void>();
  return {
    Version: () => 0,
    Connect(callback: (...args: any[]) => void) { callbacks.add(callback); },
    Fire(...args: unknown[]) { for (const callback of callbacks) callback(...args); },
  };
}

const initial = {
  permissions: "manual", direction: "manual", checkpoints: { other: "next" },
  goals: { ses: { status: "active", objective: "Ship it", rounds: 3, maxRounds: 60 } },
};

async function setup() {
  const english = JSON.parse(await readFile(join(gui, "locales/en.json"), "utf8"));
  const js = await readFile(join(gui, "init.js"), "utf8");
  const module = { exports: null as any };
  const ui = {
    settingsList: (_: unknown, rows: unknown[]) => rows,
    settingsRow: (props: object, control: unknown) => ({ ...props, control }),
    switch: (props: object) => props,
    button: (props: object) => props,
    row: (_: unknown, children: unknown[]) => children,
  };
  const imports: Record<string, unknown> = {
    "@opencode/plugin": { defineWindow: (fn: unknown) => fn },
    "@opencode/ui": ui,
  };
  const task = { spawn: (fn: () => unknown) => fn(), wait: settle };
  new Function("module", "require", "task", js)(module, (id: string) => imports[id], task);
  const calls: Array<{ id: string; method: string; input: any; options: any }> = [];
  const errors: string[] = [];
  const events = signal();
  const route = { id: "ses", directory: "/work" };
  const services = {
    I18n: { T: (key: string) => english[key] },
    Toast: { Info() {}, Error: (message: string) => errors.push(message) },
    Sessions: { Routed: () => route, RoutedChanged: signal() },
    Servers: { Current: () => "local", Changed: signal() },
    Server: {
      Connected: signal(),
      OnEvent: (name: string) => name === "rpc.ultracode.changed" ? events : signal(),
      async RpcAsync(id: string, method: string, input: any, options: any): Promise<any> {
        calls.push({ id, method, input, options });
        const output = method.startsWith("prompts") ? { ok: true, output: "Pack version: 1" } : initial;
        return { ok: true, status: 200, json: { output } };
      },
    },
  };
  const commands = new Map<string, any>();
  let pill: any;
  let settings: any;
  const dispose = signal();
  module.exports({
    GetService: (name: keyof typeof services) => services[name],
    Disposing: dispose,
    CreateSignal: signal,
    AddCommand: (command: any) => commands.set(command.id, command),
    AddComposerPill: (value: object) => { pill = value; },
    AddSettingsPage: (value: object) => { settings = value; },
  });
  await settle();
  const show = (sessionId = route.id) => pill.show({ sessionId, directory: route.directory });
  return { show, commands, settings, calls, errors, events, services, route, dispose };
}

test("desktop uses scoped UltraCode RPC for the pill, settings and command palette", async () => {
  const { show, commands, settings, calls, events } = await setup();
  expect(show().label).toContain("3/60");
  expect(show().rows.map((row: any) => row.detail)).toContain("Pause");
  expect(show("other").rows.some((row: any) => row.label.includes("next"))).toBe(true);
  expect(show("empty").rows).toHaveLength(2);
  await show().rows.find((row: any) => row.detail === "Pause").run();
  await settle();
  expect(calls).toContainEqual({
    id: "ultracode", method: "pauseGoal", input: { sessionID: "ses" }, options: { directory: "/work" },
  });
  events.Fire({ serverId: "local", directory: "/work", data: {
    ...initial, goals: { ses: { ...initial.goals.ses, status: "paused" } },
  } });
  expect(show().rows.map((row: any) => row.detail)).toContain("Resume");
  expect(commands.get("pause-goal").enabled()).toBe(false);
  expect(commands.get("resume-goal").enabled()).toBe(true);
  await commands.get("resume-goal").run();
  await settle();
  expect(calls.some((c) => c.method === "resumeGoal" && c.input.sessionID === "ses")).toBe(true);
  const rows = settings.render();
  expect(rows[0].control.checked).toBe(false);
  expect(rows[1].control.checked).toBe(true);
  await rows[1].control.onChange({ checked: false });
  await rows[2].control.find((button: any) => button.text === "Rollback").onPress();
  await settle();
  expect(calls.some((c) => c.method === "setMode" && c.input.key === "direction" && c.input.value === "auto")).toBe(true);
  expect(calls.some((c) => c.method === "promptsRollback")).toBe(true);
  expect(calls.every((c) => c.id === "ultracode")).toBe(true);
});

test("desktop ignores stale responses, other servers and outdated actions", async () => {
  const { show, events, services, calls, route, dispose, settings } = await setup();
  const oldButtons = settings.render()[2].control;
  const pause = show().rows.find((row: any) => row.detail === "Pause").run;
  events.Fire({ serverId: "elsewhere", data: { ...initial, goals: {} } });
  expect(show().label).toContain("3/60");
  let finish!: (value: any) => void;
  const old = new Promise((resolve) => { finish = resolve; });
  const request = services.Server.RpcAsync;
  services.Server.RpcAsync = async (...args) => args[1] === "getState" ? old : request(...args);
  services.Server.Connected.Fire(true);
  await settle();
  services.Servers.Current = () => "new";
  route.directory = "/new";
  services.Server.RpcAsync = async () => ({ ok: true, json: { output: { ...initial, goals: {} } } });
  services.Sessions.RoutedChanged.Fire(route);
  await settle();
  finish({ ok: true, json: { output: initial } });
  await settle();
  expect(show().label).not.toContain("3/60");
  services.Server.RpcAsync = request;
  await pause();
  for (const button of oldButtons) await button.onPress();
  await settle();
  expect(calls.some((c) => ["promptsUpdate", "promptsRollback"].includes(c.method))).toBe(false);
  expect(calls.some((c) => c.method === "pauseGoal")).toBe(false);
  dispose.Fire();
  events.Fire({ serverId: "new", directory: "/new", data: initial });
  expect(show().label).not.toContain("3/60");
});

test("a late SSE event from another directory cannot suppress the current RPC snapshot", async () => {
  const { show, events, services, route } = await setup();
  let finish!: (value: any) => void;
  const response = new Promise((resolve) => { finish = resolve; });
  const request = services.Server.RpcAsync;
  services.Server.RpcAsync = async (...args) => args[1] === "getState" ? response : request(...args);
  route.directory = "/other";
  services.Sessions.RoutedChanged.Fire(route);
  events.Fire({ serverId: "local", data: { ...initial, goals: {}, eventLocation: { directory: "/work" } } });
  finish({ ok: true, json: { output: initial } });
  await settle();
  expect(show().label).toContain("3/60");
  events.Fire({ serverId: "local", data: { ...initial, goals: {}, eventLocation: { directory: "/other" } } });
  expect(show().label).not.toContain("3/60");
});

test("another directory changing a shared mode refreshes only the current directory's snapshot", async () => {
  const { calls, services, events, show, settings } = await setup();
  const rpc = services.Server.RpcAsync;
  services.Server.RpcAsync = async (...args) => {
    const reply = await rpc(...args);
    return { ...reply, json: { output: { ...initial, permissions: "auto" } } };
  };
  const count = calls.length;
  const foreign = { ...initial, goals: {}, eventLocation: { directory: "/other" } };
  events.Fire({ serverId: "local", data: foreign });
  await settle();
  expect(calls.length).toBe(count);
  events.Fire({ serverId: "local", data: { ...foreign, permissions: "auto" } });
  await settle();
  expect(calls.length).toBe(count + 1);
  expect(calls.at(-1)).toMatchObject({ method: "getState", options: { directory: "/work" } });
  expect(settings.render()[0].control.checked).toBe(true);
  expect(show().label).toContain("3/60");
  events.Fire({ serverId: "local", directory: "/other", data: { ...foreign, permissions: "manual" } });
  await settle();
  expect(settings.render()[0].control.checked).toBe(true);
});

test("foreign mode changes during initial load and during a refresh cannot leave a stale switch", async () => {
  for (const initialLoad of [false, true]) {
    const { services, settings, route, events } = await setup();
    const first = Promise.withResolvers<any>();
    let reads = 0;
    const fire = (permissions: string) => events.Fire({
      serverId: "local", directory: "/elsewhere", data: { ...initial, permissions },
    });
    const before = initialLoad ? "manual" : "auto";
    const after = initialLoad ? "auto" : "manual";
    const reply = (permissions: string) => ({ ok: true, json: { output: { ...initial, permissions } } });
    const rpc = services.Server.RpcAsync;
    services.Server.RpcAsync = async (...args) => {
      if (args[1] !== "getState") return rpc(...args);
      return ++reads === 1 ? first.promise : reply(after);
    };
    if (initialLoad) {
      route.directory = "/new";
      services.Sessions.RoutedChanged.Fire(route);
    } else fire(before);
    await settle();
    for (let i = 0; i < 8; i++) fire(after);
    first.resolve(reply(before));
    await settle();
    expect(settings.render()[0].control.checked).toBe(after === "auto");
    expect(reads).toBe(2);
  }
});

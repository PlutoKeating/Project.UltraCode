import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { apply, doctor, uninstall } from "../src/install";
import { sha256 } from "../src/fs";
import { resolvePaths, type Paths } from "../src/paths";

let root = "";
let paths: Paths;
let previousSkip: string | undefined;
let previousSkipPrompts: string | undefined;

async function writeFakeOpenCode(binDir: string, mode: "version" | "duplicate-doctor" = "version"): Promise<string> {
  await mkdir(binDir, { recursive: true });
  if (process.platform === "win32") {
    const file = join(binDir, "opencode.cmd");
    if (mode === "version") {
      await writeFile(file, "@echo off\r\necho opencode v2.3.2\r\n");
    } else {
      await writeFile(
        file,
        `@echo off\r\nif "%*"=="--version" (\r\n  echo opencode v2.3.2\r\n) else if "%*"=="debug agents" (\r\n  echo []\r\n) else if "%*"=="api get /api/plugin" (\r\n  echo {"data":[{"id":"superpowers","state":{"status":"active"}},{"id":"superpowers","state":{"status":"failed","error":"Duplicate plugin ID: superpowers"}}]}\r\n) else if "%*"=="api get /api/mcp" (\r\n  echo {"data":[]}\r\n)\r\n`,
      );
    }
    return file;
  }
  const file = join(binDir, "opencode");
  if (mode === "version") {
    await writeFile(file, "#!/bin/sh\nprintf 'opencode v2.3.2\\n'\n", { mode: 0o755 });
  } else {
    await writeFile(
      file,
      `#!/bin/sh
case "$*" in
  --version) echo 'opencode v2.3.2';;
  'debug agents') echo '[]';;
  'api get /api/plugin') echo '{"data":[{"id":"superpowers","state":{"status":"active"}},{"id":"superpowers","state":{"status":"failed","error":"Duplicate plugin ID: superpowers"}}]}';;
  'api get /api/mcp') echo '{"data":[]}';;
esac
`,
      { mode: 0o755 },
    );
  }
  return file;
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "ultracode-installer-test-"));
  const fake = await writeFakeOpenCode(join(root, "bin"));
  paths = resolvePaths({
    HOME: root,
    USERPROFILE: root,
    LOCALAPPDATA: join(root, "AppData", "Local"),
    ULTRACODE_OPENCODE_BIN: fake,
    ULTRACODE_SKIP_RUNTIME: "1",
  });
  previousSkip = process.env.ULTRACODE_SKIP_RUNTIME;
  process.env.ULTRACODE_SKIP_RUNTIME = "1";
  previousSkipPrompts = process.env.ULTRACODE_SKIP_PROMPTS;
  process.env.ULTRACODE_SKIP_PROMPTS = "1";
});

afterEach(async () => {
  if (previousSkip === undefined) delete process.env.ULTRACODE_SKIP_RUNTIME;
  else process.env.ULTRACODE_SKIP_RUNTIME = previousSkip;
  if (previousSkipPrompts === undefined) delete process.env.ULTRACODE_SKIP_PROMPTS;
  else process.env.ULTRACODE_SKIP_PROMPTS = previousSkipPrompts;
  await rm(root, { recursive: true, force: true });
});

describe("isolated apply", () => {
  test("does not set a provider/model and is idempotent", async () => {
    await mkdir(paths.config, { recursive: true });
    await writeFile(
      paths.opencodeConfigFile,
      `{
  // keep me
  "provider": {"mine": {"options": {"baseURL": "https://example.com"}}},
  "model": "mine/current",
  "default_agent": "mine"
}`,
    );
    const first = await apply(paths, { runtime: false });
    expect(first.conflicts).toContain("config:default_agent");
    const once = await readFile(paths.opencodeConfigFile, "utf8");
    expect(once).toContain('"model": "mine/current"');
    expect(once).toContain("// keep me");
    expect(once).not.toContain("google-vertex");
    expect(once).not.toContain("gemini-");
    expect(once).toContain("ultracode_playwright");
    await apply(paths, { runtime: false });
    expect(await readFile(paths.opencodeConfigFile, "utf8")).toBe(once);
    expect(await readFile(join(paths.config, "agents/UltraBuild.md"), "utf8")).not.toContain("model:");
  });

  test("preserves locally modified managed files and uninstalls only owned state", async () => {
    await apply(paths, { runtime: false });
    const agent = join(paths.config, "agents/ultracode/reviewer.md");
    await writeFile(agent, "# user customization\n");
    const preserved = await uninstall(paths);
    expect(preserved).toContain("agents/ultracode/reviewer.md");
    expect(await readFile(agent, "utf8")).toBe("# user customization\n");
    const config = await readFile(paths.opencodeConfigFile, "utf8");
    expect(config).not.toContain("ultracode_playwright");
  });
});

test("installs the prompt pack kernel as global instructions and ships its skills", async () => {
  await apply(paths, { runtime: false });
  const rules = join(paths.config, "ultracode", "kernel", "AGENTS.md");
  const skill = join(paths.config, "skills", "project-constitution", "SKILL.md");
  const rulesContent = await readFile(rules, "utf8");
  const skillContent = await readFile(skill, "utf8");
  expect(rulesContent).toContain("开工三问");
  expect(rulesContent).toContain("第一性原理");
  expect(skillContent).toContain("name: project-constitution");
  expect(skillContent).toContain("prompts-src/prompts");
  expect(await readFile(join(paths.config, "skills", "design-research", "SKILL.md"), "utf8")).toContain("充分发散");
  expect(await readFile(join(paths.config, "skills", "retrospective", "SKILL.md"), "utf8")).toContain("共同根因");
  const config = JSON.parse(await readFile(paths.opencodeConfigFile, "utf8"));
  expect(config.instructions).toContain(rules);
  await uninstall(paths);
  await expect(readFile(rules)).rejects.toThrow();
  await expect(readFile(skill)).rejects.toThrow();
  expect(JSON.parse(await readFile(paths.opencodeConfigFile, "utf8")).instructions).toBeUndefined();
});

test("appends global instructions without duplicating them and retires only the owned entry", async () => {
  const initial = { instructions: ["./PROJECT_RULES.md"] };
  await mkdir(paths.config, { recursive: true });
  await writeFile(paths.opencodeConfigFile, JSON.stringify(initial, null, 2));
  const rules = join(paths.config, "ultracode", "kernel", "AGENTS.md");

  await apply(paths, { runtime: false });
  const afterApply = JSON.parse(await readFile(paths.opencodeConfigFile, "utf8"));
  expect(afterApply.instructions).toEqual(["./PROJECT_RULES.md", rules]);
  await apply(paths, { runtime: false });
  expect(JSON.parse(await readFile(paths.opencodeConfigFile, "utf8")).instructions).toEqual(afterApply.instructions);

  await uninstall(paths);
  expect(JSON.parse(await readFile(paths.opencodeConfigFile, "utf8"))).toEqual(initial);
});

test("preserves pre-existing byte-identical pack assets across repeated sync and uninstall", async () => {
  const { assetsFor } = await import("../src/assets");
  const packAssets = (await assetsFor(paths)).filter(
    (asset) => asset.target.startsWith("agents/") || asset.target.startsWith("skills/"),
  );
  expect(packAssets.length).toBeGreaterThan(10);
  for (const asset of packAssets) {
    const target = join(paths.config, asset.target);
    await mkdir(join(target, ".."), { recursive: true });
    await writeFile(target, asset.content);
  }

  await apply(paths, { runtime: false });
  await apply(paths, { runtime: false });
  const preserved = await uninstall(paths);
  expect(preserved.sort()).toEqual(packAssets.map((asset) => asset.target).sort());
  for (const asset of packAssets) {
    expect(await readFile(join(paths.config, asset.target), "utf8")).toBe(asset.content);
  }
});

test("removes untouched legacy assets recorded in the manifest and preserves modified ones", async () => {
  await apply(paths, { runtime: false });
  const manifestPath = join(paths.home, "manifest.json");
  const manifest = JSON.parse(await readFile(manifestPath, "utf8"));
  const legacy = join(paths.config, ".agents", "AGENTS.md");
  const modified = join(paths.config, ".agents", "playbooks", "mine.md");
  await mkdir(join(paths.config, ".agents", "playbooks"), { recursive: true });
  await writeFile(legacy, "old rules\n");
  await writeFile(modified, "old playbook\n");
  manifest.files[".agents/AGENTS.md"] = sha256("old rules\n");
  manifest.files[".agents/playbooks/mine.md"] = sha256("old playbook\n");
  await writeFile(modified, "user edit\n");
  await writeFile(manifestPath, JSON.stringify(manifest));
  const report = await apply(paths, { runtime: false });
  await expect(readFile(legacy)).rejects.toThrow();
  expect(await readFile(modified, "utf8")).toBe("user edit\n");
  expect(report.conflicts).toContain(".agents/playbooks/mine.md (legacy, locally modified)");
});

test("installs conversation package, rpc, settings, server, and tui entry points", async () => {
  await apply(paths, { runtime: false });
  const plugin = join(paths.config, "ultracode/conversation");
  const pkg = JSON.parse(await readFile(join(plugin, "package.json"), "utf8"));
  expect(pkg.name).toBe("ultracode-conversation");
  expect(pkg.exports["."]).toBe("./server.js");
  expect(pkg.exports["./gui-experimental"]).toBe("./gui-experimental.cjs");
  expect(pkg.exports["./tui"]).toMatch(/^\.\/tui\.(tsx|js)$/);
  expect(await readFile(join(plugin, "rpc.js"), "utf8")).toContain("UltraCodeRpc");
  expect(await readFile(join(plugin, "goal-gate.js"), "utf8")).toContain("evaluateWorkspaceGate");
  const pluginGuiDir = fileURLToPath(new URL("../../plugin-gui", import.meta.url));
  const rpcCheck = execFileSync(
    process.execPath,
    [
      "-e",
      `import { Rpc } from "@opencode/plugin/rpc"; const src = await Bun.file("../config/opencode/conversation/rpc.js").text(); const body = src.replace(/^import[^\\n]+\\n/, "").replace("export const UltraCodeRpc =", "return"); const def = new Function("Rpc", body)(Rpc); console.log(JSON.stringify({ input: def.methods.getState.input, required: def.methods.getState.output.required }));`,
    ],
    { cwd: pluginGuiDir, encoding: "utf8" },
  );
  const parsedRpc = JSON.parse(rpcCheck.trim());
  expect(parsedRpc.input).toEqual({ type: "object", properties: {}, additionalProperties: false });
  expect(parsedRpc.required).toContain("version");
  expect(await readFile(join(plugin, "server.js"), "utf8")).toContain("experimental.idle");
  expect(await readFile(join(plugin, "server.js"), "utf8")).toContain("rpc.register");
  expect(await readFile(join(plugin, "server.js"), "utf8")).toContain("command.transform");
  const tuiFile = pkg.exports["./tui"].slice(2);
  expect(await readFile(join(plugin, tuiFile), "utf8")).toContain('mode: "global"');
  expect((await readFile(join(plugin, "gui-experimental.cjs"), "utf8")).length).toBeGreaterThan(100);
  await expect(readFile(join(paths.config, "commands/ultracode/work.md"))).rejects.toThrow();
  await uninstall(paths);
  await expect(readFile(join(plugin, "gui-experimental.cjs"))).rejects.toThrow();
});

test("sync switches GUI formats across 2.6, scopes RPC permissions and protects edits on downgrade", async () => {
  const plugin = join(paths.config, "ultracode/conversation");
  const gui = join(plugin, "gui");
  const entry = async () => JSON.parse(await readFile(join(plugin, "package.json"), "utf8")).exports["./gui-experimental"];
  const version = async (v: string) => {
    const text = await readFile(paths.opencodeBinary, "utf8");
    await writeFile(paths.opencodeBinary, text.replace(/v2\.\d+\.\d+/, "v" + v));
  };
  await version("2.5.1");
  await apply(paths, { runtime: false });
  expect(await entry()).toBe("./gui-experimental.cjs");
  await version("2.6.7");
  expect((await doctor(paths)).some((issue) => issue.includes("gui/plugin.toml"))).toBe(true);
  await apply(paths, { runtime: false });
  expect(await entry()).toBe("./gui/plugin.toml");
  await expect(readFile(join(plugin, "gui-experimental.cjs"))).rejects.toThrow();
  const manifest = async () => Bun.TOML.parse(await readFile(join(gui, "plugin.toml"), "utf8"));
  expect(await manifest()).toMatchObject({ id: "ultracode", capabilities: ["server-rpc"], entry: "init.js" });
  expect(await doctor(paths)).toEqual([]);
  for (const lang of ["en", "zh", "ar", "fr", "ru", "es"]) {
    const messages = JSON.parse(await readFile(join(gui, "locales", lang + ".json"), "utf8"));
    expect(messages["command.goal.pause"].length).toBeGreaterThan(0);
  }
  expect((await apply(paths, { runtime: false })).conflicts).toEqual([]);
  await version("2.6.1");
  expect((await doctor(paths)).some((issue) => issue.includes("gui/plugin.toml"))).toBe(true);
  await apply(paths, { runtime: false });
  expect(await manifest()).toMatchObject({ contract: "1.21", capabilities: ["server-write"] });
  expect(await doctor(paths)).toEqual([]);
  await version("2.6.4");
  expect((await doctor(paths)).some((issue) => issue.includes("gui/plugin.toml"))).toBe(true);
  await apply(paths, { runtime: false });
  expect((await manifest()).capabilities).toEqual(["server-rpc"]);
  await writeFile(join(gui, "init.js"), "// my custom GUI");
  await version("2.4.5");
  const report = await apply(paths, { runtime: false });
  expect(await entry()).toBe("./gui-experimental.cjs");
  expect(report.conflicts).toContain("ultracode/conversation/gui/init.js (legacy, locally modified)");
  await expect(readFile(join(gui, "plugin.toml"))).rejects.toThrow();
  expect(await doctor(paths)).toEqual([]);
  await uninstall(paths);
  expect(await readFile(join(gui, "init.js"), "utf8")).toBe("// my custom GUI");
  await expect(readFile(join(plugin, "gui-experimental.cjs"))).rejects.toThrow();
});

test("sync never exports an unrelated pre-existing desktop script", async () => {
  const plugin = join(paths.config, "ultracode/conversation");
  await apply(paths, { runtime: false });
  await mkdir(join(plugin, "gui"), { recursive: true });
  await writeFile(join(plugin, "gui/init.js"), "// unrelated");
  await writeFile(paths.opencodeBinary, (await readFile(paths.opencodeBinary, "utf8")).replace("2.3.2", "2.6.7"));
  const report = await apply(paths, { runtime: false });
  expect(report.conflicts).toContain("ultracode/conversation/gui/init.js (pre-existing)");
  expect(JSON.parse(await readFile(join(plugin, "package.json"), "utf8")).exports["./gui-experimental"]).toBe("./gui-experimental.cjs");
  expect(await readFile(join(plugin, "gui/init.js"), "utf8")).toBe("// unrelated");
});

test("a locally modified export cannot be left pointing at a deleted GUI during sync", async () => {
  const plugin = join(paths.config, "ultracode/conversation");
  await apply(paths, { runtime: false });
  const file = join(plugin, "package.json");
  const custom = JSON.parse(await readFile(file, "utf8"));
  custom.description = "Local changes";
  await writeFile(file, JSON.stringify(custom));
  await writeFile(paths.opencodeBinary, (await readFile(paths.opencodeBinary, "utf8")).replace("2.3.2", "2.6.7"));
  const report = await apply(paths, { runtime: false });
  expect(report.conflicts).toContain("ultracode/conversation/package.json (locally modified)");
  expect(JSON.parse(await readFile(file, "utf8"))).toEqual(custom);
  expect(await readFile(join(plugin, custom.exports["./gui-experimental"]), "utf8")).toContain("UltraCode");
  expect((await doctor(paths)).some((issue) => issue.includes("gui-experimental"))).toBe(true);
});

test("conversation settings resolves ULTRACODE_HOME dynamically and persists getAll/set/toggle", async () => {
  const settingsUrl = new URL("../../config/opencode/conversation/settings.js", import.meta.url).href;
  const settings = await import(settingsUrl);
  const prevHome = process.env.ULTRACODE_HOME;
  const isolatedHome = join(root, "isolated-ultracode-home");
  process.env.ULTRACODE_HOME = isolatedHome;
  try {
    expect(await settings.getAll()).toEqual({ permissions: "auto", direction: "manual" });
    expect(await settings.set("permissions", "manual")).toBe("manual");
    expect(await settings.getAll()).toEqual({ permissions: "manual", direction: "manual" });
    expect(await settings.toggle("direction")).toBe("auto");
    expect(await settings.getAll()).toEqual({ permissions: "manual", direction: "auto" });
  } finally {
    if (prevHome === undefined) delete process.env.ULTRACODE_HOME;
    else process.env.ULTRACODE_HOME = prevHome;
  }
});

test("sync preserves equivalent user plugins, permission overrides and custom MCP commands through uninstall", async () => {
  await mkdir(paths.config, { recursive: true });
  const initial = {
    plugins: [{ package: "superpowers@git+https://github.com/obra/superpowers.git#v7.0.2", options: {} }],
    permissions: [{ effect: "deny", resource: "git push *", action: "shell" }],
    compaction: { auto: true },
    mcp: { servers: { ultracode_playwright: { type: "local", command: ["my-own-server"] } } },
  };
  const file = join(paths.config, "opencode.json");
  await writeFile(file, JSON.stringify(initial));
  await apply(paths);
  const installed = JSON.parse(await readFile(file, "utf8"));
  expect(installed.plugins).toEqual([
    initial.plugins[0],
    "-opencode.goal",
    "-opencode.plan",
    join(paths.config, "ultracode", "conversation"),
  ]);
  expect(installed.agents).toEqual({
    build: { hidden: true },
    plan: { hidden: true },
  });
  expect(installed.permissions.filter((rule: any) => rule.resource === "git push *")).toEqual(initial.permissions);
  expect(installed.mcp).toEqual(initial.mcp);
  await apply(paths);
  expect(JSON.parse(await readFile(file, "utf8")).plugins).toEqual(installed.plugins);
  await uninstall(paths);
  expect(JSON.parse(await readFile(file, "utf8"))).toEqual(initial);
});

test("apply adds -opencode.goal, -opencode.plan, and hidden build/plan while preserving user plugins and agent models across uninstall", async () => {
  await mkdir(paths.config, { recursive: true });
  const userInitial = {
    plugins: ["my-custom-plugin"],
    agents: {
      UltraBuild: { model: "anthropic/claude-sonnet-4-5" },
    },
  };
  await writeFile(paths.opencodeConfigFile, JSON.stringify(userInitial, null, 2));
  await apply(paths, { runtime: false });
  const afterApply = parseJsoncSafe(await readFile(paths.opencodeConfigFile, "utf8"));
  expect(afterApply.plugins).toContain("my-custom-plugin");
  expect(afterApply.plugins).toContain("-opencode.goal");
  expect(afterApply.plugins).toContain("-opencode.plan");
  expect(afterApply.agents.build).toEqual({ hidden: true });
  expect(afterApply.agents.plan).toEqual({ hidden: true });
  expect(afterApply.agents.UltraBuild).toEqual({ model: "anthropic/claude-sonnet-4-5" });

  await apply(paths, { runtime: false });
  expect(parseJsoncSafe(await readFile(paths.opencodeConfigFile, "utf8"))).toEqual(afterApply);

  await uninstall(paths);
  const afterUninstall = parseJsoncSafe(await readFile(paths.opencodeConfigFile, "utf8"));
  expect(afterUninstall).toEqual(userInitial);
});

function parseJsoncSafe(text: string): Record<string, any> {
  return JSON.parse(text);
}

test("reuses matching browser launch settings and adapts the evaluator permissions", async () => {
  const server = {
    type: "local",
    command: ["npx", "-y", "@playwright/mcp@0.0.86", "--browser", "chromium", "--headless", "--isolated", "--output-dir", ".opencode/ultracode/qa"],
  };
  await mkdir(paths.config, { recursive: true });
  await writeFile(paths.opencodeConfigFile, JSON.stringify({ mcp: { servers: { browser: server } } }));
  await apply(paths);
  expect(JSON.parse(await readFile(paths.opencodeConfigFile, "utf8")).mcp.servers).toEqual({ browser: server });
  expect(await readFile(join(paths.config, "agents/ultracode/visual-evaluator.md"), "utf8")).toContain("action: browser_*");
});

test("preserves a byte-identical pack asset across repeated sync and uninstall", async () => {
  const { assetsFor } = await import("../src/assets");
  const agent = (await assetsFor(paths)).find((asset) => asset.target.endsWith("/reviewer.md"))!;
  await mkdir(join(paths.config, "agents/ultracode"), { recursive: true });
  const path = join(paths.config, agent.target);
  await writeFile(path, agent.content);
  await apply(paths, { runtime: false });
  await apply(paths, { runtime: false });
  await uninstall(paths);
  expect(await readFile(path, "utf8")).toBe(agent.content);
});

test("doctor reports duplicate runtime identities even when managed files exist", async () => {
  await apply(paths);
  delete process.env.ULTRACODE_SKIP_RUNTIME;
  await writeFakeOpenCode(join(root, "bin"), "duplicate-doctor");
  const issues = await doctor(paths);
  expect(issues.some((issue) => issue.includes("Duplicate plugin ID: superpowers"))).toBe(true);
  expect(issues).toContain("ultracode_playwright: missing");
});

test("doctor surfaces OpenCode service error detail when runtime registry command fails", async () => {
  await apply(paths);
  delete process.env.ULTRACODE_SKIP_RUNTIME;
  if (process.platform === "win32") {
    await writeFile(
      paths.opencodeBinary,
      `@echo off\r\nif "%*"=="--version" (\r\n  echo opencode v2.3.2\r\n  exit /b 0\r\n)\r\necho Error: Managed service port 49374 is already in use 1>&2\r\nexit /b 1\r\n`,
    );
  } else {
    await writeFile(
      paths.opencodeBinary,
      `#!/bin/sh\nif [ "$*" = "--version" ]; then echo 'opencode v2.3.2'; exit 0; fi\necho 'Error: Managed service port 49374 is already in use' >&2\nexit 1\n`,
      { mode: 0o755 },
    );
  }
  const issues = await doctor(paths);
  expect(issues.some((issue) => issue.includes("Managed service port 49374"))).toBe(true);
});

test("doctor falls back to --standalone when managed service port is already in use", async () => {
  await apply(paths);
  delete process.env.ULTRACODE_SKIP_RUNTIME;
  process.env.ULTRACODE_SKIP_BROWSER = "1";
  for (const rel of [
    "node_modules/@playwright/mcp/cli.js",
    "node_modules/@th0rgal/ralph-wiggum/bin/ralph.js",
    "superpowers/.opencode/plugins/superpowers.js",
  ]) {
    const f = join(paths.runtime, rel);
    await mkdir(join(f, ".."), { recursive: true });
    await writeFile(f, "// stub\n");
  }
  const agentList = JSON.stringify([
    { id: "UltraBuild" },
    { id: "UltraPlan" },
    { id: "explore" },
    { id: "general" },
    { id: "ultracode/architect" },
    { id: "ultracode/implementer" },
    { id: "ultracode/librarian" },
    { id: "ultracode/reviewer" },
    { id: "ultracode/visual-evaluator" },
  ]);
  const pluginList = JSON.stringify({
    data: [
      { id: "superpowers", state: { status: "active" } },
      { id: "ultracode-conversation", state: { status: "active" } },
    ],
  });
  const mcpList = JSON.stringify({
    data: [{ name: "ultracode_playwright", status: { status: "connected" } }],
  });
  if (process.platform === "win32") {
    await writeFile(
      paths.opencodeBinary,
      `@echo off\r\nif "%*"=="--version" (\r\n  echo opencode v2.3.2\r\n  exit /b 0\r\n)\r\nif "%*"=="api --standalone get /api/plugin" (\r\n  echo ${pluginList}\r\n  exit /b 0\r\n)\r\nif "%*"=="api --standalone get /api/mcp" (\r\n  echo ${mcpList}\r\n  exit /b 0\r\n)\r\nif "%*"=="debug agents --standalone" (\r\n  echo ${agentList}\r\n  exit /b 0\r\n)\r\necho Error: Managed service port 49374 on 127.0.0.1 is already in use 1>&2\r\nexit /b 1\r\n`,
    );
  } else {
    await writeFile(
      paths.opencodeBinary,
      `#!/bin/sh
case "$*" in
  --version) echo 'opencode v2.3.2'; exit 0;;
  'api --standalone get /api/plugin') printf '%s\\n' '${pluginList}'; exit 0;;
  'api --standalone get /api/mcp') printf '%s\\n' '${mcpList}'; exit 0;;
  'debug agents --standalone') printf '%s\\n' '${agentList}'; exit 0;;
esac
echo 'Error: Managed service port 49374 on 127.0.0.1 is already in use' >&2
exit 1
`,
      { mode: 0o755 },
    );
  }
  try {
    const issues = await doctor(paths);
    expect(issues).toEqual([]);
  } finally {
    delete process.env.ULTRACODE_SKIP_BROWSER;
  }
});

test("doctor detects a dropped 2.6 GUI even if the plugin is active", async () => {
  const registry = JSON.stringify({ data: [
    { id: "superpowers", state: { status: "active" } },
    { id: "ultracode-conversation", state: { status: "active" }, features: { server: true, tui: true, rpc: true } },
  ] });
  const replies = {
    "--version": "opencode v2.6.7",
    "api get /api/plugin": registry,
    "api get /api/mcp": '{"data":[]}',
    "debug agents": "[]",
  };
  const stub = process.platform === "win32"
    ? "@echo off\r\n" + Object.entries(replies).map(([command, output]) => `if "%*"=="${command}" echo ${output}\r\n`).join("")
    : "#!/bin/sh\n" + Object.entries(replies).map(([command, output]) => `if [ "$*" = "${command}" ]; then echo '${output}'; fi\n`).join("");
  await writeFile(paths.opencodeBinary, stub);
  await apply(paths, { runtime: false });
  delete process.env.ULTRACODE_SKIP_RUNTIME;
  expect((await doctor(paths)).some((issue) => issue.includes("ultracode-conversation") && issue.includes("gui"))).toBe(true);
});

test("doctor flags unexpectedly active built-in opencode.goal plugin", async () => {
  await apply(paths);
  delete process.env.ULTRACODE_SKIP_RUNTIME;
  process.env.ULTRACODE_SKIP_BROWSER = "1";
  for (const rel of [
    "node_modules/@playwright/mcp/cli.js",
    "node_modules/@th0rgal/ralph-wiggum/bin/ralph.js",
    "superpowers/.opencode/plugins/superpowers.js",
  ]) {
    const f = join(paths.runtime, rel);
    await mkdir(join(f, ".."), { recursive: true });
    await writeFile(f, "// stub\n");
  }
  const agentList = JSON.stringify([
    { id: "UltraBuild" },
    { id: "UltraPlan" },
    { id: "explore" },
    { id: "general" },
    { id: "ultracode/architect" },
    { id: "ultracode/implementer" },
    { id: "ultracode/librarian" },
    { id: "ultracode/reviewer" },
    { id: "ultracode/visual-evaluator" },
  ]);
  const pluginList = JSON.stringify({
    data: [
      { id: "superpowers", state: { status: "active" } },
      { id: "ultracode-conversation", state: { status: "active" } },
      { id: "opencode.goal", state: { status: "active" } },
    ],
  });
  const mcpList = JSON.stringify({
    data: [{ name: "ultracode_playwright", status: { status: "connected" } }],
  });
  if (process.platform === "win32") {
    await writeFile(
      paths.opencodeBinary,
      `@echo off\r\nif "%*"=="--version" (\r\n  echo opencode v2.4.1\r\n  exit /b 0\r\n)\r\nif "%*"=="api get /api/plugin" (\r\n  echo ${pluginList}\r\n  exit /b 0\r\n)\r\nif "%*"=="api get /api/mcp" (\r\n  echo ${mcpList}\r\n  exit /b 0\r\n)\r\nif "%*"=="debug agents" (\r\n  echo ${agentList}\r\n  exit /b 0\r\n)\r\nexit /b 1\r\n`,
    );
  } else {
    await writeFile(
      paths.opencodeBinary,
      `#!/bin/sh
case "$*" in
  --version) echo 'opencode v2.4.1'; exit 0;;
  'api get /api/plugin') printf '%s\\n' '${pluginList}'; exit 0;;
  'api get /api/mcp') printf '%s\\n' '${mcpList}'; exit 0;;
  'debug agents') printf '%s\\n' '${agentList}'; exit 0;;
esac
exit 1
`,
      { mode: 0o755 },
    );
  }
  try {
    const issues = await doctor(paths);
    expect(issues.some((issue) => issue.includes("opencode.goal"))).toBe(true);
  } finally {
    delete process.env.ULTRACODE_SKIP_BROWSER;
  }
});

test("planner.md allows writing .opencode/plans/**, .opencode/ultracode/**, and .ralph/** while denying product code edits, and orchestrator.md preserves web-search and question-card paragraphs verbatim", async () => {
  await apply(paths, { runtime: false });
  const plannerContent = (await readFile(join(paths.config, "agents/UltraPlan.md"), "utf8")).replace(/\r\n/g, "\n");
  expect(plannerContent).toContain('resource: "*"\n    effect: deny');
  expect(plannerContent).toContain('resource: ".opencode/plans/**"\n    effect: allow');
  expect(plannerContent).toContain('resource: ".opencode/ultracode/**"\n    effect: allow');
  expect(plannerContent).toContain('resource: ".ralph/**"\n    effect: allow');

  const orchestratorContent = await readFile(join(paths.config, "agents/UltraBuild.md"), "utf8");
  expect(orchestratorContent).toContain("## Reasoning posture");
  expect(orchestratorContent).toContain("first principles");
  expect(orchestratorContent).toContain("Batch every consequential question into one choice card");
  expect(orchestratorContent).toContain("ultracode_task_graph");
});

test("a conflicting voice dependency preserves the previous TUI until a clean sync", async () => {
  const entry = "ultracode/conversation/tui.tsx";
  const voice = "ultracode/conversation/voice-local.js";
  await apply(paths, { runtime: false });
  const manifest = JSON.parse(await readFile(paths.manifest, "utf8"));
  const original = "// TUI before dictation";
  await writeFile(join(paths.config, entry), original);
  manifest.files[entry] = sha256(original);
  delete manifest.files[voice];
  await writeFile(paths.manifest, JSON.stringify(manifest));
  await writeFile(join(paths.config, voice), "// local");
  const report = await apply(paths, { runtime: false });
  expect(report.conflicts).toContain(voice + " (pre-existing)");
  expect(await readFile(join(paths.config, entry), "utf8")).toBe(original);
  await rm(join(paths.config, voice));
  expect((await apply(paths, { runtime: false })).conflicts).toEqual([]);
  expect(await readFile(join(paths.config, entry), "utf8")).toContain("setupVoice(");
});

test("a preserved voice file blocks a broken reinstall before any unmanaged entries are written", async () => {
  const plugin = join(paths.config, "ultracode/conversation");
  const dependency = join(plugin, "voice-local.js");
  await apply(paths, { runtime: false });
  await writeFile(dependency, "// my local changes");
  await uninstall(paths);
  await expect(apply(paths, { runtime: false })).rejects.toThrow("voice-local.js");
  for (const file of ["package.json", "tui.tsx", "voice.js", "rpc.js"]) {
    await expect(readFile(join(plugin, file))).rejects.toThrow();
  }
  expect(await readFile(dependency, "utf8")).toBe("// my local changes");
  await rm(dependency);
  await apply(paths, { runtime: false });
  expect(await doctor(paths)).toEqual([]);
  await uninstall(paths);
  await expect(readFile(join(plugin, "tui.tsx"))).rejects.toThrow();
});

test("a customized pre-setup decoder cannot be mixed with a new voice entrypoint on upgrade", async () => {
  await apply(paths, { runtime: false });
  const prefix = "ultracode/conversation/";
  const manifest = JSON.parse(await readFile(paths.manifest, "utf8"));
  const previous = {
    "voice.js": 'export { prepareLocal } from "./voice-local.js"',
    "voice-local.js": 'export const prepareLocal = "old"',
    "tui.tsx": 'export { prepareLocal } from "./voice.js"',
  };
  for (const [name, content] of Object.entries(previous)) {
    await writeFile(join(paths.config, prefix + name), content);
    manifest.files[prefix + name] = sha256(content);
  }
  for (const name of ["voice-download.js", "voice-setup.js"]) {
    await rm(join(paths.config, prefix + name));
    delete manifest.files[prefix + name];
  }
  await writeFile(paths.manifest, JSON.stringify(manifest));
  const decoder = join(paths.config, prefix + "voice-local.js");
  await writeFile(decoder, previous["voice-local.js"] + "\n// personal change");
  const report = await apply(paths, { runtime: false });
  expect(report.conflicts).toContain(prefix + "voice-local.js (locally modified)");
  const entry = join(paths.config, prefix + "voice.js");
  expect((await import(pathToFileURL(entry).href)).prepareLocal).toBe("old");
  await expect(readFile(join(paths.config, prefix + "voice-setup.js"))).rejects.toThrow();
  await rm(decoder);
  expect((await apply(paths, { runtime: false })).conflicts).toEqual([]);
  expect(await readFile(entry, "utf8")).toContain("setupLocal");
});

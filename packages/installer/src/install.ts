import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { join } from "node:path";
import { assetTargets, assetsFor } from "./assets";
import { additions, mergeJsonc, parseJsonc, retire, type Addition } from "./config";
import { atomicWrite, backup, exists, makeExecutable, readText, sha256 } from "./fs";
import { readManifest, writeManifest, type InstallManifest } from "./manifest";
import { assertSupportedOpenCode, findOpenCode, guiContract, opencodeVersion, run, validGuiManifest } from "./opencode";
import type { Paths } from "./paths";
import { components } from "./components";
import { hasRoleModelOverrides } from "./model-onboarding";
import { browserReady, runtimeEntries, installRuntime } from "./runtime";
import { ensureGit, ensurePrompts, MIN_GIT, promptsInfo } from "./prompts";

export const VERSION = process.env.ULTRACODE_RELEASE_VERSION || "1.4.1";

export interface ApplyReport {
  added: string[];
  conflicts: string[];
  files: number;
  freshInstall?: boolean;
  hasRoleModelPreferences?: boolean;
}

async function configFile(paths: Paths): Promise<string> {
  if (await exists(paths.opencodeConfigFile)) return paths.opencodeConfigFile;
  const json = join(paths.config, "opencode.json");
  return (await exists(json)) ? json : paths.opencodeConfigFile;
}

function ownership(manifest: InstallManifest | null, file: string): Addition[] {
  if (!manifest || manifest.schema !== 2) return [];
  return manifest.configFile === file ? manifest.owned ?? [] : [];
}

const conversationPackage = "ultracode/conversation/package.json";
const conversationTui = "ultracode/conversation/tui.tsx";
const voiceAsset = (path: string) => path.startsWith("ultracode/conversation/voice");
const guiAsset = (path: string) => path.startsWith("ultracode/conversation/gui/") || path === "ultracode/conversation/gui-experimental.cjs";

export async function apply(paths: Paths, options: { runtime?: boolean } = {}): Promise<ApplyReport> {
  const opencode = (await findOpenCode(paths)) ?? paths.opencodeBinary;
  const version = await opencodeVersion(opencode);
  assertSupportedOpenCode(version);
  await mkdir(paths.config, { recursive: true });
  await mkdir(join(paths.home, "backups"), { recursive: true });
  const previous = await readManifest(paths);
  const hashes: Record<string, string> = {};
  const conflicts: string[] = [];

  if (options.runtime !== false && process.env.ULTRACODE_SKIP_PROMPTS !== "1") {
    const sync = await ensurePrompts(paths);
    if (!sync.ok && !sync.message.includes("skipped")) conflicts.push(`prompts: ${sync.message}`);
  }

  const file = await configFile(paths);
  const source = (await exists(file)) ? await readText(file) : "{}";
  const owned = ownership(previous, file);
  const { managed, browser } = await components(paths, parseJsonc(source));
  const packAssets = await assetsFor(paths, browser, version);
  // A previous uninstall may have preserved a customized dependency. With no
  // old TUI to keep, fail before writing a package that would import it.
  if (!(await exists(join(paths.config, conversationTui)))) {
    for (const asset of packAssets.filter((item) => voiceAsset(item.target))) {
      const target = join(paths.config, asset.target);
      if (!(await exists(target))) continue;
      const local = await readText(target);
      if (local !== asset.content && sha256(local) !== previous?.files[asset.target]) {
        throw new Error(`Preserved ${asset.target}. Move the file aside and run ultracode sync to enable the TUI.`);
      }
    }
  }
  const cleaned = retire(source, owned, managed);
  const merged = mergeJsonc(cleaned.text, managed);
  const records = [...cleaned.retained, ...additions(parseJsonc(cleaned.text), parseJsonc(merged.text))];
  if (options.runtime !== false && process.env.ULTRACODE_SKIP_RUNTIME !== "1") await installRuntime(paths);

  let guiConflict = false;
  let voiceConflict = false;
  for (const asset of packAssets) {
    const target = join(paths.config, asset.target);
    const nextHash = sha256(asset.content);
    const current = (await exists(target)) ? await readText(target) : null;
    const currentHash = current === null ? null : sha256(current);
    const previousHash = previous?.files[asset.target];
    const userModified = current !== null && currentHash !== previousHash && currentHash !== nextHash;
    if (userModified) {
      conflicts.push(`${asset.target} (${previousHash === undefined ? "pre-existing" : "locally modified"})`);
      if (guiAsset(asset.target) || asset.target === conversationPackage) guiConflict = true;
      if (voiceAsset(asset.target)) voiceConflict = true;
      continue;
    }
    // Do not redirect the host to an unknown local script or remove the GUI still in use.
    const blocked = (asset.target === conversationPackage && guiConflict)
      || (asset.target === conversationTui && voiceConflict);
    if (blocked && currentHash !== nextHash) {
      if (previousHash && currentHash === previousHash) hashes[asset.target] = previousHash;
      continue;
    }
    if (current !== null && previousHash === undefined) continue;
    if (currentHash !== nextHash) {
      await backup(target, join(paths.home, "backups"));
      await atomicWrite(target, asset.content, asset.executable ? 0o755 : 0o644);
    }
    if (asset.executable) await makeExecutable(target);
    hashes[asset.target] = nextHash;
  }

  const currentTargets = new Set(packAssets.map((asset) => asset.target));
  for (const [targetName, hash] of Object.entries(previous?.files ?? {})) {
    if (currentTargets.has(targetName)) continue;
    const target = join(paths.config, targetName);
    if (!(await exists(target))) continue;
    if (sha256(await readText(target)) !== hash) conflicts.push(`${targetName} (legacy, locally modified)`);
    else if (guiConflict && guiAsset(targetName)) hashes[targetName] = hash;
    else await rm(target);
  }

  conflicts.push(...merged.conflicts.map((item) => `config:${item}`));
  if (merged.text !== source) {
    await backup(file, join(paths.home, "backups"));
    await atomicWrite(file, merged.text.endsWith("\n") ? merged.text : `${merged.text}\n`);
  }

  await writeManifest(paths, VERSION, hashes, file, records);
  return {
    added: merged.added,
    conflicts,
    files: Object.keys(hashes).length,
    freshInstall: !previous,
    hasRoleModelPreferences: hasRoleModelOverrides(merged.text),
  };
}

export async function uninstall(paths: Paths): Promise<string[]> {
  const preserved: string[] = [];
  const manifest = await readManifest(paths);
  if (manifest) {
    for (const targetName of new Set([...assetTargets(), ...Object.keys(manifest.files)])) {
      const target = join(paths.config, targetName);
      if (!(await exists(target))) continue;
      const currentHash = sha256(await readText(target));
      if (currentHash !== manifest.files[targetName]) {
        preserved.push(targetName);
        continue;
      }
      await rm(target);
    }
  }
  const file = await configFile(paths);
  if (await exists(file)) {
    const source = await readText(file);
    await backup(file, join(paths.home, "backups"));
    const cleaned = retire(source, ownership(manifest, file), {}).text;
    await atomicWrite(file, cleaned.endsWith("\n") ? cleaned : `${cleaned}\n`);
  }
  await rm(paths.manifest, { force: true });
  return preserved;
}

export async function doctor(paths: Paths): Promise<string[]> {
  const issues: string[] = [];
  const opencode = (await findOpenCode(paths)) ?? paths.opencodeBinary;
  let version: string | undefined;
  try {
    version = await opencodeVersion(opencode);
    assertSupportedOpenCode(version);
  } catch (error) {
    issues.push((error as Error).message);
  }
  const manifest = await readManifest(paths);
  if (!manifest) issues.push("UltraCode has not been applied");
  const targets = assetTargets(version);
  for (const target of targets) {
    if (!(await exists(join(paths.config, target)))) issues.push(`Missing ${target}`);
  }
  const contract = version && guiContract(version);
  const guiFile = "ultracode/conversation/gui/plugin.toml";
  if (contract && contract !== "legacy" && await exists(join(paths.config, guiFile))) {
    if (!validGuiManifest(await readText(join(paths.config, guiFile)), contract)) {
      issues.push(`Incompatible ${guiFile} (expected contract ${contract}, run: ultracode sync)`);
    }
  }
  const packageFile = join(paths.config, conversationPackage);
  if (contract && await exists(packageFile)) {
    const expected = contract === "legacy" ? "./gui-experimental.cjs" : "./gui/plugin.toml";
    try {
      if (JSON.parse(await readText(packageFile)).exports?.["./gui-experimental"] !== expected) {
        issues.push(`Expected ./gui-experimental to point to ${expected} (run: ultracode sync)`);
      }
    } catch {
      issues.push(`Invalid ${conversationPackage}`);
    }
  }
  const prompts = await promptsInfo(paths);
  if (!prompts.installed && !(await exists(join(paths.config, "ultracode", "kernel", "AGENTS.md")))) {
    issues.push("Prompt pack is not installed (run: ultracode prompts update)");
  }
  const tool = await ensureGit();
  if (!tool.ok) issues.push(`git ${MIN_GIT}+ is required: ${tool.repair}`);
  const file = await configFile(paths);
  if (!(await exists(file))) issues.push("Missing OpenCode configuration");
  else {
    try {
      parseJsonc(await readText(file));
    } catch {
      issues.push("Invalid OpenCode configuration");
    }
  }
  if (process.env.ULTRACODE_SKIP_RUNTIME !== "1") {
    if (process.env.ULTRACODE_SKIP_BROWSER !== "1" && !(await browserReady(paths))) {
      issues.push("Missing managed browser installation");
    }
    for (const path of runtimeEntries) {
      if (!(await exists(join(paths.runtime, path)))) issues.push("Missing runtime " + path);
    }
    try {
      const roleIDs = targets
        .filter((target) => target.startsWith("agents/"))
        .map((target) => target.slice(7, -3));
      const source = await readText(file);
      const { browser, managed } = await components(paths, parseJsonc(source));
      if (mergeJsonc(source, managed).conflicts.includes("mcp.servers.ultracode_playwright")) {
        issues.push("Existing ultracode_playwright registration has a different launch configuration");
      }
      let pending: string[] = [];
      let serverUrl: string | null = null;
      let serverPassword = "";
      let tempServer: ReturnType<typeof spawn> | null = null;
      let useStandaloneFlag = false;
      let fatalDetail = "";
      try {
        for (let attempt = 0; attempt < 12; attempt++) {
          const env = serverUrl ? { ...process.env, OPENCODE_PASSWORD: serverPassword } : process.env;
          const apiArgs = (path: string) =>
            serverUrl
              ? ["api", "--server", serverUrl, "get", path]
              : useStandaloneFlag
                ? ["api", "--standalone", "get", path]
                : ["api", "get", path];
          const debugArgs = serverUrl
            ? ["debug", "agents", "--server", serverUrl]
            : useStandaloneFlag
              ? ["debug", "agents", "--standalone"]
              : ["debug", "agents"];

          const plugins = await run(opencode, apiArgs("/api/plugin"), { env });
          const servers = await run(opencode, apiArgs("/api/mcp"), { env });
          const agents = await run(opencode, debugArgs, { env });
          const failedCmd = [plugins, servers, agents].find((r) => r.code !== 0);
          if (failedCmd) {
            const combined = `${failedCmd.stderr}\n${failedCmd.stdout}`;
            if (!serverUrl && !useStandaloneFlag && /already in use|Failed to start server|EADDRINUSE/i.test(combined)) {
              serverPassword = randomUUID();
              const child = spawn(opencode, ["serve", "--hostname", "127.0.0.1", "--port", "0"], {
                env: { ...process.env, OPENCODE_PASSWORD: serverPassword },
                stdio: ["ignore", "pipe", "pipe"],
                windowsHide: true,
              });
              child.on("error", () => {});
              tempServer = child;
              const discovered = await new Promise<string | null>((resolveUrl) => {
                let buf = "";
                const timer = setTimeout(() => resolveUrl(null), 3000);
                const onChunk = (chunk: Buffer) => {
                  buf += chunk.toString();
                  const m = buf.match(/https?:\/\/127\.0\.0\.1:\d+/);
                  if (m) {
                    clearTimeout(timer);
                    resolveUrl(m[0]);
                  }
                };
                child.stdout?.on("data", onChunk);
                child.stderr?.on("data", onChunk);
                child.on("close", () => {
                  clearTimeout(timer);
                  resolveUrl(null);
                });
              });
              if (discovered) {
                serverUrl = discovered;
              } else {
                child.kill();
                tempServer = null;
                useStandaloneFlag = true;
              }
              continue;
            }
            fatalDetail =
              combined
                .split(/\r?\n/)
                .map((l) => l.trim())
                .find((l) => l.length > 0 && !l.startsWith("at ")) || "";
            if (useStandaloneFlag || serverUrl) break;
            await new Promise((resolve) => setTimeout(resolve, 250));
            continue;
          }
          fatalDetail = "";
          let registry: { id: string; state: { status: string; error?: string }; features?: Record<string, boolean> }[];
          let mcp: { name: string; status: { status: string } }[];
          let parsedAgents: { id: string }[];
          try {
            registry = JSON.parse(plugins.stdout).data;
            mcp = JSON.parse(servers.stdout).data;
            parsedAgents = JSON.parse(agents.stdout);
          } catch {
            pending = ["Invalid JSON from the OpenCode runtime registries"];
            await new Promise((resolve) => setTimeout(resolve, 400));
            continue;
          }
          const ids = new Set(parsedAgents.map((agent) => agent.id));
          pending = roleIDs.filter((id) => !ids.has(id)).map((id) => "Missing registered agent " + id);
          for (const id of ["superpowers", "ultracode-conversation"]) {
            const matches = registry.filter((p) => p.id === id);
            if (matches.length !== 1 || matches[0]?.state.status !== "active") {
              pending.push(id + ": " + (matches.map((p) => p.state.error || p.state.status).join(", ") || "missing"));
            } else if (id === "ultracode-conversation" && version && guiContract(version) !== "legacy") {
              const missing = ["server", "tui", "rpc", "gui"].filter((name) => !matches[0]?.features?.[name]);
              if (missing.length) {
                fatalDetail = `${id}: missing ${missing.join(", ")} (run: ultracode sync)`;
                break;
              }
            }
          }
          if (fatalDetail) break;
          if (registry.some((p) => p.id === "opencode.goal" && p.state?.status === "active")) {
            pending.push("opencode.goal: active (expected disabled by UltraCode)");
          }
          const status = mcp.find((m) => m.name === browser)?.status.status;
          if (status !== "connected") pending.push(browser + ": " + (status || "missing"));
          if (
            !pending.length ||
            registry.some((p) => p.state.status === "failed" && ["superpowers", "ultracode-conversation"].includes(p.id)) ||
            registry.some((p) => p.id === "opencode.goal" && p.state?.status === "active")
          ) {
            break;
          }
          await new Promise((resolve) => setTimeout(resolve, 500));
        }
      } finally {
        tempServer?.kill();
      }
      if (fatalDetail) {
        issues.push(`Could not verify the OpenCode runtime registries (${fatalDetail})`);
      } else {
        issues.push(...pending);
      }
    } catch (err) {
      const msg = err instanceof Error && err.message.startsWith("Could not verify") ? err.message : "Could not verify the OpenCode runtime registries";
      issues.push(msg);
    }
  }
  return issues;
}

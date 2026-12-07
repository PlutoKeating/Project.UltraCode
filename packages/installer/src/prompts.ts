import { mkdir, readdir, readFile, rm } from "node:fs/promises";
import { join, posix, win32 } from "node:path";
import { atomicWrite, exists, readText } from "./fs";
import { run } from "./opencode";
import installerPackage from "../package.json";
import serverSource from "../../config/opencode/conversation/server.js" with { type: "text" };
import { promptAssets, packManifest } from "./prompt-assets.generated";
import type { Paths } from "./paths";

const DEFAULT_PROMPTS_REPO = "https://github.com/PlutoKeating/Project.UltraCode.git";

export function promptsRepo(): string {
  return process.env.ULTRACODE_PROMPTS_REPO || DEFAULT_PROMPTS_REPO;
}
export const MIN_GIT = "2.34";
export const PACK_DIRS = ["kernel", "roles", "system", "tools", "skills", "templates", "optional"] as const;

export interface PromptsState {
  current: string;
  previous: string;
}

export interface PromptsInfo {
  installed: boolean;
  tag: string | null;
  previous: string | null;
  version: string;
  files: number;
}

export interface PromptsChange {
  changed: boolean;
  from: string | null;
  to: string;
  summary: string;
}

export function promptsDir(paths: Paths): string {
  return join(paths.home, "prompts-src");
}

export function promptsStateFile(paths: Paths): string {
  return join(paths.home, "prompts-state.json");
}

export function overridesDir(paths: Paths): string {
  return join(paths.config, "ultracode", "overrides");
}

function gitEnv(): NodeJS.ProcessEnv {
  return { ...process.env, GIT_TERMINAL_PROMPT: "0" };
}

async function git(args: string[], options: { cwd?: string } = {}) {
  try {
    return await run("git", ["-c", "core.autocrlf=false", ...args], { cwd: options.cwd, env: gitEnv() });
  } catch (error) {
    return { code: 127, stdout: "", stderr: (error as Error).message };
  }
}

export async function gitVersion(): Promise<string | null> {
  const result = await git(["--version"]);
  if (result.code !== 0) return null;
  const match = result.stdout.match(/(\d+)\.(\d+)(?:\.(\d+))?/);
  if (!match) return null;
  return `${match[1]}.${match[2]}.${match[3] ?? "0"}`;
}

function versionParts(value: string): number[] {
  return value.split(".").map((part) => Number.parseInt(part, 10) || 0);
}

export function gitSatisfies(version: string | null, minimum = MIN_GIT): boolean {
  if (!version) return false;
  const have = versionParts(version);
  const want = versionParts(minimum);
  for (let index = 0; index < Math.max(have.length, want.length); index++) {
    const a = have[index] ?? 0;
    const b = want[index] ?? 0;
    if (a !== b) return a > b;
  }
  return true;
}

export function gitRepairCommand(platform: NodeJS.Platform = process.platform): string {
  if (platform === "win32") return "winget install --id Git.Git -e --accept-package-agreements --accept-source-agreements";
  if (platform === "darwin") return "brew install git  # or: xcode-select --install";
  return "sudo apt-get install -y git  # or: sudo dnf install -y git / sudo pacman -S --noconfirm git / sudo zypper install -y git";
}

export async function ensureGit(): Promise<{ ok: boolean; version: string | null; repair: string }> {
  const version = await gitVersion();
  return { ok: gitSatisfies(version), version, repair: gitRepairCommand() };
}

export function tagParts(tag: string): number[] | null {
  const match = tag.match(/^prompts-v(\d+)\.(\d+)\.(\d+)$/);
  return match ? match.slice(1, 4).map(Number) : null;
}

export function sortTags(tags: string[]): string[] {
  return [...new Set(tags.filter((tag) => tagParts(tag)))].sort((a, b) => {
    const left = tagParts(a)!;
    const right = tagParts(b)!;
    for (let index = 0; index < 3; index++) {
      if (left[index] !== right[index]) return right[index]! - left[index]!;
    }
    return 0;
  });
}

export async function remoteTags(): Promise<string[]> {
  const result = await git(["ls-remote", "--tags", promptsRepo(), "refs/tags/prompts-v*"]);
  if (result.code !== 0) throw new Error(`Could not list prompt tags: ${result.stderr.trim() || result.stdout.trim()}`);
  const tags = result.stdout
    .split(/\r?\n/)
    .map((line) => line.split("\t")[1] ?? "")
    .map((ref) => ref.replace(/^refs\/tags\//, "").replace(/\^\{\}$/, ""))
    .filter(Boolean);
  return sortTags(tags);
}

export async function remoteTagExists(tag: string): Promise<boolean> {
  const result = await git(["ls-remote", "--tags", promptsRepo(), `refs/tags/${tag}`]);
  return result.code === 0 && result.stdout.trim().length > 0;
}

async function latestTag(): Promise<string | null> {
  const tags = await remoteTags();
  return tags[0] ?? null;
}

export async function clonePrompts(paths: Paths, tag?: string): Promise<string> {
  const target = promptsDir(paths);
  const ref = tag ?? (await latestTag());
  await rm(target, { recursive: true, force: true });
  const args = [
    "-c",
    "core.autocrlf=false",
    "-c",
    "advice.detachedHead=false",
    "clone",
    "--depth",
    "1",
    "--filter=blob:none",
    "--sparse",
    "--no-checkout",
  ];
  if (ref) args.push("--branch", ref);
  args.push(promptsRepo(), target);
  const cloned = await git(args);
  if (cloned.code !== 0) throw new Error(`Could not clone prompts: ${cloned.stderr.trim() || cloned.stdout.trim()}`);
  const sparse = await git(["sparse-checkout", "set", "prompts"], { cwd: target });
  if (sparse.code !== 0) throw new Error(`Could not select prompts: ${sparse.stderr.trim()}`);
  const checked = await git(["checkout"], { cwd: target });
  if (checked.code !== 0) throw new Error(`Could not check out prompts: ${checked.stderr.trim()}`);
  return ref ?? "default";
}

export async function readState(paths: Paths): Promise<PromptsState | null> {
  if (!(await exists(promptsStateFile(paths)))) return null;
  try {
    const value = JSON.parse(await readText(promptsStateFile(paths))) as Partial<PromptsState>;
    if (typeof value.current !== "string") return null;
    return { current: value.current, previous: typeof value.previous === "string" ? value.previous : "" };
  } catch {
    return null;
  }
}

export async function writeState(paths: Paths, state: PromptsState): Promise<void> {
  await atomicWrite(promptsStateFile(paths), `${JSON.stringify(state, null, 2)}\n`);
}

export function embeddedFile(relative: string): string | null {
  return promptAssets[relative] ?? null;
}

export function embeddedFiles(prefix: string): string[] {
  return Object.keys(promptAssets).filter((file) => file.startsWith(prefix));
}

export async function packFile(paths: Paths, relative: string): Promise<string | null> {
  const override = join(overridesDir(paths), relative);
  if (await exists(override)) return readText(override);
  const source = join(promptsDir(paths), "prompts", relative);
  if (await exists(source)) return readText(source);
  return embeddedFile(relative);
}

export async function packFileExists(paths: Paths, relative: string): Promise<boolean> {
  return (
    (await exists(join(overridesDir(paths), relative))) ||
    (await exists(join(promptsDir(paths), "prompts", relative))) ||
    Object.prototype.hasOwnProperty.call(promptAssets, relative)
  );
}

export async function installedPrompts(paths: Paths): Promise<boolean> {
  return exists(join(promptsDir(paths), "prompts", "kernel", "AGENTS.md"));
}

export async function promptsInfo(paths: Paths): Promise<PromptsInfo> {
  const state = await readState(paths);
  const versionPath = join(promptsDir(paths), "prompts", "PACK.json");
  let version = packManifest.version;
  if (await exists(versionPath)) {
    try {
      version = (JSON.parse(await readText(versionPath)) as { version?: string }).version ?? version;
    } catch {
      version = packManifest.version;
    }
  }
  return {
    installed: await installedPrompts(paths),
    tag: state?.current ?? null,
    previous: state?.previous || null,
    version,
    files: Object.keys(promptAssets).length,
  };
}

async function checkoutTag(paths: Paths, tag: string): Promise<void> {
  const dir = promptsDir(paths);
  const fetched = await git(["fetch", "--depth", "1", "origin", "tag", tag], { cwd: dir });
  if (fetched.code !== 0) throw new Error(`Could not fetch ${tag}: ${fetched.stderr.trim()}`);
  const checked = await git(["checkout", "--detach", tag], { cwd: dir });
  if (checked.code !== 0) throw new Error(`Could not check out ${tag}: ${checked.stderr.trim()}`);
}

async function commitOf(paths: Paths, ref: string): Promise<string> {
  const result = await git(["rev-parse", `${ref}^{commit}`], { cwd: promptsDir(paths) });
  return result.code === 0 ? result.stdout.trim() : "";
}

export async function updatePrompts(paths: Paths): Promise<PromptsChange> {
  const tags = await remoteTags();
  const latest = tags[0];
  if (!latest) throw new Error("No prompts-v* tags are published yet. Publish one from UltraCode, then retry.");
  const state = await readState(paths);

  if (!(await exists(join(promptsDir(paths), ".git")))) {
    await clonePrompts(paths, latest);
    await verifyPack(paths);
    await writeState(paths, { current: latest, previous: state?.previous ?? "" });
    return { changed: true, from: null, to: latest, summary: "Fetched the prompt pack." };
  }

  if (state?.current === latest) {
    await checkoutTag(paths, latest);
    return { changed: false, from: state.current, to: latest, summary: "Already up to date." };
  }

  const fromCommit = state?.current ? await commitOf(paths, state.current) : "";
  const fetched = await git(["fetch", "--depth", "1", "origin", "tag", latest], { cwd: promptsDir(paths) });
  if (fetched.code !== 0) throw new Error(`Could not fetch ${latest}: ${fetched.stderr.trim()}`);
  const toCommit = await commitOf(paths, latest);
  if (!toCommit) throw new Error(`Could not resolve ${latest}.`);
  if (fromCommit) {
    const shallow = await git(["rev-parse", "--is-shallow-repository"], { cwd: promptsDir(paths) });
    if (shallow.stdout.trim() === "true") {
      const deepened = await git(["fetch", "--unshallow", "--filter=tree:0", "origin"], { cwd: promptsDir(paths) });
      if (deepened.code !== 0) {
        throw new Error(`Could not read prompt history for the forward check: ${deepened.stderr.trim()}`);
      }
    }
    const ancestor = await git(["merge-base", "--is-ancestor", fromCommit, toCommit], { cwd: promptsDir(paths) });
    if (ancestor.code !== 0) {
      throw new Error(
        `Refusing a non-forward update: ${latest} does not contain ${state?.current}. Use "ultracode prompts rollback" instead.`,
      );
    }
  }
  await verifyPack(paths, latest);
  const diff = await git(["diff", "--stat", fromCommit || "HEAD", toCommit, "--", "prompts/"], {
    cwd: promptsDir(paths),
  });
  const checked = await git(["checkout", "--detach", latest], { cwd: promptsDir(paths) });
  if (checked.code !== 0) throw new Error(`Could not check out ${latest}: ${checked.stderr.trim()}`);
  await writeState(paths, { current: latest, previous: state?.current ?? "" });
  const summary = diff.stdout.trim();
  return { changed: true, from: state?.current ?? null, to: latest, summary: summary || "No file changes." };
}

export async function rollbackPrompts(paths: Paths): Promise<PromptsChange> {
  const state = await readState(paths);
  if (!state?.previous) throw new Error("No previous prompt version is recorded.");
  if (!(await remoteTagExists(state.previous))) throw new Error(`Previous tag ${state.previous} no longer exists remotely.`);
  const fetched = await git(["fetch", "--depth", "1", "origin", "tag", state.previous], { cwd: promptsDir(paths) });
  if (fetched.code !== 0) throw new Error(`Could not fetch ${state.previous}: ${fetched.stderr.trim()}`);
  await verifyPack(paths, state.previous);
  const checked = await git(["checkout", "--detach", state.previous], { cwd: promptsDir(paths) });
  if (checked.code !== 0) throw new Error(`Could not check out ${state.previous}: ${checked.stderr.trim()}`);
  await writeState(paths, { current: state.previous, previous: state.current });
  return { changed: true, from: state.current, to: state.previous, summary: `Rolled back to ${state.previous}.` };
}

export interface OverrideDiff {
  file: string;
  status: "changed" | "identical" | "missing";
}

async function walk(dir: string, relative = "", files: string[] = []): Promise<string[]> {
  const entries = await readdir(join(dir, relative), { withFileTypes: true }).catch(() => []);
  for (const entry of entries) {
    const next = relative ? posix.join(relative, entry.name) : entry.name;
    if (entry.isDirectory()) await walk(dir, next, files);
    else if (entry.isFile()) files.push(next);
  }
  return files;
}

export async function diffOverrides(paths: Paths): Promise<OverrideDiff[]> {
  const root = overridesDir(paths);
  if (!(await exists(root))) return [];
  const files = await walk(root);
  const result: OverrideDiff[] = [];
  for (const file of files.sort()) {
    const override = await readText(join(root, file));
    const pack = embeddedFile(file);
    const source = join(promptsDir(paths), "prompts", file);
    const base = (await exists(source)) ? await readText(source) : pack;
    result.push({ file, status: base === null ? "missing" : base === override ? "identical" : "changed" });
  }
  return result;
}

export async function ensurePrompts(paths: Paths): Promise<{ ok: boolean; message: string }> {
  if (process.env.ULTRACODE_SKIP_PROMPTS === "1") return { ok: false, message: "Prompt sync skipped." };
  if (await installedPrompts(paths)) return { ok: true, message: "Prompt pack is installed." };
  const tool = await ensureGit();
  if (!tool.ok) return { ok: false, message: `git ${MIN_GIT}+ is required: ${tool.repair}` };
  try {
    const tag = await latestTag();
    await clonePrompts(paths, tag ?? undefined);
    await verifyPack(paths);
    if (tag) await writeState(paths, { current: tag, previous: "" });
    return { ok: true, message: tag ? `Fetched ${tag}.` : "Fetched the default branch." };
  } catch (error) {
    await rm(promptsDir(paths), { recursive: true, force: true });
    return { ok: false, message: (error as Error).message };
  }
}

export async function readPackVersion(paths: Paths): Promise<string> {
  const file = join(promptsDir(paths), "prompts", "PACK.json");
  if (!(await exists(file))) return packManifest.version;
  try {
    return (JSON.parse(await readText(file)) as { version?: string }).version ?? packManifest.version;
  } catch {
    return packManifest.version;
  }
}

function compareVersions(have: string, want: string): number {
  const left = versionParts(have);
  const right = versionParts(want);
  for (let index = 0; index < Math.max(left.length, right.length); index++) {
    const a = left[index] ?? 0;
    const b = right[index] ?? 0;
    if (a !== b) return a - b;
  }
  return 0;
}

async function readPackManifest(paths: Paths, ref?: string): Promise<{ minRuntime?: string; requiredTools?: string[] }> {
  if (ref) {
    const shown = await git(["show", `${ref}:prompts/PACK.json`], { cwd: promptsDir(paths) });
    if (shown.code !== 0) throw new Error(`Could not read PACK.json from ${ref}: ${shown.stderr.trim()}`);
    try {
      return JSON.parse(shown.stdout) as { minRuntime?: string; requiredTools?: string[] };
    } catch {
      throw new Error(`PACK.json in ${ref} is not valid JSON.`);
    }
  }
  const file = join(promptsDir(paths), "prompts", "PACK.json");
  if (await exists(file)) return JSON.parse(await readText(file)) as { minRuntime?: string; requiredTools?: string[] };
  return {};
}

async function verifyPack(paths: Paths, ref?: string): Promise<void> {
  const manifest = await readPackManifest(paths, ref);
  if (manifest.minRuntime && compareVersions(installerPackage.version, manifest.minRuntime) < 0) {
    throw new Error(
      `This prompt pack needs UltraCode ${manifest.minRuntime} or newer; current version is ${installerPackage.version}.`,
    );
  }
  for (const tool of manifest.requiredTools ?? []) {
    if (tool.startsWith("ultracode_") && !serverSource.includes(tool)) {
      throw new Error(`This prompt pack needs the ${tool} tool, which this UltraCode build does not provide.`);
    }
  }
}

export function joinFor(paths: Paths): (...parts: string[]) => string {
  return paths.config.includes("\\") ? win32.join : posix.join;
}

export async function exportKernel(paths: Paths, target: string): Promise<string> {
  const content = await packFile(paths, "kernel/AGENTS.md");
  if (content === null) throw new Error("The kernel is not available in the prompt pack or the embedded copy.");
  await atomicWrite(target, content.endsWith("\n") ? content : `${content}\n`);
  return target;
}

export async function writeEmbeddedPack(paths: Paths): Promise<void> {
  const target = join(paths.config, "ultracode", "prompts-embedded.json");
  await mkdir(join(paths.config, "ultracode"), { recursive: true });
  await atomicWrite(target, `${JSON.stringify({ version: packManifest.version, files: promptAssets })}\n`);
}

export async function readOverride(paths: Paths, relative: string): Promise<string | null> {
  const file = join(overridesDir(paths), relative);
  return (await exists(file)) ? readText(file) : null;
}

export async function listPackFiles(paths: Paths, prefix: string): Promise<string[]> {
  const installed = await walk(join(promptsDir(paths), "prompts"), "", []).catch(() => []);
  const overridden = (await exists(overridesDir(paths))) ? await walk(overridesDir(paths), "", []) : [];
  return [...new Set([...installed, ...overridden, ...embeddedFiles(prefix)])]
    .filter((file) => file.startsWith(prefix))
    .sort();
}

export async function readPackRaw(paths: Paths, relative: string): Promise<string> {
  return (await packFile(paths, relative)) ?? (await readFile(join(promptsDir(paths), "prompts", relative), "utf8"));
}

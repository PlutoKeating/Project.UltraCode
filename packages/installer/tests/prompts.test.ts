import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { resolvePaths, type Paths } from "../src/paths";
import {
  clonePrompts,
  diffOverrides,
  ensureGit,
  packFile,
  promptsInfo,
  readState,
  rollbackPrompts,
  updatePrompts,
  writeState,
} from "../src/prompts";

let root = "";
let remote = "";
let work = "";
let paths: Paths;
const envKeys = ["ULTRACODE_PROMPTS_REPO", "ULTRACODE_SKIP_PROMPTS"] as const;
const saved: Record<string, string | undefined> = {};

function git(args: string[], cwd = work): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } }).trim();
}

async function commitPack(content: string, tag: string): Promise<void> {
  await mkdir(join(work, "prompts", "kernel"), { recursive: true });
  await writeFile(join(work, "prompts", "kernel", "AGENTS.md"), content);
  await writeFile(join(work, "prompts", "PACK.json"), JSON.stringify({ version: "1.0.0", requiredTools: [], placeholders: {}, optional: {} }));
  git(["add", "-A"]);
  git(["commit", "-q", "-m", `pack ${tag}`]);
  git(["tag", tag]);
  git(["push", "-q", "origin", "main", "--tags"]);
}

beforeEach(async () => {
  for (const key of envKeys) saved[key] = process.env[key];
  root = await mkdtemp(join(tmpdir(), "ultracode-prompts-test-"));
  remote = join(root, "remote.git");
  work = join(root, "work");
  execFileSync("git", ["init", "-q", "--bare", remote]);
  await mkdir(work, { recursive: true });
  git(["init", "-q", "-b", "main"]);
  git(["config", "user.email", "test@example.com"]);
  git(["config", "user.name", "Test"]);
  git(["remote", "add", "origin", remote]);
  await commitPack("# kernel v1\n", "prompts-v1.0.0");
  await commitPack("# kernel v2\n", "prompts-v1.1.0");
  process.env.ULTRACODE_PROMPTS_REPO = remote;
  paths = resolvePaths({ HOME: join(root, "home"), ULTRACODE_SKIP_RUNTIME: "1" });
});

afterEach(async () => {
  for (const key of envKeys) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  await rm(root, { recursive: true, force: true });
});

describe("prompt pack distribution", () => {
  test("fetches, updates forward, rejects non-forward tags, and rolls back", async () => {
    expect((await ensureGit()).ok).toBe(true);

    const first = await updatePrompts(paths);
    expect(first.changed).toBe(true);
    expect(first.to).toBe("prompts-v1.1.0");
    expect(await readFile(join(paths.home, "prompts-src", "prompts", "kernel", "AGENTS.md"), "utf8")).toBe("# kernel v2\n");
    expect((await promptsInfo(paths)).tag).toBe("prompts-v1.1.0");
    expect((await updatePrompts(paths)).changed).toBe(false);

    // Rewind to v1.0.0 and confirm a forward update records the previous tag.
    await rm(join(paths.home, "prompts-src"), { recursive: true, force: true });
    expect(await clonePrompts(paths, "prompts-v1.0.0")).toBe("prompts-v1.0.0");
    await writeState(paths, { current: "prompts-v1.0.0", previous: "" });
    const forward = await updatePrompts(paths);
    expect(forward.changed).toBe(true);
    expect(forward.from).toBe("prompts-v1.0.0");
    expect(forward.to).toBe("prompts-v1.1.0");
    expect(await readState(paths)).toEqual({ current: "prompts-v1.1.0", previous: "prompts-v1.0.0" });

    // Publish an older unrelated history as a newer tag: forward update must refuse it.
    git(["checkout", "-q", "--orphan", "older"]);
    git(["rm", "-rqf", "."]);
    await mkdir(join(work, "prompts", "kernel"), { recursive: true });
    await writeFile(join(work, "prompts", "kernel", "AGENTS.md"), "# unrelated\n");
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "unrelated"]);
    git(["tag", "prompts-v1.2.0"]);
    git(["push", "-q", "origin", "prompts-v1.2.0"]);
    let refusal: Error | null = null;
    try {
      await updatePrompts(paths);
    } catch (error) {
      refusal = error as Error;
    }
    expect(refusal?.message).toContain("non-forward");
    expect((await readState(paths))?.current).toBe("prompts-v1.1.0");
    expect(await readFile(join(paths.home, "prompts-src", "prompts", "kernel", "AGENTS.md"), "utf8")).toBe("# kernel v2\n");

    // A pack that requires a newer runtime is refused before checkout.
    git(["checkout", "-q", "main"]);
    await writeFile(
      join(work, "prompts", "PACK.json"),
      JSON.stringify({ version: "2.0.0", minRuntime: "99.0.0", requiredTools: [], placeholders: {}, optional: {} }),
    );
    git(["add", "-A"]);
    git(["commit", "-q", "-m", "incompatible runtime"]);
    git(["tag", "prompts-v1.3.0"]);
    git(["push", "-q", "origin", "main", "prompts-v1.3.0"]);
    let incompatible: Error | null = null;
    try {
      await updatePrompts(paths);
    } catch (error) {
      incompatible = error as Error;
    }
    expect(incompatible?.message).toContain("needs UltraCode 99.0.0");
    expect((await readState(paths))?.current).toBe("prompts-v1.1.0");

    const rolled = await rollbackPrompts(paths);
    expect(rolled.to).toBe("prompts-v1.0.0");
    expect(await readFile(join(paths.home, "prompts-src", "prompts", "kernel", "AGENTS.md"), "utf8")).toBe("# kernel v1\n");
    expect(await readState(paths)).toEqual({ current: "prompts-v1.0.0", previous: "prompts-v1.1.0" });
  });

  test("overrides win over the pack and diff reports them", async () => {
    await updatePrompts(paths);
    const override = join(paths.config, "ultracode", "overrides", "kernel", "AGENTS.md");
    await mkdir(join(paths.config, "ultracode", "overrides", "kernel"), { recursive: true });
    await writeFile(override, "# my kernel\n");
    expect(await packFile(paths, "kernel/AGENTS.md")).toBe("# my kernel\n");
    expect(await diffOverrides(paths)).toEqual([{ file: "kernel/AGENTS.md", status: "changed" }]);
  });
});

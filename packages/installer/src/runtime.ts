import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { delimiter, dirname, isAbsolute, join } from "node:path";
import baseline from "../../config/upstream-baseline.json";
import { atomicWrite, exists, makeExecutable } from "./fs";
import { findOpenCode, run } from "./opencode";
import type { Paths } from "./paths";

export interface UpstreamBaseline {
  schema: 1;
  updatedAt: string;
  opencode: {
    repo: string;
    minSupported: string;
    verifiedRelease: string;
    pluginSdkPackage: string;
    pluginSdkVersion: string;
  };
  superpowers: {
    repo: string;
    tag: string;
    commit: string;
    tarballUrl: string;
    sha256: string;
  };
  playwrightMcp: {
    npmPackage: string;
    version: string;
  };
  ralph: {
    repo: string;
    branch: string;
    versionLabel: string;
    commit: string;
    tarballUrl: string;
    sha256: string;
  };
}

export const upstreamBaseline = baseline as UpstreamBaseline;
export const PLAYWRIGHT_VERSION = upstreamBaseline.playwrightMcp.version;
export const RALPH_COMMIT = upstreamBaseline.ralph.commit;
export const SUPERPOWERS_TAG = upstreamBaseline.superpowers.tag;
export const SUPERPOWERS_COMMIT = upstreamBaseline.superpowers.commit;
const RUNTIME_LOCK = JSON.stringify({
  playwright: PLAYWRIGHT_VERSION,
  ralph: RALPH_COMMIT,
  superpowers: SUPERPOWERS_COMMIT,
});

async function clonePinned(repo: string, commit: string, target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  const init = await run("git", ["init", "-q"], { cwd: target });
  if (init.code !== 0) throw new Error(`Could not initialize ${repo}: ${init.stderr}`);
  const remote = await run("git", ["remote", "add", "origin", `https://github.com/${repo}.git`], { cwd: target });
  if (remote.code !== 0) throw new Error(`Could not configure ${repo}: ${remote.stderr}`);
  const fetched = await run("git", ["fetch", "--depth", "1", "origin", commit], {
    cwd: target,
    env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
  });
  if (fetched.code !== 0) throw new Error(`Could not fetch ${repo}@${commit}: ${fetched.stderr.trim()}`);
  const checked = await run("git", ["checkout", "-q", "--detach", "FETCH_HEAD"], { cwd: target });
  if (checked.code !== 0) throw new Error(`Could not check out ${repo}@${commit}: ${checked.stderr.trim()}`);
}

async function ensureRuntimeBunShim(paths: Paths): Promise<string> {
  const shimDir = join(paths.runtime, "bin");
  await mkdir(shimDir, { recursive: true });
  const execTarget = (await exists(paths.binary)) ? paths.binary : process.execPath;
  if (process.platform === "win32") {
    const cmdShim = join(shimDir, "bun.cmd");
    const content = `@echo off\r\nset BUN_BE_BUN=1\r\n"${execTarget}" %*\r\n`;
    await atomicWrite(cmdShim, content);
  } else {
    const shShim = join(shimDir, "bun");
    const escaped = execTarget.replace(/'/g, "'\\''");
    const content = `#!/bin/sh\nBUN_BE_BUN=1 exec '${escaped}' "$@"\n`;
    await atomicWrite(shShim, content, 0o755);
    await makeExecutable(shShim);
  }
  return shimDir;
}

function prependPathDir(currentPath: string | undefined, dir: string): string {
  const parts = (currentPath || "").split(delimiter).filter(Boolean);
  return parts.includes(dir) ? parts.join(delimiter) : [dir, ...parts].join(delimiter);
}

async function runBun(args: string[], options: { cwd?: string; env?: NodeJS.ProcessEnv; inherit?: boolean } = {}) {
  const env = { ...process.env, ...options.env, BUN_BE_BUN: "1" };
  const result = await run(process.execPath, args, { cwd: options.cwd, env, inherit: options.inherit });
  if (result.code !== 0 && !options.inherit) throw new Error(`Managed runtime command failed: ${result.stderr || result.stdout}`);
  return result;
}

async function installVendored(paths: Paths): Promise<void> {
  await clonePinned(
    upstreamBaseline.superpowers.repo,
    upstreamBaseline.superpowers.commit,
    join(paths.runtime, "superpowers"),
  );
  await clonePinned(upstreamBaseline.ralph.repo, upstreamBaseline.ralph.commit, join(paths.runtime, "vendor", "ralph"));
}

export const runtimeEntries = [
  "node_modules/@playwright/mcp/cli.js",
  "node_modules/@th0rgal/ralph-wiggum/bin/ralph.js",
  "superpowers/.opencode/plugins/superpowers.js",
];

export async function browserReady(paths: Paths): Promise<boolean> {
  const marker = join(paths.browsers, ".ultracode-ready");
  if (!(await exists(marker)) || (await Bun.file(marker).text()).trim() !== PLAYWRIGHT_VERSION) return false;
  const dirs = await readdir(paths.browsers).catch(() => [] as string[]);
  for (const dir of dirs.filter((name) => name.startsWith("chromium_headless_shell-") || name.startsWith("chromium-"))) {
    if (await exists(join(paths.browsers, dir, "INSTALLATION_COMPLETE"))) return true;
  }
  return false;
}

export async function installRuntime(paths: Paths): Promise<void> {
  await mkdir(paths.runtime, { recursive: true });
  const lockFile = join(paths.runtime, ".ultracode-lock");
  const ready = (await Promise.all(runtimeEntries.map((entry) => exists(join(paths.runtime, entry))))).every(Boolean);
  const locked = ready && (await exists(lockFile)) && (await Bun.file(lockFile).text()) === RUNTIME_LOCK;
  if (!locked) {
    await installVendored(paths);
    await writeFile(
      join(paths.runtime, "package.json"),
      `${JSON.stringify(
        {
          private: true,
          dependencies: {
            [upstreamBaseline.playwrightMcp.npmPackage]: PLAYWRIGHT_VERSION,
            "@th0rgal/ralph-wiggum": "file:./vendor/ralph",
          },
        },
        null,
        2,
      )}\n`,
    );
    await runBun(["install"], { cwd: paths.runtime });
    await atomicWrite(lockFile, RUNTIME_LOCK);
  }

  const browserMarker = join(paths.browsers, ".ultracode-ready");
  if (process.env.ULTRACODE_SKIP_BROWSER !== "1" && !(await browserReady(paths))) {
    await runBun(["x", `${upstreamBaseline.playwrightMcp.npmPackage}@${PLAYWRIGHT_VERSION}`, "install-browser", "chrome-for-testing"], {
      cwd: paths.runtime,
      env: { PLAYWRIGHT_BROWSERS_PATH: paths.browsers },
      inherit: false,
    });
    await atomicWrite(browserMarker, `${PLAYWRIGHT_VERSION}\n`);
  }
}

export async function runPlaywright(paths: Paths, args: string[] = []): Promise<number> {
  if (process.env.ULTRACODE_SKIP_RUNTIME !== "1") await installRuntime(paths);
  const shimDir = await ensureRuntimeBunShim(paths);
  const cli = join(paths.runtime, "node_modules", "@playwright", "mcp", "cli.js");
  const serverArgs =
    args.length > 0
      ? args
      : ["--browser", "chromium", "--headless", "--isolated", "--output-dir", ".opencode/ultracode/qa"];
  const result = await runBun(["run", cli, ...serverArgs], {
    env: {
      PLAYWRIGHT_BROWSERS_PATH: paths.browsers,
      PATH: prependPathDir(process.env.PATH, shimDir),
    },
    inherit: true,
  });
  return result.code;
}

export async function runRalph(paths: Paths, args: string[], options: { cwd?: string } = {}): Promise<number> {
  if (process.env.ULTRACODE_SKIP_RUNTIME !== "1") await installRuntime(paths);
  const shimDir = await ensureRuntimeBunShim(paths);
  const opencode = await findOpenCode(paths);
  const env: NodeJS.ProcessEnv = { ...process.env };
  env.PATH = prependPathDir(env.PATH, shimDir);
  if (opencode && isAbsolute(opencode)) {
    env.PATH = prependPathDir(env.PATH, dirname(opencode));
  }
  const tsEntry = join(paths.runtime, "node_modules", "@th0rgal", "ralph-wiggum", "ralph.ts");
  const jsWrapper = join(paths.runtime, "node_modules", "@th0rgal", "ralph-wiggum", "bin", "ralph.js");
  const entry = (await exists(tsEntry)) ? tsEntry : jsWrapper;
  const result = await runBun(["run", entry, ...args], { cwd: options.cwd, env, inherit: true });
  return result.code;
}

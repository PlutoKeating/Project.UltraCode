import pkg from "../../config/opencode/conversation/package.json" with { type: "text" };
import rpc from "../../config/opencode/conversation/rpc.js" with { type: "text" };
import goalGate from "../../config/opencode/conversation/goal-gate.js" with { type: "text" };
import onboarding from "../../config/opencode/conversation/onboarding.js" with { type: "text" };
import prompts from "../../config/opencode/conversation/prompts.js" with { type: "text" };
import promptsEmbedded from "../../config/opencode/conversation/prompts-embedded.js" with { type: "text" };
import server from "../../config/opencode/conversation/server.js" with { type: "text" };
import settings from "../../config/opencode/conversation/settings.js" with { type: "text" };
import tui from "../../config/opencode/conversation/tui.tsx" with { type: "text" };
import gui from "../../config/opencode/conversation/gui-experimental.cjs" with { type: "text" };
import { promptAssets, packManifest } from "./prompt-assets.generated";
import { packFile } from "./prompts";
import type { Paths } from "./paths";

export interface Asset {
  target: string;
  content: string;
  executable?: boolean;
}

const staticAssets: Asset[] = [
  { target: "ultracode/conversation/package.json", content: pkg as unknown as string },
  { target: "ultracode/conversation/rpc.js", content: rpc },
  { target: "ultracode/conversation/goal-gate.js", content: goalGate },
  { target: "ultracode/conversation/onboarding.js", content: onboarding },
  { target: "ultracode/conversation/prompts.js", content: prompts },
  { target: "ultracode/conversation/prompts-embedded.js", content: promptsEmbedded },
  { target: "ultracode/conversation/server.js", content: server },
  { target: "ultracode/conversation/settings.js", content: settings },
  { target: "ultracode/conversation/tui.tsx", content: tui },
  { target: "ultracode/conversation/gui-experimental.cjs", content: gui },
];

/** Pack-relative files that are materialized into the OpenCode config directory. */
export function promptTarget(relative: string): string | null {
  if (relative === "kernel/AGENTS.md") return "ultracode/kernel/AGENTS.md";
  if (relative === "system/ralph-iteration.md") return "ultracode/prompt.md";
  if (relative.startsWith("roles/")) return "agents/" + relative.slice("roles/".length);
  if (relative.startsWith("skills/")) return relative;
  if (relative.startsWith("templates/")) return "ultracode/templates/" + relative.slice("templates/".length);
  return null;
}

export function applyPlaceholders(content: string, paths: Paths, browser = "ultracode_playwright"): string {
  return content
    .replaceAll("{{OPENCODE_CONFIG_DIR}}", paths.config)
    .replaceAll("ultracode_playwright_*", browser + "_*");
}

export async function assetsFor(paths: Paths, browser = "ultracode_playwright"): Promise<Asset[]> {
  const list = [...staticAssets];
  list.push({
    target: "ultracode/prompts-embedded.json",
    content: `${JSON.stringify({ version: packManifest.version, files: promptAssets })}\n`,
  });
  for (const relative of Object.keys(promptAssets).sort()) {
    const target = promptTarget(relative);
    if (!target) continue;
    const raw = await packFile(paths, relative);
    if (raw === null) continue;
    list.push({ target, content: applyPlaceholders(raw, paths, browser) });
  }
  return list;
}

/** Targets only, without reading pack content. Used for uninstall and doctor listing. */
export function assetTargets(): string[] {
  const targets = staticAssets.map((asset) => asset.target);
  targets.push("ultracode/prompts-embedded.json");
  for (const relative of Object.keys(promptAssets)) {
    const target = promptTarget(relative);
    if (target) targets.push(target);
  }
  return [...new Set(targets)].sort();
}

export const assets = staticAssets;

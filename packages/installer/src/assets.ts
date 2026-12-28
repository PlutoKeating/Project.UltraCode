import pkg from "../../config/opencode/conversation/package.json";
import baseline from "../../config/upstream-baseline.json";
import rpc from "../../config/opencode/conversation/rpc.js" with { type: "text" };
import goalGate from "../../config/opencode/conversation/goal-gate.js" with { type: "text" };
import onboarding from "../../config/opencode/conversation/onboarding.js" with { type: "text" };
import prompts from "../../config/opencode/conversation/prompts.js" with { type: "text" };
import promptsEmbedded from "../../config/opencode/conversation/prompts-embedded.js" with { type: "text" };
import server from "../../config/opencode/conversation/server.js" with { type: "text" };
import settings from "../../config/opencode/conversation/settings.js" with { type: "text" };
import tui from "../../config/opencode/conversation/tui.tsx" with { type: "text" };
import voice from "../../config/opencode/conversation/voice.js" with { type: "text" };
import voiceInput from "../../config/opencode/conversation/voice-input.js" with { type: "text" };
import voiceAudio from "../../config/opencode/conversation/voice-audio.js" with { type: "text" };
import voiceDevices from "../../config/opencode/conversation/voice-devices.js" with { type: "text" };
import voiceLocal from "../../config/opencode/conversation/voice-local.js" with { type: "text" };
import voiceDownload from "../../config/opencode/conversation/voice-download.js" with { type: "text" };
import voiceSetup from "../../config/opencode/conversation/voice-setup.js" with { type: "text" };
import legacyGui from "../../config/opencode/conversation/gui-experimental.cjs" with { type: "text" };
import guiManifest from "../../config/opencode/conversation/gui/plugin.toml" with { type: "text" };
import guiEntry from "../../config/opencode/conversation/gui/init.js" with { type: "text" };
import { messages } from "../../plugin-gui/src/messages";
import { guiContract } from "./opencode";
import { promptAssets, packManifest } from "./prompt-assets.generated";
import { packFile } from "./prompts";
import type { Paths } from "./paths";

export interface Asset {
  target: string;
  content: string;
  executable?: boolean;
}

const staticAssets: Asset[] = [
  { target: "ultracode/conversation/rpc.js", content: rpc },
  { target: "ultracode/conversation/goal-gate.js", content: goalGate },
  { target: "ultracode/conversation/onboarding.js", content: onboarding },
  { target: "ultracode/conversation/prompts.js", content: prompts },
  { target: "ultracode/conversation/prompts-embedded.js", content: promptsEmbedded },
  { target: "ultracode/conversation/server.js", content: server },
  { target: "ultracode/conversation/settings.js", content: settings },
  { target: "ultracode/conversation/voice-input.js", content: voiceInput },
  { target: "ultracode/conversation/voice-audio.js", content: voiceAudio },
  { target: "ultracode/conversation/voice-devices.js", content: voiceDevices },
  { target: "ultracode/conversation/voice-local.js", content: voiceLocal },
  { target: "ultracode/conversation/voice-download.js", content: voiceDownload },
  { target: "ultracode/conversation/voice-setup.js", content: voiceSetup },
  { target: "ultracode/conversation/voice.js", content: voice },
  { target: "ultracode/conversation/tui.tsx", content: tui },
];

function conversationAssets(version: string): Asset[] {
  const root = "ultracode/conversation";
  const contract = guiContract(version);
  const manifest = { ...pkg, exports: { ...pkg.exports } };
  const files: Asset[] = [];
  if (contract === "legacy") {
    manifest.exports["./gui-experimental"] = "./gui-experimental.cjs";
    files.push({ target: `${root}/gui-experimental.cjs`, content: legacyGui });
  } else {
    // Before 2.6.4 the host gated RpcAsync behind server-write. 1.22 narrows it to server-rpc.
    const content = contract === "1.21"
      ? guiManifest.replace('contract = "1.22"', 'contract = "1.21"').replace('"server-rpc"', '"server-write"')
      : guiManifest;
    files.push({ target: `${root}/gui/init.js`, content: guiEntry });
    for (const [locale, catalog] of Object.entries(messages)) {
      files.push({ target: `${root}/gui/locales/${locale}.json`, content: JSON.stringify(catalog, null, 2) + "\n" });
    }
    files.push({ target: `${root}/gui/plugin.toml`, content });
  }
  // Publish the export only after its files have been written.
  files.push({ target: `${root}/package.json`, content: JSON.stringify(manifest, null, 2) + "\n" });
  return [...staticAssets, ...files];
}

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

export async function assetsFor(paths: Paths, browser = "ultracode_playwright", version = baseline.opencode.verifiedRelease): Promise<Asset[]> {
  const list = conversationAssets(version);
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
export function assetTargets(version = baseline.opencode.verifiedRelease): string[] {
  const targets = conversationAssets(version).map((asset) => asset.target);
  targets.push("ultracode/prompts-embedded.json");
  for (const relative of Object.keys(promptAssets)) {
    const target = promptTarget(relative);
    if (target) targets.push(target);
  }
  return [...new Set(targets)].sort();
}


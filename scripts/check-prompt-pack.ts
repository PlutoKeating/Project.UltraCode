// Verifies that the prompt pack, its inventory, and the generated installer assets agree.
// Run: bun run scripts/check-prompt-pack.ts
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promptAssets, packManifest } from "../packages/installer/src/prompt-assets.generated";

const root = fileURLToPath(new URL("..", import.meta.url));
const packRoot = join(root, "prompts");
const textsRoot = join(root, "docs", "prompt-pack", "texts");
const inventoryPath = join(root, "docs", "prompt-pack", "INVENTORY.md");
const runtimeRoots = [join(root, "packages", "config", "opencode"), join(root, "packages", "installer", "src")];
const dirs = ["kernel", "roles", "system", "tools", "skills", "templates", "optional", "docs"];
const banned = ["底线是", "深入探讨", "值得注意的是", "简而言之", "问题？答案"];

async function walk(base: string, relative = "", files: string[] = []): Promise<string[]> {
  const entries = await readdir(join(base, relative), { withFileTypes: true }).catch(() => []);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    const next = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await walk(base, next, files);
    else if (entry.isFile()) files.push(next);
  }
  return files;
}

async function text(path: string): Promise<string> {
  return (await readFile(path, "utf8")).replace(/\r\n/g, "\n");
}

export async function checkPromptPack(): Promise<string[]> {
  const issues: string[] = [];
  const packFiles = (
    await Promise.all(dirs.map(async (dir) => (await walk(join(packRoot, dir))).map((file) => `${dir}/${file}`)))
  )
    .flat()
    .sort();
  const textFiles = (
    await Promise.all(dirs.map(async (dir) => (await walk(join(textsRoot, dir))).map((file) => `${dir}/${file}`)))
  )
    .flat()
    .sort();

  for (const file of textFiles) {
    if (!packFiles.includes(file)) issues.push(`prompts/ is missing ${file}`);
  }
  for (const file of packFiles) {
    if (!textFiles.includes(file)) issues.push(`docs/prompt-pack/texts/ is missing ${file}`);
  }
  for (const file of textFiles) {
    if (!packFiles.includes(file)) continue;
    if ((await text(join(packRoot, file))) !== (await text(join(textsRoot, file)))) {
      issues.push(`prompts/${file} differs from docs/prompt-pack/texts/${file}`);
    }
  }

  const rootAgents = join(packRoot, "AGENTS.md");
  if (await Bun.file(rootAgents).exists()) {
    if ((await text(rootAgents)) !== (await text(join(packRoot, "kernel", "AGENTS.md")))) {
      issues.push("prompts/AGENTS.md differs from prompts/kernel/AGENTS.md");
    }
  } else {
    issues.push("prompts/AGENTS.md is missing; it is the standalone entry point");
  }

  const packManifestText = await text(join(packRoot, "PACK.json"));
  const textsManifestText = await text(join(textsRoot, "PACK.json"));
  if (JSON.stringify(JSON.parse(packManifestText)) !== JSON.stringify(JSON.parse(textsManifestText))) {
    issues.push("prompts/PACK.json differs from docs/prompt-pack/texts/PACK.json");
  }
  const manifest = JSON.parse(packManifestText) as {
    version: string;
    requiredTools: string[];
    placeholders: Record<string, string>;
  };
  if (manifest.version !== packManifest.version) issues.push("PACK.json version differs from generated assets");
  if (promptAssets["PACK.json"]) issues.push("PACK.json should not be embedded as a runtime template");

  const runtimeFiles = (
    await Promise.all(runtimeRoots.map(async (dir) => (await walk(dir)).map((file) => join(dir, file))))
  )
    .flat()
    .filter((file) => !file.endsWith("prompt-assets.generated.ts") && !file.endsWith("prompts-embedded.js"));
  const runtimeSource = (await Promise.all(runtimeFiles.map((file) => text(file)))).join("\n");
  for (const tool of manifest.requiredTools) {
    if (tool.startsWith("ultracode_") && !runtimeSource.includes(tool)) {
      issues.push(`Required tool ${tool} is not defined by the runtime source`);
    }
  }

  const placeholders = new Set<string>();
  for (const file of packFiles) {
    for (const match of (await text(join(packRoot, file))).matchAll(/\{\{([A-Za-z_]+)\}\}/g)) {
      placeholders.add(match[1]!);
    }
    const body = await text(join(packRoot, file));
    for (const phrase of banned) {
      if (body.includes(phrase) && !file.includes("kernel/AGENTS.md")) issues.push(`Banned phrase "${phrase}" in ${file}`);
      else if (file.includes("kernel/AGENTS.md") && body.split(phrase).length > 2) {
        issues.push(`Banned phrase "${phrase}" appears more than once in ${file}`);
      }
    }
  }
  for (const name of placeholders) {
    if (!Object.prototype.hasOwnProperty.call(manifest.placeholders, `{{${name}}}`)) {
      issues.push(`Placeholder {{${name}}} is not declared in PACK.json`);
    }
  }

  for (const file of Object.keys(promptAssets)) {
    if (!packFiles.includes(file)) issues.push(`Generated asset ${file} is not in prompts/`);
  }
  for (const file of packFiles) {
    if (promptAssets[file] !== undefined && promptAssets[file] !== (await text(join(packRoot, file)))) {
      issues.push(`Generated asset ${file} is stale; run scripts/generate-prompt-assets.ts`);
    }
  }

  const plugin = (await import("../packages/config/opencode/conversation/prompts-embedded.js")) as {
    embeddedPack: Record<string, string>;
  };
  for (const file of packFiles) {
    if (plugin.embeddedPack[file] !== undefined && plugin.embeddedPack[file] !== (await text(join(packRoot, file)))) {
      issues.push(`Plugin embedded copy ${file} is stale; run scripts/generate-prompt-assets.ts`);
    }
  }

  const inventory = await text(inventoryPath);
  const ids = [...inventory.matchAll(/^\|\s*(P\d{2})\s*\|/gm)].map((match) => match[1]!);
  const unique = new Set(ids);
  if (ids.length !== 57 || unique.size !== 57) issues.push(`INVENTORY.md has ${ids.length} rows and ${unique.size} unique ids, expected 57`);
  for (let index = 1; index <= 57; index++) {
    const id = `P${String(index).padStart(2, "0")}`;
    if (!unique.has(id)) issues.push(`INVENTORY.md is missing ${id}`);
  }
  const referenced = new Set([...inventory.matchAll(/texts\/([A-Za-z0-9_./-]+)/g)].map((match) => match[1]!.replace(/[`|].*$/, "")));
  for (const file of textFiles) {
    if (!referenced.has(file)) issues.push(`INVENTORY.md does not reference texts/${file}`);
  }
  for (const file of referenced) {
    if (!textFiles.includes(file) && file !== "PACK.json") issues.push(`INVENTORY.md references missing texts/${file}`);
  }

  return issues;
}

if (import.meta.main) {
  const issues = await checkPromptPack();
  if (issues.length > 0) {
    for (const issue of issues) console.error(issue);
    process.exitCode = 1;
  } else {
    console.log("Prompt pack checks passed.");
  }
}

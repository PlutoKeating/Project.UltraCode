import { readFileSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import { spawn } from "node:child_process"
import { embeddedPack } from "./prompts-embedded.js"

const cache = new Map()
let embeddedCache = null
let embeddedMtime = -1

export function dataHome() {
  if (process.env.ULTRACODE_HOME) return process.env.ULTRACODE_HOME
  if (process.platform === "win32") {
    return join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "ultracode")
  }
  return join(process.env.XDG_DATA_HOME || join(homedir(), ".local/share"), "ultracode")
}

export function configHome() {
  if (process.env.OPENCODE_CONFIG_DIR) return process.env.OPENCODE_CONFIG_DIR
  if (process.platform === "win32") {
    return join(process.env.LOCALAPPDATA || join(homedir(), "AppData", "Local"), "opencode")
  }
  return join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode")
}

export function promptsRoot() {
  return join(dataHome(), "prompts-src", "prompts")
}

export function overridesRoot() {
  return join(configHome(), "ultracode", "overrides")
}

function mtime(path) {
  try {
    return statSync(path).mtimeMs
  } catch {
    return 0
  }
}

function readCached(path, stamp) {
  const hit = cache.get(path)
  if (hit && hit.stamp === stamp) return hit.text
  const text = readFileSync(path, "utf8")
  cache.set(path, { stamp, text })
  return text
}

function embedded() {
  const path = join(configHome(), "ultracode", "prompts-embedded.json")
  const stamp = mtime(path)
  if (embeddedCache && embeddedMtime === stamp) return embeddedCache
  let installed = null
  if (stamp) {
    try {
      installed = JSON.parse(readFileSync(path, "utf8")).files
    } catch {
      installed = null
    }
  }
  embeddedCache = installed ? { ...embeddedPack, ...installed } : embeddedPack
  embeddedMtime = stamp
  return embeddedCache
}

/** Reads a pack file: user override first, then prompts-src, then the embedded copy. */
export function readPrompt(relative, fallback = "") {
  for (const root of [overridesRoot(), promptsRoot()]) {
    const path = join(root, relative)
    const stamp = mtime(path)
    if (stamp) return readCached(path, stamp).replace(/\r?\n$/, "")
  }
  const files = embedded()
  if (Object.prototype.hasOwnProperty.call(files, relative)) return String(files[relative]).replace(/\r?\n$/, "")
  return fallback
}

export function renderPrompt(relative, values, fallback = "") {
  let text = readPrompt(relative, fallback)
  for (const [key, value] of Object.entries(values || {})) {
    text = text.split("{{" + key + "}}").join(String(value ?? ""))
  }
  return text
}

export function ultracodeBinary() {
  if (process.env.ULTRACODE_BINARY) return process.env.ULTRACODE_BINARY
  const binDir =
    process.env.ULTRACODE_BIN_DIR ||
    (process.platform === "win32" ? join(dataHome(), "bin") : join(homedir(), ".local", "bin"))
  return join(binDir, process.platform === "win32" ? "ultracode.exe" : "ultracode")
}

/** Runs `ultracode prompts ...` and returns its combined output. */
export function runPromptsCommand(args = ["status"]) {
  return new Promise((resolveResult) => {
    let child
    try {
      child = spawn(ultracodeBinary(), ["prompts", ...args], {
        env: process.env,
        stdio: ["ignore", "pipe", "pipe"],
        windowsHide: true,
      })
    } catch (error) {
      resolveResult({ code: 127, output: String(error && error.message ? error.message : error) })
      return
    }
    let output = ""
    child.stdout?.on("data", (chunk) => {
      output += chunk.toString()
    })
    child.stderr?.on("data", (chunk) => {
      output += chunk.toString()
    })
    child.on("error", (error) => {
      resolveResult({ code: 127, output: String(error && error.message ? error.message : error) })
    })
    child.on("close", (code) => {
      resolveResult({ code: code ?? 1, output: output.trim() })
    })
  })
}

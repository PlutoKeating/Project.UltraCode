import { createHash } from "node:crypto"
import { Buffer } from "node:buffer"
import { lstat, open, rename, rm } from "node:fs/promises"

export class SetupError extends Error {
  constructor(code) {
    super(code)
    this.code = code
  }
}

async function size(path) {
  const info = await lstat(path).catch((error) => {
    if (error.code !== "ENOENT") throw error
  })
  if (info && !info.isFile()) throw new SetupError("storage")
  return info?.size ?? 0
}

export async function fileHash(path, signal) {
  signal.throwIfAborted()
  const hash = createHash("sha256")
  const buffer = Buffer.allocUnsafe(1024 * 1024)
  const file = await open(path, "r")
  try {
    while (true) {
      signal.throwIfAborted()
      const { bytesRead } = await file.read(buffer)
      if (!bytesRead) return hash.digest("hex")
      hash.update(buffer.subarray(0, bytesRead))
    }
  } finally {
    await file.close()
  }
}

async function matches(path, asset, signal) {
  return await size(path) === asset.size && await fileHash(path, signal) === asset.sha256
}

// A model can take a long time on a slow connection. Limit inactivity, not
// total duration. Match bytes to their position in the pinned file.
async function transfer(url, path, total, signal, progress, request, resume) {
  const saved = await size(path)
  let offset = resume ? saved : 0
  if (saved) progress(Math.floor(100 * saved / total))
  const idle = new AbortController()
  const timer = setTimeout(() => idle.abort(), 30000)
  const cancel = AbortSignal.any([signal, idle.signal])
  try {
    const response = await request(url, {
      signal: cancel,
      headers: offset ? { Range: "bytes=" + offset + "-" } : {},
    })
    if (response.status === 200) offset = 0
    else if (response.status === 206) {
      if (response.headers.get("content-range") !== "bytes " + offset + "-" + (total - 1) + "/" + total) {
        throw new SetupError("range")
      }
    } else if (response.status === 416) throw new SetupError("range")
    else throw new SetupError("network")
    // A captive portal can return 200 even for a range request.
    const length = response.headers.get("content-length")
    const encoding = response.headers.get("content-encoding")
    if (!response.body || /^text\/html\b/i.test(response.headers.get("content-type") ?? "") ||
        (length !== null && (!encoding || encoding === "identity") && Number(length) !== total - offset)) {
      throw new SetupError("network")
    }
    cancel.throwIfAborted()
    const file = await open(path, "a", 0o600)
    try {
      for await (const chunk of response.body) {
        cancel.throwIfAborted()
        timer.refresh()
        // A server ignoring Range sends the file from byte zero. Keep the
        // prefix even if this connection drops before reaching it again.
        const skip = Math.max(0, saved - offset)
        offset += chunk.length
        if (offset > total) throw new SetupError("checksum")
        if (skip >= chunk.length) continue
        await file.writeFile(chunk.subarray(skip))
        progress(Math.floor(100 * offset / total))
      }
    } finally {
      await file.close()
    }
    if (offset < total) throw new SetupError("network")
  } finally {
    clearTimeout(timer)
    idle.abort()
  }
}

// The setup lock serializes writers. A completed file is never replaced by a
// partial one, even if the terminal is closed during a download or hash pass.
export async function download(asset, target, signal, progress, request = fetch) {
  signal.throwIfAborted()
  if (await matches(target, asset, signal)) return
  const part = target + ".part"
  let resume = true
  for (let i = 0; i < 3; i++) {
    signal.throwIfAborted()
    if (await size(part) >= asset.size) {
      if (await matches(part, asset, signal)) break
      await rm(part)
    }
    try {
      await transfer(asset.urls[i % asset.urls.length], part, asset.size, signal, progress, request, resume)
      signal.throwIfAborted()
      if (await matches(part, asset, signal)) break
      throw new SetupError("checksum")
    } catch (error) {
      signal.throwIfAborted()
      resume = error.code !== "range"
      if (error.code === "checksum") await rm(part, { force: true })
      if (["ENOSPC", "EACCES", "EROFS", "EPERM", "EDQUOT", "storage"].includes(error.code)) throw error
      if (i === 2) throw error.code === "checksum" ? error : new SetupError("network")
    }
  }
  signal.throwIfAborted()
  await rename(part, target)
}

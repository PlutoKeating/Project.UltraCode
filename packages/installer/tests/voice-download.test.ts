import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { sha256 } from "../src/fs";

const { download } = await import(new URL("../../config/opencode/conversation/voice-download.js", import.meta.url).href);
const bytes = "1234567890";
const asset = { urls: ["https://fixture.invalid/1", "https://fixture.invalid/2"], size: bytes.length, sha256: sha256(bytes) };
let dir: string, target: string;

beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), "uc voice "));
  target = join(dir, "data.bin");
});
afterEach(() => rm(dir, { recursive: true, force: true }));

type Request = (url: string, init: RequestInit) => Promise<Response>;
const get = (fetch: Request, signal = new AbortController().signal, progress = (_: number) => {}) =>
  download(asset, target, signal, progress, fetch);

test("a first download is checked before publication and an intact cache works offline", async () => {
  const seen: number[] = [];
  await get(async () => new Response(bytes), undefined, (n) => seen.push(n));
  expect(await readFile(target, "utf8")).toBe(bytes);
  expect(seen.at(-1)).toBe(100);
  await get(async () => { throw new Error("offline"); });
  await writeFile(target, "abcdefghij");
  await get(async () => new Response(bytes));
  expect(await readFile(target, "utf8")).toBe(bytes);
});

test("a partial response continues at the exact byte offset, even after switching source", async () => {
  const requests: unknown[] = [];
  await get(async (url, init) => {
    requests.push([url, new Headers(init.headers).get("Range")]);
    if (requests.length === 1) return new Response(bytes.slice(0, 4));
    return new Response(bytes.slice(4), { status: 206, headers: { "content-range": "bytes 4-9/10" } });
  });
  expect(requests).toEqual([[asset.urls[0], null], [asset.urls[1], "bytes=4-"]]);
  expect(await readFile(target, "utf8")).toBe(bytes);
});

test("an interrupted download can finish from a 200 response even if the server ignores Range", async () => {
  const ac = new AbortController();
  await expect(get(async () => new Response("123"), ac.signal, (progress) => {
    if (progress === 30) ac.abort();
  })).rejects.toThrow();
  await expect(readFile(target)).rejects.toThrow();
  expect(await readFile(target + ".part", "utf8")).toBe("123");
  await get(async (_url, init) => {
    expect(new Headers(init.headers).get("Range")).toBe("bytes=3-");
    return new Response(bytes);
  });
  expect(await readFile(target, "utf8")).toBe(bytes);
});

test("a second interruption on a non-resuming server never rolls back saved progress", async () => {
  for (const headers of [undefined, { "content-length": "10" }]) {
    await writeFile(target + ".part", bytes.slice(0, 7));
    const ranges: (string | null)[] = [];
    const progress: number[] = [];
    await get(async (_url, init) => {
      ranges.push(new Headers(init.headers).get("Range"));
      if (ranges.length === 1) return new Response(bytes.slice(0, 3), { headers });
      if (ranges.length === 2) return new Response(bytes.slice(0, 9), { headers });
      return new Response(bytes.slice(9), { status: 206, headers: { "content-range": "bytes 9-9/10" } });
    }, undefined, (n) => progress.push(n));
    expect(ranges).toEqual(["bytes=7-", "bytes=7-", "bytes=9-"]);
    expect([...new Set(progress)]).toEqual([70, 90, 100]);
    expect(await readFile(target, "utf8")).toBe(bytes);
    await rm(target);
  }
});

test("a login page or short 200 response cannot erase the resume point", async () => {
  await writeFile(target + ".part", "123");
  for (const reply of [
    () => new Response("<html>login</html>", { headers: { "content-type": "text/html; charset=utf-8" } }),
    () => new Response("oops", { headers: { "content-length": "4" } }),
  ]) {
    await expect(get(async () => reply())).rejects.toMatchObject({ code: "network" });
    expect(await readFile(target + ".part", "utf8")).toBe("123");
  }
  await get(async (_url, init) => {
    expect(new Headers(init.headers).get("Range")).toBe("bytes=3-");
    return new Response(bytes.slice(3), { status: 206, headers: { "content-range": "bytes 3-9/10" } });
  });
  expect(await readFile(target, "utf8")).toBe(bytes);
});

test("a broken range response falls back to a full request without losing the partial", async () => {
  for (const status of [416, 206]) {
    await writeFile(target + ".part", "123");
    const ranges: (string | null)[] = [];
    await get(async (_url, init) => {
      ranges.push(new Headers(init.headers).get("Range"));
      if (ranges.length === 1) return new Response(null, { status, headers: { "content-range": "bytes 7-9/10" } });
      if (ranges.length === 2) return new Response("1");
      return new Response(bytes);
    });
    expect(ranges).toEqual(["bytes=3-", null, "bytes=3-"]);
    expect(await readFile(target, "utf8")).toBe(bytes);
    await rm(target);
  }
});

test("checksum mismatches, malformed ranges and excess bytes are never activated and can be retried", async () => {
  for (const response of [
    () => new Response("abcdefghij"),
    () => new Response("4567890", { status: 206, headers: { "content-range": "bytes 2-8/10" } }),
    () => new Response(bytes + "1"),
  ]) {
    await writeFile(target + ".part", "123");
    await expect(get(async () => response())).rejects.toThrow();
    await expect(readFile(target)).rejects.toThrow();
    await get(async () => new Response(bytes));
    expect(await readFile(target, "utf8")).toBe(bytes);
    await rm(target);
  }
});

test("a truncated or corrupt partial cannot poison the next attempt, and a completed partial needs no network", async () => {
  await writeFile(target + ".part", "xxx");
  let count = 0;
  await get(async () => ++count === 1
    ? new Response(bytes.slice(3), { status: 206, headers: { "content-range": "bytes 3-9/10" } })
    : new Response(bytes));
  expect(count).toBe(2);
  await rm(target);
  await writeFile(target + ".part", bytes);
  await get(async () => { throw new Error("offline"); });
  expect(await readFile(target, "utf8")).toBe(bytes);
});

test("offline and cancelled requests cannot leak internal errors or retry after cancellation", async () => {
  await expect(get(async () => { throw new Error("secret url"); })).rejects.toMatchObject({ code: "network" });
  const ac = new AbortController();
  let calls = 0;
  await expect(get(async () => {
    calls++;
    ac.abort();
    throw new Error("network");
  }, ac.signal)).rejects.toThrow();
  expect(calls).toBe(1);
});

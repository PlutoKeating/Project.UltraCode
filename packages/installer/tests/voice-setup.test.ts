import { afterEach, beforeEach, expect, test } from "bun:test";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { join, dirname } from "node:path";
import { tmpdir } from "node:os";
import { sha256 } from "../src/fs";

const { nativeArch, setupLocal, voiceAssets } = await import(new URL("../../config/opencode/conversation/voice-setup.js", import.meta.url).href);
// A ZIP with two plain text entries. The tests exercise the platform's real
// extractor without downloading or running an engine.
const zip = Buffer.from("UEsDBBQAAAAAAAAAIVhFQmETCwAAAAsAAAALAAAAd2hpc3Blci1jbGlmYWtlIGJpbmFyeVBLAwQUAAAAAAAAACFYSgns+QwAAAAMAAAABwAAAGxpYnJhcnlmYWtlIGJhY2tlbmRQSwECFAMUAAAAAAAAACFYRUJhEwsAAAALAAAACwAAAAAAAAAAAAAAgAEAAAAAd2hpc3Blci1jbGlQSwECFAMUAAAAAAAAACFYSgns+QwAAAAMAAAABwAAAAAAAAAAAAAAgAE0AAAAbGlicmFyeVBLBQYAAAAAAgACAG4AAABlAAAAAAA=", "base64");
const weights = "model fixture";
const engine = {
  urls: ["https://fixture.invalid/engine"], size: zip.length, sha256: sha256(zip),
  files: sha256("library " + sha256("fake backend") + "\nwhisper-cli " + sha256("fake binary") + "\n"),
};
const model = { urls: ["https://fixture.invalid/model"], name: "example.bin", size: weights.length, sha256: sha256(weights) };
let root: string;
beforeEach(async () => { root = await mkdtemp(join(tmpdir(), "uc voice ")); });
afterEach(() => rm(root, { force: true, recursive: true }));

function fixture() {
  const requests: string[] = [], steps: string[] = [], workers: AbortSignal[] = [];
  const controller = new AbortController();
  const runtime = {
    root, assets: { engine, model, executable: "whisper-cli" },
    async devices() { steps.push("detect"); },
    async fetch(url: string) {
      requests.push(url);
      return new Response(url === engine.urls[0] ? zip : weights);
    },
    async compatible(path: string) { return (await readFile(path, "utf8")) === "fake binary"; },
    async prepare(selection: any, signal: AbortSignal, notify: (device: string, name?: string) => void) {
      expect(await readFile(selection.file, "utf8")).toBe(weights);
      workers.push(signal);
      notify("Vulkan1", "test GPU");
      return async (audio: { mime: string; data: string }) => {
        expect(audio.mime).toBe("audio/wav");
        const wav = Buffer.from(audio.data, "base64");
        expect(wav.toString("ascii", 0, 4)).toBe("RIFF");
        expect(wav.readUInt32LE(24)).toBe(16000);
        expect(wav.readUInt32LE(40)).toBe(wav.length - 44);
        expect(wav.length).toBe(44 + 16000 * 1.6 * 2);
        expect(wav.subarray(44).every((sample) => sample === 0)).toBe(true);
        return "discarded";
      };
    },
  };
  const start = (overrides = {}) => setupLocal(controller.signal, (step: string) => steps.push(step), { ...runtime, ...overrides });
  return { start, controller, requests, steps, workers, runtime };
}

test("an x64 terminal under translation can start a native ARM decoder", () => {
  for (const stdout of ["1\n0\n", "0\n1\n", "1\n"]) {
    const arch = nativeArch("darwin", "x64", {}, () => ({ stdout }));
    expect(voiceAssets("darwin", arch).engine.backend).toBe("Metal");
  }
  for (const stdout of ["0\n0\n", "", null]) {
    expect(nativeArch("darwin", "x64", {}, () => ({ stdout }))).toBe("x64");
  }
  const env = { PROCESSOR_ARCHITECTURE: "AMD64", PROCESSOR_ARCHITEW6432: "ARM64" };
  expect(nativeArch("win32", "x64", env)).toBe("arm64");
  expect(nativeArch("linux", "x64", env)).toBe("x64");
  expect(nativeArch("win32", "x64", { PROCESSOR_ARCHITECTURE: "AMD64" })).toBe("x64");
});

test("all installer platforms have pinned engine and multilingual weights; GPU builds cover major backends", () => {
  for (const platform of ["linux", "win32", "darwin"]) {
    for (const arch of ["x64", "arm64"]) {
      const { engine, executable, model } = voiceAssets(platform, arch);
      expect(executable).toBe(platform === "win32" ? "whisper-cli.exe" : "whisper-cli");
      for (const asset of [engine, engine.fallback, model].filter(Boolean)) {
        expect(asset.sha256).toMatch(/^[0-9a-f]{64}$/);
        expect(asset.size).toBeGreaterThan(1_000_000);
        expect(asset.urls.every((url: string) => url.startsWith("https://") && !url.includes("/latest/"))).toBe(true);
      }
      expect(model.name).toBe("ggml-large-v3-turbo-q5_0.bin");
    }
  }
  expect(voiceAssets("linux", "x64").engine.backend).toBe("Vulkan");
  expect(voiceAssets("win32", "x64").engine.backend).toBe("Vulkan");
  expect(voiceAssets("win32", "arm64").engine.backend).toBe("OpenCL");
  expect(voiceAssets("darwin", "arm64").engine.backend).toBe("Metal");
  expect(() => voiceAssets("freebsd", "arm64")).toThrow("unsupported");
});

test("an empty home prepares engine and model, releases the probe and reuses the checked cache offline", async () => {
  const t = fixture();
  const result = await t.start();
  expect(t.requests).toEqual([engine.urls[0]!, model.urls[0]!]);
  expect(t.steps[0]).toBe("devices");
  expect(t.steps.slice(-2)).toEqual(["verify", "warm"]);
  expect(t.workers[0]?.aborted).toBe(true);
  expect(result).toMatchObject({ selection: { kind: "local", allowCPU: true, managed: true }, device: "test GPU" });
  expect(await t.start({ fetch: () => { throw new Error("offline"); } })).toEqual(result);
  await writeFile(join(dirname(result.selection.binary), "library"), "tampered backend");
  expect(await t.start()).toEqual(result);
  expect(t.requests).toEqual([engine.urls[0]!, model.urls[0]!, engine.urls[0]!]);
});

test("setup warms a GPU before reporting ready, and cancellation releases the worker and lock", async () => {
  const t = fixture();
  const began = Promise.withResolvers<void>();
  const pending = t.start({ prepare: async (_config: unknown, signal: AbortSignal, notify: (id: string) => void) => {
    notify("Vulkan0");
    return async () => {
      began.resolve();
      await new Promise<void>((resolve) => signal.addEventListener("abort", () => resolve(), { once: true }));
    };
  } });
  const winner = await Promise.race([began.promise.then(() => "warming"), pending.then(() => "ready")]);
  expect(winner).toBe("warming");
  t.controller.abort();
  await expect(pending).rejects.toThrow();
  expect((await fixture().start()).device).toBe("test GPU");
});

test("CPU fallback does not run an extra inference and a failed GPU warm-up cannot be saved", async () => {
  const t = fixture();
  const prepare = (device: string) => async (_config: unknown, _signal: AbortSignal, notify: (id: string) => void) => {
    notify(device);
    return async () => { throw new Error("failed decode"); };
  };
  expect((await t.start({ prepare: prepare("CPU") })).device).toBe("CPU");
  expect(t.steps.at(-1)).toBe("verify");
  await expect(t.start({ prepare: prepare("Vulkan0") })).rejects.toThrow("failed decode");
});

test("unexpected extracted libraries and corrupt archives are rejected before executing anything", async () => {
  const t = fixture();
  let executed = false;
  const compatible = async () => { executed = true; return true; };
  await expect(t.start({ compatible, extract: async (_zip: string, work: string) => {
    await writeFile(join(work, "unexpected.dll"), "wrong");
  } })).rejects.toMatchObject({ code: "checksum" });
  expect(executed).toBe(false);
  expect((await readdir(root)).some((name) => name.startsWith(".unpack-"))).toBe(false);
  await expect(t.start({ compatible, assets: { ...t.runtime.assets, engine: { ...engine, sha256: "0".repeat(64) } } })).rejects.toMatchObject({ code: "checksum" });
  expect(executed).toBe(false);
  expect(t.requests).not.toContain(model.urls[0]!);
});

test("incompatible engines stop before model download, and a failed probe is never reported ready", async () => {
  const t = fixture();
  await expect(t.start({ compatible: async () => false })).rejects.toMatchObject({ code: "engine" });
  expect(t.requests).toEqual(engine.urls);
  await expect(t.start({ prepare: async () => {} })).rejects.toMatchObject({ code: "engine" });
  expect((await t.start()).device).toBe("test GPU");
});

test("independent terminals cannot race a shared partial download, and cancellation releases the lock", async () => {
  const first = fixture(), second = fixture();
  const begun = Promise.withResolvers<void>();
  const pause = Promise.withResolvers<void>();
  const downloading = first.start({ devices: async () => { begun.resolve(); await pause.promise; } });
  await begun.promise;
  await expect(second.start()).rejects.toMatchObject({ code: "SQLITE_BUSY" });
  first.controller.abort();
  pause.resolve();
  await expect(downloading).rejects.toThrow();
  expect(first.requests).toEqual([]);
  expect((await second.start()).device).toBe("test GPU");
});

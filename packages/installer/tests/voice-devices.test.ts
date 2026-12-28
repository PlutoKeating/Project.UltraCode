import { expect, test } from "bun:test";

const file = new URL("../../config/opencode/conversation/voice-devices.js", import.meta.url);
const { deviceEnvironment, inspectDevice } = await import(file.href);

const vk = `Devices:
GPU0:
  deviceType = PHYSICAL_DEVICE_TYPE_INTEGRATED_GPU
  deviceName = Intel(R) Graphics
GPU1:
  deviceType = PHYSICAL_DEVICE_TYPE_DISCRETE_GPU
  deviceName = NVIDIA A
GPU2:
  deviceType = PHYSICAL_DEVICE_TYPE_CPU
  deviceName = llvmpipe
GPU3:
  deviceType = PHYSICAL_DEVICE_TYPE_DISCRETE_GPU
  deviceName = NVIDIA B`;
const nv = "GPU-aaaa, NVIDIA A, 768\nGPU-bbbb, NVIDIA B, 8192\n";
const log = (label: string, type = 1, index = 0) => `whisper_init_with_params_no_state: use gpu = 1
whisper_init_with_params_no_state: devices    = 3
whisper_model_load:       ${label} total size =    77.11 MB
whisper_backend_init_gpu: found GPU device ${index}: ${label} (type: ${type}, cnt: ${index})
whisper_backend_init_gpu: using ${label} backend
whisper_init_state: compute buffer (decode) = 96.83 MB
`;

test("dedicated VRAM is preferred over unified memory and the CPU software Vulkan adapter is excluded", () => {
  const env = deviceEnvironment(vk, nv, {});
  expect(env.GGML_VK_VISIBLE_DEVICES).toBe("3,1,0");
  expect(env.CUDA_VISIBLE_DEVICES).toBe("GPU-bbbb,GPU-aaaa");
  expect(deviceEnvironment(vk, "", {}).GGML_VK_VISIBLE_DEVICES).toBe("1,3,0");
  const prior = { GGML_VK_VISIBLE_DEVICES: "0", CUDA_VISIBLE_DEVICES: "1" };
  expect(deviceEnvironment(vk, nv, prior)).toEqual(prior);
  expect(deviceEnvironment("", "", {})).toEqual({});
});

test("CUDA, ROCm, Vulkan, and Metal require matching GPU allocation plus completed decoder initialization", () => {
  for (const label of ["CUDA0", "ROCm0", "Vulkan0", "MTL0", "Metal"]) {
    const evidence = log(label).replace("MTL0 total", "MTL0_Private total");
    expect(inspectDevice(evidence, 0).device).toBe(label);
    expect(inspectDevice(evidence, 1).device).toBeUndefined();
    expect(inspectDevice(evidence.replace("77.11", "0.0"), 0).device).toBeUndefined();
    expect(inspectDevice(evidence.replace("77.11", "0.0").replace(" total", "other total"), 0).device).toBeUndefined();
    expect(inspectDevice(evidence.split("whisper_init_state")[0], 0).device).toBeUndefined();
    expect(inspectDevice(evidence + "whisper_backend_init_gpu: failed to initialize " + label + " backend\n", 0).device).toBeUndefined();
  }
  expect(inspectDevice(log("Vulkan1", 2, 1), 1)).toMatchObject({ device: "Vulkan1", integrated: true });
});

test("Adreno reports an OpenCL buffer on GPUOpenCL, while a CPU allocation remains ineligible", () => {
  const opencl = log("GPUOpenCL", 2).replace("GPUOpenCL total", "OpenCL total");
  expect(inspectDevice(opencl, 0)).toMatchObject({ device: "GPUOpenCL", integrated: true });
  expect(inspectDevice(opencl.replace("OpenCL total", "CPU total"), 0).device).toBeUndefined();
});

test("unverified, software and CPU paths never pass for GPU, explicit CPU requires --no-gpu", () => {
  const cpu = `whisper_init_with_params_no_state: use gpu = 0
whisper_model_load: CPU total size = 75.44 MB
whisper_backend_init_gpu: no GPU found
whisper_init_state: compute buffer (decode) = 22.50 MB
`;
  expect(inspectDevice(cpu, 0).device).toBeUndefined();
  expect(inspectDevice(cpu, null).device).toBe("CPU");
  expect(inspectDevice(log("Vulkan0"), null).device).toBeUndefined();
  expect(inspectDevice(log("CPU", 0), 0).device).toBeUndefined();
  expect(inspectDevice("ggml_vulkan: 0 = llvmpipe (LLVM) | uma: 0 |\n" + log("Vulkan0"), 0).device).toBeUndefined();
});

test("runtime GPU discovery can promote a later discrete adapter even without vulkaninfo", () => {
  const mixed = "ggml_vulkan: 0 = Intel Graphics | uma: 1 | rebar: 1\nggml_vulkan: 1 = NVIDIA RTX | uma: 0 | rebar: 1\n";
  expect(inspectDevice(mixed + log("Vulkan0", 2), 0)).toMatchObject({ order: [1, 0], count: 2, integrated: true });
  expect(inspectDevice(mixed + log("Vulkan1", 1, 1), 1).device).toBe("Vulkan1");
});

test("same-model GPUs use Vulkan device UUIDs to distinguish free VRAM instead of matching the first name", () => {
  const adapters = `GPU0:
  deviceType = PHYSICAL_DEVICE_TYPE_DISCRETE_GPU
  deviceName = NVIDIA RTX 6000
  deviceUUID = 12345678-1111-1111-aaaa-bbbbbbbbbbbb
GPU1:
  deviceType = PHYSICAL_DEVICE_TYPE_DISCRETE_GPU
  deviceName = NVIDIA RTX 6000
  deviceUUID = 12345678-2222-2222-AAAA-BBBBBBBBBBBB`;
  const cards = "GPU-12345678-1111-1111-aaaa-bbbbbbbbbbbb, NVIDIA RTX 6000, 1024\n" +
    "GPU-12345678-2222-2222-aaaa-bbbbbbbbbbbb, NVIDIA RTX 6000, 16384\n";
  expect(deviceEnvironment(adapters, cards, {}).GGML_VK_VISIBLE_DEVICES).toBe("1,0");
  expect(deviceEnvironment(adapters.replace(/deviceUUID = .+/g, ""), cards, {}).GGML_VK_VISIBLE_DEVICES).toBe("0,1");
});

test("a complete Vulkan inventory schedules all discrete cards before integrated and ignores software", () => {
  const inventory = ["Intel Graphics | uma: 1", "AMD | uma: 0", "llvmpipe | uma: 0", "NVIDIA | uma: 0"]
    .map((name, index) => "ggml_vulkan: " + index + " = " + name + " | rebar: 1\n").join("");
  expect(inspectDevice(inventory + "whisper_init_with_params_no_state: devices = 5\n", 0).order).toEqual([1, 3, 0]);
  expect(inspectDevice(inventory + "whisper_init_with_params_no_state: devices = 6\n", 0).order).toBeUndefined();
});

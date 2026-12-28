// whisper.cpp --device uses ggml's GPU ordinal. Never pass it a PCI or OS index.
// Order each backend's visibility list and leave existing user masks intact.
export function deviceEnvironment(vulkan, nvidia, masks) {
  const env = { ...masks }
  const cards = Array.from(nvidia.matchAll(/^(GPU-[\da-f-]+),\s*(.+?),\s*(\d+)\s*$/gim),
    ([, id, name, free]) => ({ id, name, free: Number(free) }))
  cards.sort((a, b) => b.free - a.free)
  if (cards.length > 1 && env.CUDA_VISIBLE_DEVICES === undefined) {
    env.CUDA_VISIBLE_DEVICES = cards.map((card) => card.id).join(",")
  }

  const adapters = []
  for (const section of vulkan.split(/^GPU(?=\d+:)/m)) {
    const index = section.match(/^(\d+):/)?.[1]
    const type = section.match(/deviceType\s*=\s*(?:VK_)?PHYSICAL_DEVICE_TYPE_(DISCRETE|INTEGRATED)_GPU/)?.[1]
    const name = section.match(/deviceName\s*=\s*(.+)/)?.[1].trim()
    if (!index || !type || !name || software.test(name)) continue
    const uuid = section.match(/deviceUUID\s*=\s*([\da-f-]+)/i)?.[1].toLowerCase()
    const same = cards.filter((card) => card.name === name)
    const card = cards.find((card) => card.id.slice(4).toLowerCase() === uuid) ??
      (same.length === 1 ? same[0] : undefined)
    const free = card?.free ?? 0
    adapters.push({ index, integrated: type === "INTEGRATED", free })
  }
  if (adapters.length && env.GGML_VK_VISIBLE_DEVICES === undefined) {
    adapters.sort((a, b) => Number(a.integrated) - Number(b.integrated) || b.free - a.free)
    env.GGML_VK_VISIBLE_DEVICES = adapters.map((adapter) => adapter.index).join(",")
  }
  return env
}

const software = /llvmpipe|lavapipe|swiftshader|softpipe|microsoft basic render/i

// whisper.cpp 1.9.6 announces "using ... backend" BEFORE initialization.
// Confirm allocation on that same device and wait for the final decoder buffer.
export function inspectDevice(log, index) {
  const vulkan = Array.from(log.matchAll(/^ggml_vulkan: (\d+) = (.+?) \| uma: ([01])/gm),
    ([, ordinal, name, uma]) => ({ ordinal: Number(ordinal), name, integrated: uma === "1" }))
  const devices = Number(log.match(/^whisper_init_with_params_no_state: devices\s*=\s*(\d+)/m)?.[1] ?? 1)
  const count = Math.max(0, devices - 1) // upper bound includes possible CPU accelerators
  const result = { count }
  // Only equate Vulkan and ggml ordinals if every device can be accounted for.
  if (vulkan.length === count && vulkan.every((item, i) => item.ordinal === i)) {
    result.order = vulkan.filter((item) => !software.test(item.name))
      .sort((a, b) => Number(a.integrated) - Number(b.integrated))
      .map((item) => item.ordinal)
  }
  if (!/^whisper_init_state: compute buffer \(decode\)\s*=/m.test(log)) return result
  if (index === null) {
    if (/^whisper_init_with_params_no_state: use gpu\s*=\s*0\s*$/m.test(log)) result.device = "CPU"
    return result
  }
  if (/^whisper_backend_init_gpu: (?:no GPU found|failed to initialize)/m.test(log)) return result
  const used = log.match(/^whisper_backend_init_gpu: using (\S+) backend/m)?.[1]
  if (!used || software.test(used)) return result
  const found = Array.from(log.matchAll(/^whisper_backend_init_gpu: found GPU device \d+: (\S+) \(type: ([12]), cnt: (\d+)\)/gm))
    .find(([, name, , ordinal]) => name === used && Number(ordinal) === index)
  if (!found) return result
  const vk = vulkan.find((adapter) => used === "Vulkan" + adapter.ordinal)
  if (vk && software.test(vk.name)) return result
  const allocated = Array.from(log.matchAll(/^whisper_model_load:\s+(\S+) total size\s*=\s*([\d.]+) MB/gm))
  // The Adreno OpenCL device and its weight buffer have different ggml names.
  const backend = used === "GPUOpenCL" ? "OpenCL" : used
  if (!allocated.some(([, buffer, size]) => (buffer === backend || buffer.startsWith(backend + "_")) && Number(size) > 0)) {
    return result
  }
  result.integrated = found[2] === "2" || !!vk?.integrated
  result.device = used
  result.name = vk?.name
  return result
}

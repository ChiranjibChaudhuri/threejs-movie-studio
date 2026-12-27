// Ask for a preference at launch, then verify the actual context. Hardware inventory alone
// cannot establish which adapter a particular canvas or compute device is using.
export function gpuPolicy(mode, hasNvidia = false) {
  if (!['auto', 'default', 'nvidia', 'software'].includes(mode))
    throw Error('Use --gpu auto, nvidia, default or software');
  const high = mode === 'auto' || mode === 'nvidia';
  return {
    mode,
    requireNvidia: mode === 'nvidia' || (mode === 'auto' && hasNvidia),
    powerPreference: high ? 'high-performance' : undefined,
    args:
      mode === 'software'
        ? ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader']
        : high
          ? ['--force-high-performance-gpu']
          : [],
  };
}

export function webglIdentity(gl) {
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  const renderer = String(gl.getParameter(ext?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  const vendor = /swiftshader|llvmpipe|software|warp/i.test(renderer)
    ? 'software'
    : /nvidia/i.test(renderer)
      ? 'nvidia'
      : /intel/i.test(renderer)
        ? 'intel'
        : /radeon|amd/i.test(renderer)
          ? 'amd'
          : /apple/i.test(renderer)
            ? 'apple'
            : 'unknown';
  return { api: 'WebGL2', vendor, renderer };
}
// Negotiate limits before the device is created. A higher ceiling allocates no buffers.
export function traceLimits({ maxStorageBufferBindingSize, maxBufferSize }) {
  const cap = 512 * 1024 * 1024;
  if (![maxStorageBufferBindingSize, maxBufferSize].every((v) => Number.isSafeInteger(v) && v > 0))
    return {};
  const max = Math.min(cap, maxBufferSize);
  return {
    maxBufferSize: max,
    maxStorageBufferBindingSize: Math.min(max, maxStorageBufferBindingSize),
  };
}
export function webgpuIdentity(info) {
  return {
    api: 'WebGPU',
    vendor: info?.vendor?.toLowerCase() || 'unknown',
    architecture: info?.architecture || '',
    description: info?.description || '',
    fallback: info?.isFallbackAdapter ?? false,
  };
}
export function verifyGpu(actual, policy) {
  if (policy.requireNvidia && (actual.vendor !== 'nvidia' || actual.fallback))
    throw Error(
      actual.api +
        ' selected ' +
        (actual.renderer || actual.vendor) +
        '. NVIDIA required. Use npm run gpu and start the studio-managed browser. Use --gpu default only if a system-selected GPU is intended.',
    );
  if (policy.mode === 'software' && actual.vendor !== 'software')
    throw Error('Software rendering requested but got ' + actual.renderer);
  return actual;
}

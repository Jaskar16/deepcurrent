// Headless Chromium draws WebGL in software unless told to use the graphics card; the dot effects would
// then count as "too slow" and switch themselves off.
export const GPU_ARGS =
  process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11', '--ignore-gpu-blocklist'] : [];

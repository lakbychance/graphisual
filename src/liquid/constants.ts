/**
 * Where this device's answer to "can Liquid draw here?" is kept (`"1"` or `"0"`, see `support.ts`):
 * the page's head reads it before anything else runs (`liquidHeadPlugin`, given it by vite.config.ts).
 */
export const LIQUID_GPU_KEY = 'LiquidWebGPU';

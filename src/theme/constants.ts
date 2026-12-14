/**
 * Theme-related constants.
 * Uses `as const` for string literal preservation (needed for DOM data-theme attribute).
 */

export const THEME = {
  SYSTEM: 'system',
  LIGHT: 'light',
  DARK: 'dark',
  BLUEPRINT: 'blueprint',
  /** Dark only, with real glass toolbars. Only in builds with `__LIQUID_THEME__` (see vite.config.ts). */
  LIQUID: 'liquid',
} as const;

export type Theme = typeof THEME[keyof typeof THEME];

/** Resolved theme values (excludes 'system') */
export type ResolvedTheme = typeof THEME.LIGHT | typeof THEME.DARK | typeof THEME.BLUEPRINT | typeof THEME.LIQUID;

/**
 * Where this device's answer to "can Liquid draw here?" is kept (`"1"` or `"0"`, see
 * `theme/liquidSupport.ts`): the page's head reads it before anything else runs (`liquidHeadPlugin`).
 */
export const LIQUID_GPU_KEY = 'LiquidWebGPU';

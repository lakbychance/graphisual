/**
 * Theme-related constants.
 * Uses `as const` for string literal preservation (needed for DOM data-theme attribute).
 * A theme with needs beyond its tokens declares them on its entry in the theme list (`needs.ts`).
 */

export const THEME = {
  SYSTEM: 'system',
  LIGHT: 'light',
  DARK: 'dark',
  BLUEPRINT: 'blueprint',
  LIQUID: 'liquid',
} as const;

export type Theme = typeof THEME[keyof typeof THEME];

/** Resolved theme values (excludes 'system') */
export type ResolvedTheme = Exclude<Theme, typeof THEME.SYSTEM>;

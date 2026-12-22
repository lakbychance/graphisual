import { useLayoutEffect, useSyncExternalStore } from "react";
import { useSettingsStore } from "../store/settingsStore";
import { THEME, type ResolvedTheme } from "./constants";
import { invalidateCSSVarCache, nodeGlass, watchCSSVars, type NodeGlass } from "./css-variables";
import { supportOf } from "./needs";

const SYSTEM_DARK_QUERY = "(prefers-color-scheme: dark)";

// Constructed once and reused: getSnapshot runs on every render, so we must
// not build a fresh MediaQueryList each call.
const systemDarkQuery =
  typeof window !== "undefined" ? window.matchMedia(SYSTEM_DARK_QUERY) : null;

/** Subscribe to OS light/dark changes (for useSyncExternalStore). */
function subscribeSystemPref(onChange: () => void): () => void {
  if (!systemDarkQuery) return () => { };
  systemDarkQuery.addEventListener("change", onChange);
  return () => systemDarkQuery.removeEventListener("change", onChange);
}

/** The current OS colour preference, expressed as a resolved theme. */
function getSystemTheme(): ResolvedTheme {
  return systemDarkQuery?.matches ? THEME.DARK : THEME.LIGHT;
}

/**
 * Resolve the active theme, expanding 'system' to the live OS preference.
 *
 * Reactive by design: `useSyncExternalStore` re-renders consumers when the OS
 * flips light/dark while the user is on 'system', so the applied theme follows
 * the OS live.
 */
export function useResolvedTheme() {
  const theme = useSettingsStore((state) => state.theme);

  // When theme !== 'system' this value is unused, but the subscription is cheap
  // and keeping the hook call unconditional satisfies the rules of hooks.
  const systemTheme = useSyncExternalStore(
    subscribeSystemPref,
    getSystemTheme,
    () => THEME.LIGHT, // server/no-window fallback (SPA never hits this)
  );

  // A theme with a device check (`needs.ts`) shows the default theme until this visit knows it can
  // be shown here (or an earlier one did).
  const support = supportOf(theme);
  const shown = useSyncExternalStore(support.watch, support.showable, () => false);

  const resolvedTheme: ResolvedTheme =
    theme === THEME.SYSTEM || !shown ? systemTheme : (theme as ResolvedTheme);

  return { theme: resolvedTheme };
}

/**
 * Apply the resolved theme to the document. Call once, in App.tsx.
 *
 * Sets `data-theme` on <html> (the single switch that activates the matching
 * token block in tokens.css) and invalidates the CSS-var cache so JS render
 * paths (Canvas 2D) re-read fresh values. useLayoutEffect ensures the
 * attribute is set before paint. User-preference persistence is handled by
 * settingsStore's zustand persist middleware.
 */
export function useApplyTheme(): void {
  const { theme } = useResolvedTheme();

  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
    invalidateCSSVarCache();
  }, [theme]);

  // A theme's tokens may answer the device's display settings (tokens.css): read them again when those change.
  useLayoutEffect(() => {
    const queries = DISPLAY_SETTINGS.map((query) => window.matchMedia(query));
    for (const query of queries) query.addEventListener("change", invalidateCSSVarCache);
    return () => { for (const query of queries) query.removeEventListener("change", invalidateCSSVarCache); };
  }, []);
}

/** The device's display settings a theme's tokens may answer. */
const DISPLAY_SETTINGS = ["(prefers-contrast: more)", "(prefers-reduced-transparency: reduce)"];

/** The theme's glass nodes (`nodeGlass`), or null: follows the theme's colours as they are read again. */
export function useNodeGlass(): NodeGlass | null {
  return useSyncExternalStore(watchCSSVars, nodeGlass, () => null);
}

/**
 * A theme's optional needs, and how the theme engine meets them for any theme that declares them.
 *
 * A theme is a token list (`tokens.css`); most need nothing more. One may also declare, on its entry
 * in the theme list (`src/themes.ts`, the one place that registers them):
 * - `support`: a device check, "can this theme be shown here?". Settings offers the theme once this
 *   visit's answer is yes (and always while it is the current theme); a saved one shows when the
 *   theme's own check says it can be shown now, and the default theme shows instead until then.
 * - `part`: an extra part, a lazily loaded chunk the theme shows with. The board waits for it, may
 *   take what it puts in the controls' socket (ui-sdk's `GlassContext`), and renders its `Part`
 *   beside the board (which may bring its own notifications, `takeToasts` in `utils/toast.ts`).
 * - `open`, `enter`, `leave`: how the page opens with the theme saved, how it is put on the page
 *   when chosen, and word that another theme was chosen (a theme that holds the page while its part
 *   draws needs to know).
 * - `leftOut`: the theme is not in this build; a saved one opens as the theme named here.
 * Nothing here knows which theme declares what, or how any of them draws.
 */
import type { ComponentType } from "react";
import type { GlassKit } from "@/components/ui-sdk/glass";
import type { Theme } from "./constants";

/** A device check: whether a theme can be shown here. */
export interface ThemeSupport {
  /** This visit's answer: null until known. The theme is offered in Settings once it is true. */
  known: () => boolean | null;
  /** Whether a saved theme is shown now (otherwise the default theme stands in for it). */
  showable: () => boolean;
  /** Hear each change of the answer. */
  watch: (listener: () => void) => () => void;
}

/** What a theme's extra part brings. */
export interface ThemePart {
  /** Rendered beside the board while the theme is on. */
  Part: ComponentType;
  /** What the part puts in the controls' socket while the theme is on (null: nothing). */
  socket: GlassKit | null;
}

/** The part as it stands: not asked for yet, on its way, here, or not to be had. */
export type ThemePartState = { state: "idle" | "loading" | "failed"; part: null } | { state: "ready"; part: ThemePart };

export interface ThemeNeeds {
  support?: ThemeSupport;
  /** The theme's part (for `useSyncExternalStore`): the board waits while it is `loading`. */
  part?: { get: () => ThemePartState; watch: (listener: () => void) => () => void };
  /**
   * The page opens (`board`: it shows the board; `saved`: with this theme saved). `fallback` shows
   * the default theme instead, if this theme is still the one saved.
   */
  open?: (board: boolean, saved: boolean, fallback: () => void) => void;
  /** The theme was chosen: `apply` puts it on the page. */
  enter?: (apply: () => void) => void;
  /** Another theme was chosen. */
  leave?: () => void;
  /** Not in this build: a saved one opens as this theme. */
  leftOut?: Theme;
}

/** A theme in the theme list: its menu entry (none for a theme left out of the build) and its needs. */
export type ThemeEntry = ThemeNeeds & { value: Theme; label?: string; icon?: ComponentType<{ "aria-hidden"?: boolean | "true" }> };

let entries: readonly ThemeEntry[] = [];
const needsOf = (theme: Theme): ThemeNeeds | undefined => entries.find((entry) => entry.value === theme);

/** The theme list (Settings menu order), with each theme's needs: given once, by `src/themes.ts`. */
export function declareThemes(list: readonly ThemeEntry[]) {
  entries = list;
}
export const themeList = () => entries;

/** What a saved theme opens as: itself, or the theme standing in for one this build leaves out. */
export const savedThemeIn = (theme: Theme): Theme => needsOf(theme)?.leftOut ?? theme;

const ALWAYS: ThemeSupport = { known: () => true, showable: () => true, watch: () => () => {} };
/** A theme's device check (one that has none can always be shown). */
export const supportOf = (theme: Theme): ThemeSupport => needsOf(theme)?.support ?? ALWAYS;

/** Hear each change of any declared device check's answer. */
export function watchSupport(listener: () => void) {
  const stops = entries.map((entry) => entry.support?.watch(listener));
  return () => stops.forEach((stop) => stop?.());
}

let offeredNow: { key: string; list: readonly ThemeEntry[] } = { key: "", list: [] };
/**
 * The themes Settings offers while `current` is saved: those this build has, known to show here
 * (the current theme always is). The same list while nothing changes (for `useSyncExternalStore`,
 * with `watchSupport`).
 */
export function offeredThemes(current: Theme): readonly ThemeEntry[] {
  const key = `${current}|${entries.map((entry) => entry.support?.known() ?? "").join()}`;
  if (offeredNow.key !== key) {
    const list = entries.filter((entry) => !!entry.label && (entry.value === current || (entry.support?.known() ?? true) === true));
    offeredNow = { key, list };
  }
  return offeredNow.list;
}

const IDLE: ThemePartState = { state: "idle", part: null };
const NO_PART: NonNullable<ThemeNeeds["part"]> = { get: () => IDLE, watch: () => () => {} };
/** A theme's part, as it stands (idle for a theme without one). */
export const partOf = (theme: Theme) => needsOf(theme)?.part ?? NO_PART;

/**
 * The page opens with `current()` saved: each theme with needs hears it (`open`), and a saved theme
 * found unable to show here gives way to the default theme (`toDefault`).
 */
export function openThemes(board: boolean, current: () => Theme, toDefault: () => void) {
  const saved = current();
  for (const entry of entries) {
    const fallback = () => current() === entry.value && toDefault();
    const support = entry.support;
    support?.watch(() => support.known() === false && fallback());
    entry.open?.(board, saved === entry.value, fallback);
  }
}

/** A theme was chosen: `apply` puts it on the page, at once or when the theme says (`enter`). */
export function enterTheme(theme: Theme, apply: () => void) {
  for (const entry of entries) if (entry.value !== theme) entry.leave?.();
  const enter = needsOf(theme)?.enter;
  if (enter) enter(apply);
  else apply();
}

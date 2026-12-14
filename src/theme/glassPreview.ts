/**
 * Liquid's preview switches, for the owner to try on a real phone: "New graphics" (the glass drawn
 * with WebGPU, `glassrenderer` in `components/liquid-glass/lane/lane.ts`) and the "Smoothness meter"
 * (the frame-rate readout). Both live in Liquid's Settings menu, off by default, remembered in this
 * browser. Only in builds with `__LIQUID_THEME__` (the dev server and Vercel previews): every caller
 * asks that first, so a production build keeps none of this.
 *
 * Also what the glass's worker says it actually draws with (`glassRenderer`), in plain words for the
 * menu, and the hook that starts the glass afresh with the other drawing (`restartGlass`).
 */

import { GPU_FAILED_KEY, PREVIEW_KEY } from "./glassPreviewKeys";

export { GPU_FAILED_KEY, PREVIEW_KEY };

export type GlassPreview = { newGraphics: boolean; meter: boolean };

function read(): GlassPreview {
  try {
    const saved = JSON.parse(localStorage.getItem(PREVIEW_KEY) ?? "null") as Partial<GlassPreview> | null;
    return { newGraphics: saved?.newGraphics === true, meter: saved?.meter === true };
  } catch {
    return { newGraphics: false, meter: false };
  }
}

let prefs: GlassPreview | null = null;
const listeners = new Set<() => void>();
const tell = () => {
  listeners.forEach((listener) => listener());
};
export const glassPreview = (): GlassPreview => (prefs ??= read());
export function watchGlassPreview(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export function setGlassPreview(next: Partial<GlassPreview>) {
  prefs = { ...glassPreview(), ...next };
  try {
    localStorage.setItem(PREVIEW_KEY, JSON.stringify(prefs));
  } catch {
    /* (No storage: kept for this page only.) */
  }
  tell();
}

const FORCE = /[?&]glassrenderer=one(&|$)/;
/** The address's query when this file first ran (the app may since have rewritten the address, a graph link's to "/"). */
const LOADED = typeof location === "undefined" ? "" : location.search;
/**
 * The address the page was opened with forces the new graphics on (`?glassrenderer=one`), whatever
 * the switch says: asked of the browser's own record of that address and of the address this file
 * found, as the glass's drawing asks it (`asked` in components/liquid-glass/lane/lane.ts).
 */
export function forcedOn() {
  if (typeof location === "undefined") return false;
  let opened = "";
  try {
    const entry = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
    opened = entry ? new URL(entry.name).search : "";
  } catch {
    /* (No record: the address this file found.) */
  }
  return FORCE.test(opened) || FORCE.test(LOADED) || FORCE.test(location.search);
}

/** Whether the glass is asked to draw with the new graphics on this page: the switch, or the address. */
export const newGraphicsAsked = () => forcedOn() || glassPreview().newGraphics;

/** Why the new graphics are not used here, as the worker found out. */
export type GpuReason =
  /** The browser has no WebGPU at all. */
  | "no-webgpu"
  /** WebGPU is hidden: the page's address is not secure (plain http, not localhost). */
  | "insecure"
  /** The page has WebGPU but the glass's background worker has none. */
  | "no-worker-webgpu"
  /** WebGPU is there, but the browser gives it no graphics chip (an adapter). */
  | "no-adapter"
  /** The browser refused the graphics chip (a device). */
  | "no-device"
  /** The glass's drawing could not be built (a shader error). */
  | "shader"
  /** Getting ready took too long on this load. */
  | "slow"
  /** The graphics chip stopped, twice. */
  | "lost"
  /** Drawing failed while running. */
  | "error"
  /** The glass cannot draw in a background worker here at all. */
  | "no-lane";

/** What the glass draws with, as its worker says (`idle`: no glass on the page yet). */
export type GlassRenderer =
  | { state: "idle" }
  | { state: "today" }
  | { state: "preparing" }
  | { state: "new"; recovered: number }
  /** `detail`: the browser's own words, if any; `earlier`: it failed earlier in this tab and is not tried again until the switch is turned. */
  | { state: "fallback"; why: GpuReason; detail?: string; earlier?: boolean };

let renderer: GlassRenderer = { state: "idle" };
const rendererListeners = new Set<() => void>();
export const glassRenderer = () => renderer;
export function watchGlassRenderer(listener: () => void) {
  rendererListeners.add(listener);
  return () => void rendererListeners.delete(listener);
}
export function setGlassRenderer(next: GlassRenderer) {
  renderer = next;
  rendererListeners.forEach((listener) => listener());
}

const REASONS: Record<GpuReason, string> = {
  "no-webgpu": "this browser has no WebGPU",
  insecure: "this address isn't secure",
  "no-worker-webgpu": "this browser's WebGPU can't draw in the background",
  "no-adapter": "the browser gives no graphics chip",
  "no-device": "the browser refused the graphics chip",
  shader: "it failed to start, so today's glass is used",
  slow: "getting ready took too long this time; reload to try again",
  lost: "the graphics chip stopped twice, so today's glass is used",
  error: "it failed while drawing, so today's glass is used",
  "no-lane": "this browser can't draw the glass in the background",
};

/** The switch's status line, in plain words: what this device actually draws with. */
export function rendererStatus(on: boolean, now: GlassRenderer): string {
  if (!on) return "Off: using today's glass";
  if (now.state === "new") return now.recovered ? "On: using new graphics (recovered after a hiccup)" : "On: using new graphics";
  if (now.state === "fallback" && now.why === "insecure") return "Not available at this address: it isn't secure (http); the new graphics need the secure (https) preview link";
  if (now.state === "fallback") return `Not available on this device: ${REASONS[now.why]}${now.earlier ? " (earlier in this session; turn the switch off and on to try again)" : ""}`;
  if (now.state === "today") return "Starting…";
  return "Preparing…";
}

/** The technical line under the status: what the browser said went wrong, for a photo of the screen. */
export function rendererDetail(on: boolean, now: GlassRenderer): string | null {
  return on && now.state === "fallback" && now.detail ? `${now.why}: ${now.detail.replace(/\s+/g, " ").trim().slice(0, 200)}` : null;
}

/**
 * Starts the glass afresh (its worker and drawing), with the page held as it is meanwhile; set by
 * `theme/liquidEntry.ts`. `retry`: tried in a worker again even if that failed earlier in this tab.
 */
let restart: ((retry?: boolean) => boolean) | null = null;
export const setGlassRestart = (start: ((retry?: boolean) => boolean) | null) => void (restart = start);
export const restartGlass = (retry = false) => restart?.(retry) ?? false;

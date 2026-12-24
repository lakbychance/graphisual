import { useSyncExternalStore } from "react";
import { getCSSVar } from "./css-variables";

/** The brand face the graph's lettering has always been drawn in. */
const BRAND = "'Outfit', system-ui, sans-serif";

/**
 * The family of the graph's lettering (node labels, weights, a run's marks) where the page draws it
 * itself: the canvas renderers, a theme's own drawing of the board and the SVG export. A theme that
 * letters its graph in another face sets `--font-graph`; unset, it is the brand face, exactly as
 * before. Read through the theme's cached tokens, so a
 * frame asks the page for no styles.
 */
export function graphFontFamily(): string {
  return getCSSVar("--font-graph") || BRAND;
}

/** Whether the graph is lettered in the brand face (no theme sets its own `--font-graph`). */
export function graphUsesBrandFace(): boolean {
  return !getCSSVar("--font-graph");
}

/** A canvas font for the graph's lettering: `weight size family`. */
export function graphFont(weight: string | number, size: number): string {
  return `${weight} ${size}px ${graphFontFamily()}`;
}

/** The plate under a weight on the graph: 24 px wide in the brand face, whose numbers fit it. */
const PLATE = { width: 24, pad: 4 };
let measurer: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D | null = null;
const plates = new Map<string, number>();

/**
 * How wide the plate under a weight (or a run's cost) is, for its text at `size` px in the
 * semibold lettering: 24 px, as it has always been, in the brand face; in a theme's own face
 * (`--font-graph`), as wide as its text needs with 4 px each side, never narrower than 24, so
 * wider numerals never spill past it. Measured once per text, size and face.
 */
export function graphPlateWidth(text: string, size: number, _theme?: string): number {
  const family = getCSSVar("--font-graph");
  if (!family) return PLATE.width;
  const key = `${family}|${size}|${text}`;
  let width = plates.get(key);
  if (width === undefined) {
    measurer ??= typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1).getContext("2d") : document.createElement("canvas").getContext("2d");
    if (!measurer) return PLATE.width;
    measurer.font = `600 ${size}px ${family}`;
    width = Math.max(PLATE.width, Math.ceil(measurer.measureText(text).width) + 2 * PLATE.pad);
    plates.set(key, width);
  }
  return width;
}

// ── The SVG lettering's plates, kept with the theme and the screen's width ─────────────────────
const listeners = new Set<() => void>();
let wide: MediaQueryList | null = null;
let watch: MutationObserver | null = null;
const tell = () => listeners.forEach((l) => l());
function subscribe(listener: () => void) {
  if (!watch) {
    wide = window.matchMedia("(min-width: 1024px)");
    wide.addEventListener("change", tell);
    // (A theme is put on the page after the render that chose it, and its tokens read afresh then.)
    watch = new MutationObserver(tell);
    watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  }
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
/** The size the SVG lettering has now (`text-sm`, `lg:text-xs`: 12 px from 1024 px wide, else 14) and the theme on the page. */
const snapshot = () => `${(wide ??= window.matchMedia("(min-width: 1024px)")).matches ? 12 : 14}|${document.documentElement.getAttribute("data-theme") ?? ""}`;

/**
 * The plate under a number on the SVG graph (`graphPlateWidth` at the SVG lettering's size), as a
 * function of its text, followed as the theme or the screen's width changes.
 */
export function useGraphPlates(): (text: string) => number {
  const now = useSyncExternalStore(subscribe, snapshot, () => "14|");
  const size = now.startsWith("12|") ? 12 : 14;
  // (`now` names the theme too: a plate is measured again in the face the page has now.)
  return (text: string) => graphPlateWidth(text, size, now);
}

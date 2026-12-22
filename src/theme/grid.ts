/**
 * The board's background as a theme sets it: ruled lines (`--color-grid-line`,
 * `--color-grid-line-major`), small round dots where those lines cross (`--color-grid-dot`,
 * `--color-grid-dot-major`), or both, and a depth (`--canvas-depth`): a faint pool of that colour in
 * the middle of the visible board, fading to nothing at its corners. A transparent colour draws
 * nothing; the defaults draw lines only and no depth, as every theme did before these settings.
 */
import { useSyncExternalStore } from "react";
import { cssVarGeneration, getCSSVar, watchCSSVars } from "./css-variables";

export type RGBA = [number, number, number, number];
export type GridLook = {
  /** Whether either set of ruled lines shows. */
  lines: boolean;
  /** Whether either set of dots shows. */
  dots: boolean;
  /** The dots' colours ([r, g, b] 0–255, alpha 0–1): the minor crossings' and the major ones'. */
  dotMinor: RGBA;
  dotMajor: RGBA;
  /** Whether the board has a depth: its own surface (the paper and the depth) is then what shows under the graph, a weight with no plate. */
  depth: boolean;
  /** The depth's colour at the middle of the board. */
  depthColour: RGBA;
};

const probe = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1).getContext("2d") : null;
/** A CSS colour as [r, g, b] 0–255 and alpha 0–1 (as a canvas reads it: any syntax the browser knows). */
export function colourOf(css: string): RGBA {
  if (!probe || !css || css === "transparent") return [0, 0, 0, 0];
  probe.fillStyle = "#000000";
  probe.fillStyle = css;
  const read = String(probe.fillStyle);
  if (read.startsWith("#")) return [parseInt(read.slice(1, 3), 16), parseInt(read.slice(3, 5), 16), parseInt(read.slice(5, 7), 16), 1];
  const n = read.match(/[\d.]+/g)?.map(Number) ?? [];
  return n.length >= 4 ? [n[0], n[1], n[2], n[3]] : [0, 0, 0, 0];
}
const shows = (name: string) => colourOf(getCSSVar(name))[3] > 0;
const clear: RGBA = [0, 0, 0, 0];

let read: { generation: number; look: GridLook } | null = null;
/** The theme's background, read again only when the theme's colours are. */
export function gridLook(): GridLook {
  if (read && read.generation === cssVarGeneration()) return read.look;
  const dotMinor = colourOf(getCSSVar("--color-grid-dot"));
  const dotMajor = colourOf(getCSSVar("--color-grid-dot-major"));
  const depthColour = colourOf(getCSSVar("--canvas-depth"));
  const look = {
    lines: shows("--color-grid-line") || shows("--color-grid-line-major"),
    dots: dotMinor[3] > 0 || dotMajor[3] > 0,
    dotMinor,
    dotMajor,
    depth: depthColour[3] > 0,
    depthColour,
  };
  read = { generation: cssVarGeneration(), look };
  return look;
}

const none: GridLook = { lines: true, dots: false, dotMinor: clear, dotMajor: clear, depth: false, depthColour: clear };
/** `gridLook`, following the theme's colours as they are read again. */
export function useGridLook(): GridLook {
  return useSyncExternalStore(watchCSSVars, gridLook, () => none);
}

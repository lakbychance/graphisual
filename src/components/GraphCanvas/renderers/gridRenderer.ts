/**
 * Grid background renderer for Canvas.
 * Matches the SVG GridBackground pattern with minor and major lines, and the dots at their crossings
 * a theme may draw instead (`gridLook`).
 */

import { getCSSVar } from "@/theme";
import { gridLook, type RGBA } from "@/theme/grid";
import type { ViewportState } from "../ViewportTransform";

export const GRID_MINOR = 24;  // Minor grid spacing (matches SVG)
export const GRID_MAJOR = 120; // Major grid spacing (every 5 minor cells)

/**
 * A dot's radius in graph units: 1.15 CSS px at 100%, growing and shrinking with the zoom only between
 * 60% and 150%, and never under 1.5 of the screen's own pixels (a smaller dot falls between them and fades).
 */
export function dotRadius(zoom: number, px = typeof window === "undefined" ? 1 : window.devicePixelRatio || 1): number {
  return Math.max(1.15 * Math.min(Math.max(zoom, 0.6), 1.5), 1.5 / px) / zoom;
}
/**
 * Where the SVG's ruled lines lie as drawn, in graph units right of (and below) the coordinate they
 * are ruled at: their pattern tile keeps only that side's half of the 1-unit stroke, and that half is
 * drawn at least one device pixel wide. At `k` device px per graph unit; by default as fine as it
 * gets (a quarter unit). The SVG's dots sit there, so they sit on the lines.
 */
export function svgLineMiddle(k = Infinity): number {
  return Math.max(0.25, 0.5 / k);
}
/** How much the minor dots show: fully from 50%, fading out to none at a third (where they would be 8 CSS px apart). */
export function minorDots(zoom: number): number {
  const t = Math.min(Math.max((zoom - 1 / 3) / (0.5 - 1 / 3), 0), 1);
  return t * t * (3 - 2 * t);
}

/**
 * Draw the grid background pattern with minor and major lines. `zooming`: while the view zooms (its
 * zoom on its way to another), the dots may be a tile made for a zoom near it (`TILE_STEPS`).
 */
export function drawGrid(
  ctx: CanvasRenderingContext2D,
  viewport: ViewportState,
  zooming = false
): void {
  // Calculate visible area in world coordinates
  const halfWidth = viewport.width / 2 / viewport.zoom;
  const halfHeight = viewport.height / 2 / viewport.zoom;

  const startX = Math.floor((-viewport.pan.x - halfWidth) / GRID_MINOR) * GRID_MINOR;
  const endX = Math.ceil((-viewport.pan.x + halfWidth) / GRID_MINOR) * GRID_MINOR;
  const startY = Math.floor((-viewport.pan.y - halfHeight) / GRID_MINOR) * GRID_MINOR;
  const endY = Math.ceil((-viewport.pan.y + halfHeight) / GRID_MINOR) * GRID_MINOR;

  const look = gridLook();
  if (look.dots) drawDots(ctx, viewport.zoom, look.dotMinor, look.dotMajor, startX, startY, endX, endY, zooming);
  if (!look.lines) return;

  // Thinner lines to match SVG rendering (canvas renders lines slightly heavier)
  const lineWidth = 0.5;

  // Draw minor grid lines
  const minorColor = getCSSVar('--color-grid-line');
  ctx.strokeStyle = minorColor;
  ctx.lineWidth = lineWidth;

  ctx.beginPath();
  for (let x = startX; x <= endX; x += GRID_MINOR) {
    // Skip major lines (will draw them separately)
    if (x % GRID_MAJOR !== 0) {
      ctx.moveTo(x, startY);
      ctx.lineTo(x, endY);
    }
  }
  for (let y = startY; y <= endY; y += GRID_MINOR) {
    if (y % GRID_MAJOR !== 0) {
      ctx.moveTo(startX, y);
      ctx.lineTo(endX, y);
    }
  }
  ctx.stroke();

  // Draw major grid lines (darker, every 5 cells)
  const majorColor = getCSSVar('--color-grid-line-major');
  ctx.strokeStyle = majorColor;
  ctx.lineWidth = lineWidth;

  ctx.beginPath();
  const majorStartX = Math.floor(startX / GRID_MAJOR) * GRID_MAJOR;
  const majorStartY = Math.floor(startY / GRID_MAJOR) * GRID_MAJOR;

  for (let x = majorStartX; x <= endX; x += GRID_MAJOR) {
    ctx.moveTo(x, startY);
    ctx.lineTo(x, endY);
  }
  for (let y = majorStartY; y <= endY; y += GRID_MAJOR) {
    ctx.moveTo(startX, y);
    ctx.lineTo(endX, y);
  }
  ctx.stroke();
}

// ── Dots ─────────────────────────────────────────────────────────────────────────────────────

/**
 * The dots of one major cell, as a tile `GRID_MAJOR` graph units square centred on a major crossing:
 * that crossing's dot in the middle and the minor crossings' around it (none at the tile's edges),
 * at `[x, y, major]` in graph units from the tile's corner. The SVG's pattern is the same tile.
 */
export const DOT_TILE: [number, number, boolean][] = [];
for (let x = GRID_MINOR / 2; x < GRID_MAJOR; x += GRID_MINOR) {
  for (let y = GRID_MINOR / 2; y < GRID_MAJOR; y += GRID_MINOR) DOT_TILE.push([x, y, x === GRID_MAJOR / 2 && y === GRID_MAJOR / 2]);
}

/** The minor dots' colour at a zoom (fading out as they draw together), and the major ones'. */
export function dotInks(zoom: number, minor: RGBA, major: RGBA): [RGBA, RGBA] {
  return [[minor[0], minor[1], minor[2], minor[3] * minorDots(zoom)], major];
}

/**
 * A dot is soft: rings of these parts of its radius, each laid over the last in its colour, so it is
 * fullest in the middle and fades over its outer part. (Plain fills, as the SVG draws them too: a
 * gradient in the SVG's pattern is drawn again on every frame of a pan.)
 */
export const DOT_RINGS = [1, 0.85, 0.7, 0.55];
/** Each ring's colour: `ink`'s alpha building up evenly, ring by ring, to the full alpha in the middle. */
export function dotRings([red, green, blue, a]: RGBA): RGBA[] {
  let under = 0;
  return DOT_RINGS.map((_, i) => {
    const want = (a * (i + 1)) / DOT_RINGS.length;
    const alpha = (want - under) / (1 - under);
    under = want;
    return [red, green, blue, alpha];
  });
}

/** Soft dots of radius `r` at `centres`, in `ink`: one shape a ring. */
function paintDots(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, centres: [number, number][], r: number, ink: RGBA) {
  if (ink[3] <= 0 || !centres.length) return;
  dotRings(ink).forEach(([red, green, blue, a], i) => {
    const rr = r * DOT_RINGS[i];
    ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, ${a})`;
    ctx.beginPath();
    for (const [x, y] of centres) {
      ctx.moveTo(x + rr, y);
      ctx.arc(x, y, rr, 0, 2 * Math.PI);
    }
    ctx.fill();
  });
}

/** A tile of the dots, made once for a size and its colours (the canvas's and the glass pictures' own, a few zooms each). */
type Tile = { key: string; image: OffscreenCanvas; pattern: CanvasPattern | null };
const tiles: Tile[] = [];
function cached(key: string, make: () => Omit<Tile, "key">): Tile {
  let tile = tiles.find((t) => t.key === key);
  if (!tile) {
    tile = { key, ...make() };
    tiles.unshift(tile);
    if (tiles.length > 12) tiles.pop();
  }
  return tile;
}
/** The tile is at most this many device px across; past it, the dots are far enough apart to be drawn each where it is. */
const TILE_MAX = 1024;
/**
 * While the view zooms, the zooms a tile is made for: steps of about 9% (a pinch, zooming on every
 * frame, makes a new tile every several frames, not on each), the tile stretched to the zoom between
 * them (its dots up to 4.5% off). At rest, a tile for the zoom itself.
 */
const TILE_STEPS = 8;

/** The dots at the grid's crossings over the area given (graph units), the major crossings' in their own colour. */
function drawDots(ctx: CanvasRenderingContext2D, zoom: number, minorColour: RGBA, majorColour: RGBA, x0: number, y0: number, x1: number, y1: number, zooming: boolean) {
  const r = dotRadius(zoom);
  const [minor, major] = dotInks(zoom, minorColour, majorColour);
  const m = ctx.getTransform();
  // Device px per graph unit.
  const k = Math.hypot(m.a, m.b);
  // (The area grows by a dot, so one whose centre lies just outside still shows its edge.)
  x0 -= r;
  y0 -= r;
  x1 += r;
  y1 += r;
  if (GRID_MAJOR * k <= TILE_MAX) {
    // One tile, its middle on the crossing at the graph's origin: one fill covers the area.
    const step = zooming ? Math.round(Math.log2(zoom) * TILE_STEPS) : null;
    const z = step === null ? zoom : 2 ** (step / TILE_STEPS);
    const size = Math.max(1, Math.round((GRID_MAJOR * k * z) / zoom));
    const tile = cached(`p|${size}|${step ?? z}|${minorColour.join()}|${majorColour.join()}`, () => {
      const image = new OffscreenCanvas(size, size);
      const c = image.getContext("2d")!;
      const s = size / GRID_MAJOR;
      const [minorAt, majorAt] = dotInks(z, minorColour, majorColour);
      const at = (major: boolean) => DOT_TILE.filter((t) => t[2] === major).map(([x, y]): [number, number] => [x * s, y * s]);
      paintDots(c, at(false), dotRadius(z) * s, minorAt);
      paintDots(c, at(true), dotRadius(z) * s, majorAt);
      return { image, pattern: ctx.createPattern(image, "repeat") };
    });
    const pattern = tile.pattern!;
    pattern.setTransform(new DOMMatrix().translate(-GRID_MAJOR / 2, -GRID_MAJOR / 2).scale(GRID_MAJOR / size));
    ctx.fillStyle = pattern;
    ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
    return;
  }
  // Each dot drawn where it is (they are then more than TILE_MAX / 5 device px apart: a few hundred at most).
  const minors: [number, number][] = [];
  const majors: [number, number][] = [];
  for (let x = Math.ceil(x0 / GRID_MINOR) * GRID_MINOR; x <= x1; x += GRID_MINOR) {
    for (let y = Math.ceil(y0 / GRID_MINOR) * GRID_MINOR; y <= y1; y += GRID_MINOR) {
      (x % GRID_MAJOR === 0 && y % GRID_MAJOR === 0 ? majors : minors).push([x, y]);
    }
  }
  paintDots(ctx, minors, r, minor);
  paintDots(ctx, majors, r, major);
}

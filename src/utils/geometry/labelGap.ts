/**
 * An edge's line with a gap where its weight's label sits: for a board whose own surface must show
 * under the label (a theme's depth, `gridLook`), the label has no plate to hide the line, and the line
 * stops at the label's box instead. Each renderer clears the box its plate would cover, so the gap is the
 * same in each (a plate's own width there: the SVG's lettering is larger on a small screen); one that
 * draws the board itself may draw it over the box rather than cut the line.
 */
import { graphPlateWidth } from "@/theme/graph-font";
import { cssVarGeneration } from "@/theme/css-variables";

/** A straight line, or a quadratic curve through the control point (cx, cy). */
export type Stroke = { x1: number; y1: number; x2: number; y2: number; cx?: number; cy?: number };

const boxes = new Map<string, { halfWidth: number; halfHeight: number }>();
let boxesOf = -1;
/** Half the size of a label's box on the canvas: as wide as its plate would be (graph-font.ts), 20 high. Kept while the theme's settings are. */
export function labelBox(text: string): { halfWidth: number; halfHeight: number } {
  if (boxesOf !== cssVarGeneration()) {
    boxes.clear();
    boxesOf = cssVarGeneration();
  }
  let box = boxes.get(text);
  if (!box) boxes.set(text, (box = { halfWidth: graphPlateWidth(text, 12) / 2, halfHeight: 10 }));
  return box;
}

const at = (s: Stroke, t: number) => {
  if (s.cx === undefined || s.cy === undefined) return { x: s.x1 + (s.x2 - s.x1) * t, y: s.y1 + (s.y2 - s.y1) * t };
  const u = 1 - t;
  return { x: u * u * s.x1 + 2 * u * t * s.cx + t * t * s.x2, y: u * u * s.y1 + 2 * u * t * s.cy + t * t * s.y2 };
};

/** The part of the stroke from t0 to t1 (a curve's piece is a curve: de Casteljau). */
function piece(s: Stroke, t0: number, t1: number): Stroke {
  const a = at(s, t0);
  const b = at(s, t1);
  if (s.cx === undefined || s.cy === undefined) return { x1: a.x, y1: a.y, x2: b.x, y2: b.y };
  // The control point of the piece: where the tangents at its ends meet.
  const d = t1 - t0;
  const ux = (1 - t0) * (s.cx - s.x1) + t0 * (s.x2 - s.cx);
  const uy = (1 - t0) * (s.cy - s.y1) + t0 * (s.y2 - s.cy);
  return { x1: a.x, y1: a.y, x2: b.x, y2: b.y, cx: a.x + ux * d, cy: a.y + uy * d };
}

/** Where a stroke crosses a box's sides (and its two ends), worked out afresh for each stroke: kept, not made anew. */
const ts = new Float64Array(10);
let count = 0;

/** The roots in (0, 1) of a t² + b t + c = 0, added to `ts`. */
function rootsIn01(a: number, b: number, c: number): void {
  if (Math.abs(a) < 1e-9) {
    if (Math.abs(b) > 1e-12) {
      const t = -c / b;
      if (t > 0 && t < 1) ts[count++] = t;
    }
    return;
  }
  const d = b * b - 4 * a * c;
  if (d < 0) return;
  const r = Math.sqrt(d);
  const t1 = (-b - r) / (2 * a);
  const t2 = (-b + r) / (2 * a);
  if (t1 > 0 && t1 < 1) ts[count++] = t1;
  if (t2 > 0 && t2 < 1) ts[count++] = t2;
}

/**
 * The parts of the stroke outside a label's box centred on (x, y): before it and after it (either left
 * out when the box reaches that end). The whole stroke when it does not cross the box. (Where the
 * stroke crosses the box's sides, worked out exactly: a line's or a curve's coordinates are at most
 * quadratic in t.)
 */
export function aroundLabel(s: Stroke, x: number, y: number, halfWidth: number, halfHeight: number): Stroke[] {
  // Each coordinate as a t² + b t + c (a straight line: a = 0).
  const curved = s.cx !== undefined && s.cy !== undefined;
  const ax = curved ? s.x1 - 2 * s.cx! + s.x2 : 0;
  const bx = curved ? 2 * (s.cx! - s.x1) : s.x2 - s.x1;
  const ay = curved ? s.y1 - 2 * s.cy! + s.y2 : 0;
  const by = curved ? 2 * (s.cy! - s.y1) : s.y2 - s.y1;
  ts[0] = 0;
  ts[1] = 1;
  count = 2;
  rootsIn01(ax, bx, s.x1 - x + halfWidth);
  rootsIn01(ax, bx, s.x1 - x - halfWidth);
  rootsIn01(ay, by, s.y1 - y + halfHeight);
  rootsIn01(ay, by, s.y1 - y - halfHeight);
  // (In order: a few numbers, sorted in place.)
  for (let i = 1; i < count; i++) {
    const v = ts[i];
    let k = i - 1;
    while (k >= 0 && ts[k] > v) {
      ts[k + 1] = ts[k];
      k--;
    }
    ts[k + 1] = v;
  }
  // Of the stretches between crossings, the one inside the box nearest the label's middle.
  let t0 = -1;
  let t1 = -1;
  let best = Infinity;
  for (let i = 0; i + 1 < count; i++) {
    if (ts[i + 1] - ts[i] < 1e-9) continue;
    const m = (ts[i] + ts[i + 1]) / 2;
    const px = (ax * m + bx) * m + s.x1;
    const py = (ay * m + by) * m + s.y1;
    if (Math.abs(px - x) > halfWidth || Math.abs(py - y) > halfHeight) continue;
    const d = (px - x) * (px - x) + (py - y) * (py - y);
    if (d < best) {
      best = d;
      t0 = ts[i];
      t1 = ts[i + 1];
    }
  }
  if (t0 < 0) return [s];
  const parts: Stroke[] = [];
  if (t0 > 0) parts.push(piece(s, 0, t0));
  if (t1 < 1) parts.push(piece(s, t1, 1));
  return parts;
}

type Kept = { s: Stroke; x: number; y: number; halfWidth: number; halfHeight: number; parts: Stroke[] };
const kept = new WeakMap<object, Kept>();
/**
 * `aroundLabel` for a stroke drawn again on every frame (`owner`: what it is the stroke of, an edge):
 * the parts kept while its stroke and its label's box stay the same (all of them while the view pans
 * or zooms, all but a few while a node is dragged).
 */
export function aroundLabelKept(owner: object, s: Stroke, x: number, y: number, halfWidth: number, halfHeight: number): Stroke[] {
  const k = kept.get(owner);
  if (
    k && k.x === x && k.y === y && k.halfWidth === halfWidth && k.halfHeight === halfHeight &&
    k.s.x1 === s.x1 && k.s.y1 === s.y1 && k.s.x2 === s.x2 && k.s.y2 === s.y2 && k.s.cx === s.cx && k.s.cy === s.cy
  ) return k.parts;
  const parts = aroundLabel(s, x, y, halfWidth, halfHeight);
  kept.set(owner, { s, x, y, halfWidth, halfHeight, parts });
  return parts;
}

/** The parts as one SVG path. */
export const strokePath = (parts: Stroke[]) =>
  parts
    .map(({ x1, y1, x2, y2, cx, cy }) => (cx === undefined || cy === undefined ? `M${x1} ${y1} L${x2} ${y2}` : `M${x1} ${y1} Q${cx} ${cy} ${x2} ${y2}`))
    .join(" ");

/** The parts traced on a canvas (no `beginPath`, no stroke). */
export function traceStroke(ctx: CanvasRenderingContext2D, parts: Stroke[]): void {
  for (const { x1, y1, x2, y2, cx, cy } of parts) {
    ctx.moveTo(x1, y1);
    if (cx === undefined || cy === undefined) ctx.lineTo(x2, y2);
    else ctx.quadraticCurveTo(cx, cy, x2, y2);
  }
}

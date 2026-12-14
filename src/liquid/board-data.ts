/**
 * (Prototype, `?glassrenderer=one`) The board in the glass from the graph's data.
 *
 * Where the glass's lane draws with WebGPU, the pictures of the page the bars read are taken with the
 * graph left out (a hole where the SVG graph lies, `paintBoard`), and the lane draws the board under
 * them on the GPU from what this sends: the board's colour, the grid, each edge as straight runs (its
 * curve as several), arrowheads, and each node and weight label as a sprite painted once by our own
 * canvas renderers into an atlas (painted again only when a node's look changes: its state, its
 * selection, the zoom). A node dragged under a bar is then one small message a frame, and the page is
 * not pictured again.
 *
 * While a run shows its marks (rings, badges, marks along edges), the pictures keep the graph as today
 * (`holeMode` is false): this slice draws no run marks.
 */
import { getCSSVar, getEdgeColor, type EdgeColorState } from "@/theme";
import { drawNode } from "@/components/GraphCanvas/renderers/nodeRenderer";
import { bowOf } from "@/physics/graphMotion";
import { EDGE } from "@/constants/graph";
import { useGraphStore } from "@/store/graphStore";
import { getControlPoint } from "@/utils/geometry/calc";
import { resolveNodeRunMark, resolveNodeVisState } from "@/utils/visualization/nodeVisState";
import { glassGpuLane } from "@/components/liquid-glass/lane/lane";
import { KIND, PRIM, type BoardData } from "@/components/liquid-glass/board-gpu";

export const GRAPH = '[aria-label="Graph canvas"]';
const NODE_REACH = 32;
/** Pieces a curved edge is drawn in. */
const PIECES = 16;

/** Whether pictures of the page leave the graph out: the WebGPU lane draws it from data, and no run marks show. */
let marksShown: () => boolean = () => false;
export const setMarksShown = (shown: () => boolean) => void (marksShown = shown);
// (Only with the SVG graph: the canvas renderer's pixels are pictured with the page, as ever.)
export const holeMode = () => glassGpuLane() && !marksShown() && document.querySelector(GRAPH) instanceof SVGSVGElement;

// A band of the page being pictured (`page-picture.ts`) asks for the hole; the glass's own pictures never do.
let asking = false;
let didHole = false;
export function beginBand() {
  asking = true;
  didHole = false;
}
export function endBand() {
  asking = false;
  return didHole;
}
/** Asked by `paintBoard` for a band: leave the graph's part of it clear (what lies under it too, the board's colour), and say so. */
export function holeHere() {
  if (!asking || !holeMode()) return false;
  didHole = true;
  return true;
}

// ── Colours ────────────────────────────────────────────────────────────────────────────────
const probe = typeof OffscreenCanvas !== "undefined" ? new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true }) : null;
const rgbaCache = new Map<string, number[]>();
/** A CSS colour as straight rgba 0–1 (read back from a canvas: any syntax the browser knows). */
function rgba(css: string): number[] {
  let c = rgbaCache.get(css);
  if (c) return c;
  c = [0, 0, 0, 0];
  if (probe) {
    probe.clearRect(0, 0, 1, 1);
    probe.fillStyle = css;
    probe.fillRect(0, 0, 1, 1);
    const d = probe.getImageData(0, 0, 1, 1).data;
    const a = d[3] / 255;
    c = a ? [d[0] / 255, d[1] / 255, d[2] / 255, a] : [0, 0, 0, 0];
  }
  rgbaCache.set(css, c);
  return c;
}
/** The board's colour: the first ancestor of the graph with a background (what the hole cleared). Kept per theme: reading styles here would make the browser work them out mid-drag. */
let colourOf: { theme: string | null; colour: number[] } | null = null;
function boardColour(svg: Element): number[] {
  const theme = document.documentElement.getAttribute("data-theme");
  if (colourOf?.theme === theme) return colourOf.colour;
  colourOf = { theme, colour: findColour(svg) };
  return colourOf.colour;
}
function findColour(svg: Element): number[] {
  for (let e: Element | null = svg; e; e = e.parentElement) {
    const c = rgba(getComputedStyle(e).backgroundColor);
    if (c[3] > 0) return c;
  }
  return rgba(getComputedStyle(document.body).backgroundColor);
}

// ── Sprites ────────────────────────────────────────────────────────────────────────────────
type Cell = { x: number; y: number; w: number; h: number };
let atlas: OffscreenCanvas | null = null;
let cells = new Map<string, Cell>();
let atlasVersion = 0;
const ATLAS_W = 2048;

/** The atlas is painted afresh and sent with the next board (a new WebGPU worker has none of it). */
export function freshAtlas() {
  atlas = null;
  cells = new Map();
}

type Sprite = { key: string; w: number; h: number; paint: (ctx: OffscreenCanvasRenderingContext2D) => void };
/** Every sprite of this frame in the atlas; the atlas is painted again (and sent) only when one is new. Returns the new atlas or null. */
function pack(sprites: Sprite[]): ImageBitmap | null {
  if (sprites.every((s) => cells.has(s.key)) && atlas) return null;
  const next = new Map<string, Cell>();
  let x = 0;
  let y = 0;
  let row = 0;
  for (const s of sprites) {
    if (next.has(s.key)) continue;
    if (x + s.w > ATLAS_W) {
      x = 0;
      y += row + 1;
      row = 0;
    }
    next.set(s.key, { x, y, w: s.w, h: s.h });
    x += s.w + 1;
    row = Math.max(row, s.h);
  }
  const h = Math.max(1, y + row);
  atlas = new OffscreenCanvas(ATLAS_W, h);
  const ctx = atlas.getContext("2d")!;
  const painted = new Set<string>();
  for (const s of sprites) {
    if (painted.has(s.key)) continue;
    painted.add(s.key);
    const c = next.get(s.key)!;
    ctx.save();
    ctx.beginPath();
    ctx.rect(c.x, c.y, c.w, c.h);
    ctx.clip();
    ctx.translate(c.x, c.y);
    s.paint(ctx);
    ctx.restore();
  }
  cells = next;
  atlasVersion++;
  return atlas.transferToImageBitmap();
}

/** A weight's label as `drawWeightLabel` paints it (edgeRenderer.ts): a pill of the paper's colour and the number. */
function weightSprite(text: string, px: number): Sprite & { cw: number; ch: number } {
  const fontSize = 12;
  const padding = 4;
  probe!.font = `600 ${fontSize}px 'Outfit', system-ui, sans-serif`;
  const bw = probe!.measureText(text).width + padding * 2;
  const bh = fontSize + padding * 2;
  const w = Math.ceil((bw + 4) * px);
  const h = Math.ceil((bh + 4) * px);
  return {
    key: `w|${text}|${px}|${getCSSVar("--color-paper")}|${getCSSVar("--color-text")}`,
    w,
    h,
    cw: w / px,
    ch: h / px,
    paint: (ctx) => {
      ctx.scale(px, px);
      ctx.translate(w / px / 2, h / px / 2);
      ctx.font = `600 ${fontSize}px 'Outfit', system-ui, sans-serif`;
      ctx.fillStyle = getCSSVar("--color-paper");
      ctx.beginPath();
      ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 4);
      ctx.fill();
      ctx.fillStyle = getCSSVar("--color-text");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 0);
    },
  };
}

// ── The board's data ───────────────────────────────────────────────────────────────────────
let prims = new Float32Array(PRIM * 256);
function put(i: number, a: number[], b: number[], f: number[], k: number[]) {
  if ((i + 1) * PRIM > prims.length) {
    const more = new Float32Array(prims.length * 2);
    more.set(prims);
    prims = more;
  }
  prims.set(a, i * PRIM);
  prims.set(b, i * PRIM + 4);
  prims.set(f, i * PRIM + 8);
  prims.set(k, i * PRIM + 12);
}

/** The graph's box, kept until the window or the element is resized (measured mid-drag, it makes the browser lay the page out there and then). */
let box: { svg: Element; rect: DOMRect } | null = null;
let sizes: ResizeObserver | null = null;
function boxOf(svg: Element): DOMRect {
  if (box?.svg === svg) return box.rect;
  sizes?.disconnect();
  const rect = svg.getBoundingClientRect();
  // (A new watch reports the size it starts with, a frame later: that one is the size just
  // measured, and lets the box be. Taken as a resize, it threw the box away on every frame the
  // board moved, and each was measured again in the middle of the frame.)
  let first = true;
  sizes = new ResizeObserver((entries) => {
    const was = first;
    first = false;
    const size = entries[entries.length - 1]?.contentRect;
    if (was && size && Math.abs(size.width - rect.width) < 0.5 && Math.abs(size.height - rect.height) < 0.5) return;
    box = null;
  });
  sizes.observe(svg);
  box = { svg, rect };
  return box.rect;
}
if (typeof window !== "undefined") window.addEventListener("resize", () => (box = null));

/** The board as it is on screen now, in CSS px of the viewport; null without the SVG graph. */
export function boardData(): BoardData | null {
  const svg = document.querySelector(GRAPH);
  if (!(svg instanceof SVGSVGElement)) return null;
  const vb = svg.viewBox.baseVal;
  const rect = boxOf(svg);
  if (!vb || vb.width <= 0 || vb.height <= 0 || rect.width <= 0 || rect.height <= 0) return null;
  const zoom = Math.max(rect.width / vb.width, rect.height / vb.height);
  const left = rect.left + (rect.width - vb.width * zoom) / 2;
  const top = rect.top + (rect.height - vb.height * zoom) / 2;
  const sx = (gx: number) => left + (gx - vb.x) * zoom;
  const sy = (gy: number) => top + (gy - vb.y) * zoom;
  // The sprites' pixels per CSS px: the pictures' own scale (the kit's, at most 2).
  const density = Math.min(window.devicePixelRatio || 1, 2);
  const s = useGraphStore.getState();
  const { nodes, edges, stackingOrder } = s.data;
  const { nodeIds: selected, focusedEdge } = s.selection;
  const { trace, input } = s.visualization;
  let n = 0;
  const box = [rect.left, rect.top, rect.right, rect.bottom];
  put(n++, box, [0, 0, KIND.box, 0], boardColour(svg), [0, 0, 0, 0]);
  put(n++, box, [0, 0, KIND.grid, 0], [0, 0, 0, 0], [0, 0, 0, 0]);
  const edgeState = (from: number, to: number): EdgeColorState => {
    const flags = trace.edges.get(`${from}-${to}`);
    return flags?.isUsedInCycle ? "cycle" : flags?.isUsedInShortestPath ? "path" : flags?.isUsedInTraversal ? "traversal" : "default";
  };
  const focused = (from: number, to: number, undirected: boolean) =>
    !!focusedEdge && ((focusedEdge.from === from && focusedEdge.to === to) || (undirected && focusedEdge.from === to && focusedEdge.to === from));
  const sprites: Sprite[] = [];
  const placed: { key: string; x0: number; y0: number; x1: number; y1: number }[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number, half: number, colour: number[]) =>
    put(n++, [sx(x0), sy(y0), sx(x1), sy(y1)], [half * zoom, 0, KIND.line, 0], colour, [0, 0, 0, 0]);
  const curve = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, half: number, colour: number[]) => {
    let px = x0;
    let py = y0;
    for (let i = 1; i <= PIECES; i++) {
      const t = i / PIECES;
      const u = 1 - t;
      const qx = u * u * x0 + 2 * u * t * cx + t * t * x1;
      const qy = u * u * y0 + 2 * u * t * cy + t * t * y1;
      line(px, py, qx, qy, half, colour);
      px = qx;
      py = qy;
    }
  };
  const labels: { text: string; x: number; y: number }[] = [];
  for (const id of stackingOrder) {
    for (const edge of edges.get(id) ?? []) {
      const bow = bowOf(id, edge.to);
      const colour = rgba(focused(id, edge.to, edge.type === "undirected") ? getCSSVar("--color-accent-form") : getEdgeColor(edgeState(id, edge.to)));
      if (edge.type === "directed") {
        const x2 = edge.x2 + (bow?.end?.x ?? 0);
        const y2 = edge.y2 + (bow?.end?.y ?? 0);
        const control = getControlPoint(edge.x1, edge.y1, x2, y2);
        const cx = control.cx + 2 * (bow?.x ?? 0);
        const cy = control.cy + 2 * (bow?.y ?? 0);
        const angle = Math.atan2(y2 - cy, x2 - cx);
        const ex = x2 - Math.cos(angle) * 18;
        const ey = y2 - Math.sin(angle) * 18;
        curve(edge.x1, edge.y1, cx, cy, ex, ey, 1, colour);
        const nx = -Math.sin(angle) * 7;
        const ny = Math.cos(angle) * 7;
        put(n++, [sx(x2), sy(y2), sx(ex + nx), sy(ey + ny)], [sx(ex - nx), sy(ey - ny), KIND.triangle, 0], colour, [0, 0, 0, 0]);
        if (edge.weight !== undefined && edge.weight !== EDGE.DEFAULT_WEIGHT) labels.push({ text: String(edge.weight), x: (edge.x1 + 2 * cx + x2) / 4, y: (edge.y1 + 2 * cy + y2) / 4 });
      } else {
        if (bow) curve(edge.x1, edge.y1, (edge.x1 + edge.x2) / 2 + 2 * bow.x, (edge.y1 + edge.y2) / 2 + 2 * bow.y, edge.x2, edge.y2, 1.25, colour);
        else line(edge.x1, edge.y1, edge.x2, edge.y2, 1.25, colour);
        if (edge.weight !== undefined && edge.weight !== EDGE.DEFAULT_WEIGHT) labels.push({ text: String(edge.weight), x: (edge.x1 + edge.nodeX2) / 2 + (bow?.x ?? 0), y: (edge.y1 + edge.nodeY2) / 2 + (bow?.y ?? 0) });
      }
    }
  }
  const px = density * zoom;
  for (const l of labels) {
    const sp = weightSprite(l.text, px);
    sprites.push(sp);
    placed.push({ key: sp.key, x0: sx(l.x) - (sp.cw * zoom) / 2, y0: sy(l.y) - (sp.ch * zoom) / 2, x1: sx(l.x) + (sp.cw * zoom) / 2, y1: sy(l.y) + (sp.ch * zoom) / 2 });
  }
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const id of stackingOrder) {
    const node = byId.get(id);
    if (!node) continue;
    const flags = trace.nodes.get(id);
    const colorState = resolveNodeVisState(id, flags, input);
    const runMark = resolveNodeRunMark(flags, colorState);
    const isSelected = selected.has(id);
    const reach = node.r + NODE_REACH;
    const side = Math.ceil(2 * reach * px);
    const key = `n|${node.label ?? node.id}|${node.r}|${colorState}|${runMark}|${isSelected}|${px}|${getCSSVar("--color-node-stroke")}|${getCSSVar("--color-text")}`;
    sprites.push({
      key,
      w: side,
      h: side,
      paint: (ctx) => {
        ctx.scale(side / (2 * reach), side / (2 * reach));
        drawNode(ctx as unknown as CanvasRenderingContext2D, { ...node, x: reach, y: reach }, { isSelected, isHovered: false, colorState, runMark });
      },
    });
    placed.push({ key, x0: sx(node.x - reach), y0: sy(node.y - reach), x1: sx(node.x + reach), y1: sy(node.y + reach) });
  }
  const fresh = pack(sprites);
  for (const p of placed) {
    const c = cells.get(p.key)!;
    const aw = atlas!.width;
    const ah = atlas!.height;
    put(n++, [p.x0, p.y0, p.x1, p.y1], [0, 0, KIND.sprite, 0], [0, 0, 0, 0], [c.x / aw, c.y / ah, (c.x + c.w) / aw, (c.y + c.h) / ah]);
  }
  return {
    prims: prims.slice(0, n * PRIM),
    count: n,
    grid: { zoom, ox: sx(0), oy: sy(0), width: 0.5, minor: 24, major: 120, minorColor: rgba(getCSSVar("--color-grid-line")), majorColor: rgba(getCSSVar("--color-grid-line-major")) },
    atlas: fresh,
    atlasVersion,
  };
}

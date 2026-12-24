/**
 * The board in the glass from the graph's data.
 *
 * Once the glass's lane has WebGPU ready, the pictures of the page the bars read are taken with the
 * graph left out (a hole where the graph lies, `paintBoard`), and the lane draws the board under
 * them on the GPU from what this makes: the board's colour, the grid, each edge as straight runs (its
 * curve as several), arrowheads, and each node and weight label as a sprite painted once by our own
 * canvas renderers into an atlas (painted again only when a node's look changes: its state, its
 * selection, the zoom). A node dragged under a bar is then one small message a frame, and the page is
 * not pictured again. The board is made once a frame of the glass, as the frame begins (`markBoard`).
 *
 * Either renderer: the SVG graph from the graph's store, as the SVG shows it (its view box: the zoom
 * and pan as drawn); the Performance renderer's canvas from what it last drew (`canvasDrawn`: the
 * zoom and pan of that frame, its hover and its drag), so the board under the glass is the frame the
 * canvas shows, never one ahead of it.
 *
 * While a run shows its marks (rings, badges, marks along edges), the pictures keep the graph as
 * before (`holeMode` is false): this draws no run marks. Nor while the canvas shows the line being
 * drawn or a box being dragged out.
 */
import { getCSSVar, getEdgeColor, nodeGlass } from "@/theme";
import { cssVarGeneration } from "@/theme/css-variables";
import { graphFont, graphFontFamily } from "@/theme/graph-font";
import { drawConnectors, drawNode } from "@/components/GraphCanvas/renderers/nodeRenderer";
import { DOT_RINGS, GRID_MAJOR, GRID_MINOR, dotInks, dotRadius } from "@/components/GraphCanvas/renderers/gridRenderer";
import { gridLook, type RGBA } from "@/theme/grid";
import { labelBox } from "@/utils/geometry/labelGap";
import type { GraphEdge, GraphNode, NodeRunState } from "@/components/Graph/types";
import type { NodeColorState } from "@/theme";
import { canvasDrawn, isEdgeHovered, type CanvasFrame } from "@/hooks/useCanvasRenderLoop";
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

/** The graph's element (either renderer's), kept while it is on the page. */
let graph: Element | null = null;
export function graphElement(): Element | null {
  if (!graph?.isConnected) graph = document.querySelector(GRAPH);
  return graph;
}

/** Whether pictures of the page leave the graph out: the WebGPU lane draws it from data, and no run marks show. */
let marksShown: () => boolean = () => false;
export const setMarksShown = (shown: () => boolean) => void (marksShown = shown);
export const holeMode = () => glassGpuLane() && !marksShown() && drawable(graphElement());
/**
 * A graph this draws: the SVG one, or a canvas whose last frame has nothing this leaves out (the line
 * being drawn, a box being dragged out, a run's marks), was drawn in the colours this would read
 * (not before the theme's colours were read again, a frame it has not drawn since) and at the zoom
 * the view rests at, drawn at it a second time (`steady`). While the zoom springs, every frame would
 * need every node and label painted again at its new size: the page's pictures cost less, and they
 * stay until the canvas next draws something else, so a zoom that ends costs nothing more.
 */
function drawable(element: Element | null) {
  if (element instanceof SVGSVGElement) return true;
  if (!(element instanceof HTMLCanvasElement)) return false;
  const frame = canvasDrawn.get(element);
  return (
    !!frame && !frame.drafting && !frame.selectionBox && !frame.runMarks && frame.colours === cssVarGeneration() &&
    frame.steady && frame.zoom === useGraphStore.getState().viewport.zoom
  );
}

/**
 * Whether the board may have changed: the graph's store or its motion changed (`fromStore`), or its
 * own element did. The canvas's board is what it last drew: it changes only with a new frame of it.
 */
let lastFrame: CanvasFrame | undefined;
export function graphMoved(fromStore: boolean): boolean {
  const element = graphElement();
  if (!(element instanceof HTMLCanvasElement)) return true;
  if (fromStore) return false;
  const frame = canvasDrawn.get(element);
  if (frame === lastFrame) return false;
  lastFrame = frame;
  return true;
}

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
/** A faint colour as straight rgba 0–1, as written (read back from a canvas, a colour this faint loses most of its hue to rounding). */
const unit = ([r, g, b, a]: RGBA) => [r / 255, g / 255, b / 255, a];
/** The dots' colours at a zoom, as the SVG and the canvas paint them (`dotInks`), and the depth's. */
function inks(zoom: number) {
  const look = gridLook();
  const [minor, major] = dotInks(zoom, look.dotMinor, look.dotMajor);
  return { dotMinor: unit(minor), dotMajor: unit(major), depth: unit(look.depthColour) };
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
  made = new Map(sprites.map((s) => [s.key, s as Placed]));
  atlasVersion++;
  return atlas.transferToImageBitmap();
}

/** Each sprite of the atlas by its key, and this frame's: a sprite is made once, not on every frame it is placed. */
type Placed = Sprite & { cw: number; ch: number };
let made = new Map<string, Placed>();
const sprites: Placed[] = [];
function spriteOf(key: string, make: () => Placed): Placed {
  let sprite = made.get(key);
  if (!sprite) made.set(key, (sprite = make()));
  sprites.push(sprite);
  return sprite;
}

/**
 * A weight's label as `drawWeightLabel` paints it (edgeRenderer.ts): a pill of the paper's colour and
 * the number. With no plate (`open`), the number alone on a sprite as large as the box the other views
 * leave clear of its edge's line (`labelBox`): placed, the board itself shows under it (`LABEL`), over
 * the line, as it does around it.
 */
function weightSprite(key: string, text: string, px: number, open: boolean): Placed {
  const fontSize = 12;
  const padding = 4;
  probe!.font = graphFont(600, fontSize);
  const bw = probe!.measureText(text).width + padding * 2;
  const bh = fontSize + padding * 2;
  const box = labelBox(text);
  const w = Math.ceil((open ? 2 * box.halfWidth : bw + 4) * px);
  const h = Math.ceil((open ? 2 * box.halfHeight : bh + 4) * px);
  return {
    key,
    w,
    h,
    cw: w / px,
    ch: h / px,
    paint: (ctx) => {
      ctx.scale(px, px);
      ctx.translate(w / px / 2, h / px / 2);
      ctx.font = graphFont(600, fontSize);
      if (!open) {
        ctx.fillStyle = getCSSVar("--color-paper");
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 4);
        ctx.fill();
      }
      ctx.fillStyle = getCSSVar("--color-text");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, 0, 0);
    },
  };
}

// ── The board's data ───────────────────────────────────────────────────────────────────────
let prims = new Float32Array(PRIM * 256);
/** A primitive at `i`: a (4), b (4: b.z the kind), its fill (rgba) and k (4); written in place, nothing made for it. */
function put(i: number, a0: number, a1: number, a2: number, a3: number, b0: number, b1: number, kind: number, f: number[] | null, k0 = 0, k1 = 0, k2 = 0, k3 = 0) {
  if ((i + 1) * PRIM > prims.length) {
    const more = new Float32Array(prims.length * 2);
    more.set(prims);
    prims = more;
  }
  const o = i * PRIM;
  prims[o] = a0;
  prims[o + 1] = a1;
  prims[o + 2] = a2;
  prims[o + 3] = a3;
  prims[o + 4] = b0;
  prims[o + 5] = b1;
  prims[o + 6] = kind;
  prims[o + 7] = 0;
  prims[o + 8] = f ? f[0] : 0;
  prims[o + 9] = f ? f[1] : 0;
  prims[o + 10] = f ? f[2] : 0;
  prims[o + 11] = f ? f[3] : 0;
  prims[o + 12] = k0;
  prims[o + 13] = k1;
  prims[o + 14] = k2;
  prims[o + 15] = k3;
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

/** How a node and an edge look on the board: what the renderer the board comes from draws them with. */
type NodeLook = { colorState: NodeColorState; runMark: NodeRunState | null; isSelected: boolean; isHovered: boolean; source: boolean; target: boolean; connectors: boolean };
type Look = {
  nodes: GraphNode[];
  edges: Map<number, GraphEdge[]>;
  order: Set<number>;
  /** The colour (CSS) of the edge from `from`. */
  edgeInk: (from: number, edge: GraphEdge) => string;
  /** Fills in how the node looks. */
  node: (id: number, look: NodeLook) => void;
};

/** As the SVG renderer draws the graph: from the store, as it is now. */
function storeLook(): Look {
  const s = useGraphStore.getState();
  const { nodeIds: selected, focusedEdge } = s.selection;
  const { trace, input } = s.visualization;
  return {
    nodes: s.data.nodes,
    edges: s.data.edges,
    order: s.data.stackingOrder,
    edgeInk: (from, edge) => {
      const to = edge.to;
      if (!focusedEdge && !trace.edges.size) return getEdgeColor("default");
      if (focusedEdge && ((focusedEdge.from === from && focusedEdge.to === to) || (edge.type === "undirected" && focusedEdge.from === to && focusedEdge.to === from))) return getCSSVar("--color-accent-form");
      const flags = trace.edges.get(`${from}-${to}`);
      return getEdgeColor(flags?.isUsedInCycle ? "cycle" : flags?.isUsedInShortestPath ? "path" : flags?.isUsedInTraversal ? "traversal" : "default");
    },
    node: (id, look) => {
      const flags = trace.nodes.get(id);
      look.colorState = resolveNodeVisState(id, flags, input);
      look.runMark = resolveNodeRunMark(flags, look.colorState);
      look.isSelected = selected.has(id);
      look.isHovered = look.source = look.target = look.connectors = false;
    },
  };
}

/** As the canvas drew its last frame (`useCanvasRenderLoop`): its hover, its edge being dragged out, its connectors. */
function canvasLook(f: CanvasFrame): Look {
  return {
    nodes: f.nodes,
    edges: f.edges,
    order: f.stackingOrder,
    edgeInk: (from, edge) =>
      f.isEdgeFocused(from, edge.to) || isEdgeHovered(from, edge, f.hoveredEdge) ? getCSSVar("--color-accent-form") : getEdgeColor(f.getEdgeColorState(from, edge.to)),
    node: (id, look) => {
      look.colorState = f.getNodeColorState(id);
      look.runMark = f.getNodeRunMark(id);
      look.isSelected = f.selectedNodeIds.has(id);
      look.isHovered = f.hoveredBodyNodeId === id && !!f.currentAlgorithm && !f.isVisualizing;
      look.source = f.edgeDragSource === id;
      look.target = f.edgeDragTarget === id;
      look.connectors = f.hoveredNodeId === id && !f.isVisualizing && !f.currentAlgorithm && !f.edgeDragSource;
    },
  };
}

/** The board as it is on screen now, in CSS px of the viewport; null without a graph to draw. */
export function boardData(): BoardData | null {
  const element = graphElement();
  if (!element) return null;
  const rect = boxOf(element);
  if (rect.width <= 0 || rect.height <= 0) return null;
  if (element instanceof SVGSVGElement) {
    const vb = element.viewBox.baseVal;
    if (!vb || vb.width <= 0 || vb.height <= 0) return null;
    // `preserveAspectRatio="xMidYMid slice"`: the view box covers the element, centred.
    const zoom = Math.max(rect.width / vb.width, rect.height / vb.height);
    const ox = rect.left + (rect.width - vb.width * zoom) / 2 - vb.x * zoom;
    const oy = rect.top + (rect.height - vb.height * zoom) / 2 - vb.y * zoom;
    return build(rect, boardColour(element), zoom, ox, oy, storeLook());
  }
  const frame = element instanceof HTMLCanvasElement ? canvasDrawn.get(element) : undefined;
  if (!frame) return null;
  // The canvas's centre is the graph's origin, moved by the pan, at the zoom it was drawn with; under it, the paper's colour it fills itself with.
  const ox = rect.left + frame.width / 2 + frame.pan.x * frame.zoom;
  const oy = rect.top + frame.height / 2 + frame.pan.y * frame.zoom;
  return build(rect, rgba(getCSSVar("--color-paper")), frame.zoom, ox, oy, canvasLook(frame), frame.zoom);
}

/** Where each sprite of this frame goes (its key, and its box: four numbers each). */
const placedKeys: string[] = [];
const placedBoxes: number[] = [];
/** How many of the sprites placed are weights' labels (they are placed first). */
let labelCount = 0;
/**
 * The keys last made, each kept while what it is made of stays the same: a key made afresh on every
 * frame (a dozen values in words) was most of the board's cost on a large graph.
 */
let keyed = { px: 0, paper: "", text: "", ink: "" };
const labelKeys = new Map<string | number, string>();
type NodeKey = { label: string | number; r: number; colorState: NodeColorState; runMark: NodeRunState | null; flags: number; key: string };
const nodeKeys = new Map<number, NodeKey>();
const byId = new Map<number, GraphNode>();
const look: NodeLook = { colorState: "default" as NodeColorState, runMark: null, isSelected: false, isHovered: false, source: false, target: false, connectors: false };

/** The board's primitives: graph units go to the viewport's CSS px as `ox + x * zoom`, `oy + y * zoom`. */
/** `screenZoom`: the Performance renderer's zoom, for its nodes as it draws them (`drawNode`). */
function build(rect: DOMRect, colour: number[], zoom: number, ox: number, oy: number, { nodes, edges, order, edgeInk, node: lookOf }: Look, screenZoom?: number): BoardData {
  // The sprites' pixels per CSS px: the pictures' own scale (the kit's, at most 2).
  const density = Math.min(window.devicePixelRatio || 1, 2);
  let n = 0;
  put(n++, rect.left, rect.top, rect.right, rect.bottom, 0, 0, KIND.box, colour);
  put(n++, rect.left, rect.top, rect.right, rect.bottom, 0, 0, KIND.grid, null);
  sprites.length = 0;
  placedKeys.length = 0;
  placedBoxes.length = 0;
  labelCount = 0;
  const line = (x0: number, y0: number, x1: number, y1: number, half: number, ink: number[]) =>
    put(n++, ox + x0 * zoom, oy + y0 * zoom, ox + x1 * zoom, oy + y1 * zoom, half * zoom, 0, KIND.line, ink);
  const curve = (x0: number, y0: number, cx: number, cy: number, x1: number, y1: number, half: number, ink: number[]) => {
    let px = x0;
    let py = y0;
    for (let i = 1; i <= PIECES; i++) {
      const t = i / PIECES;
      const u = 1 - t;
      const qx = u * u * x0 + 2 * u * t * cx + t * t * x1;
      const qy = u * u * y0 + 2 * u * t * cy + t * t * y1;
      line(px, py, qx, qy, half, ink);
      px = qx;
      py = qy;
    }
  };
  // Under a theme's depth a weight has no plate: the board itself shows in its box, over its edge's line (`LABEL`).
  const open = gridLook().depth;
  const LABEL = open ? [colour[0], colour[1], colour[2], 1] : null;
  const px = density * zoom;
  const paper = getCSSVar("--color-paper");
  const text = getCSSVar("--color-text");
  // (The lettering's face is in the keys too: a sprite painted in another face is never placed again. So are the theme's glass nodes, `nodeGlass`.)
  const glass = nodeGlass();
  const ink = `${getCSSVar("--color-node-stroke")}|${text}|${graphFontFamily()}|${glass ? `${glass.rim},${glass.gloss},${glass.shade},${glass.halo},${glass.haloOpacity},${glass.glossColor},${glass.shadeColor}` : ""}|${open ? "open" : ""}`;
  if (keyed.px !== px || keyed.paper !== paper || keyed.text !== text || keyed.ink !== ink) {
    keyed = { px, paper, text, ink };
    labelKeys.clear();
    nodeKeys.clear();
  }
  const label = (weight: number, x: number, y: number) => {
    let key = labelKeys.get(weight);
    if (key === undefined) labelKeys.set(weight, (key = `w|${weight}|${px}|${paper}|${ink}`));
    const sp = spriteOf(key, () => weightSprite(key, String(weight), px, open));
    placedKeys.push(key);
    placedBoxes.push(ox + x * zoom - (sp.cw * zoom) / 2, oy + y * zoom - (sp.ch * zoom) / 2, ox + x * zoom + (sp.cw * zoom) / 2, oy + y * zoom + (sp.ch * zoom) / 2);
    labelCount++;
  };
  // (Weight labels go over every edge, in the order the edges come: kept until the edges are drawn.)
  const labels: number[] = [];
  for (const id of order) {
    for (const edge of edges.get(id) ?? []) {
      const bow = bowOf(id, edge.to);
      const ink = rgba(edgeInk(id, edge));
      const weighted = edge.weight !== undefined && edge.weight !== EDGE.DEFAULT_WEIGHT;
      if (edge.type === "directed") {
        const x2 = edge.x2 + (bow?.end?.x ?? 0);
        const y2 = edge.y2 + (bow?.end?.y ?? 0);
        const control = getControlPoint(edge.x1, edge.y1, x2, y2);
        const cx = control.cx + 2 * (bow?.x ?? 0);
        const cy = control.cy + 2 * (bow?.y ?? 0);
        const angle = Math.atan2(y2 - cy, x2 - cx);
        const ex = x2 - Math.cos(angle) * 18;
        const ey = y2 - Math.sin(angle) * 18;
        curve(edge.x1, edge.y1, cx, cy, ex, ey, 1, ink);
        const nx = -Math.sin(angle) * 7;
        const ny = Math.cos(angle) * 7;
        put(n++, ox + x2 * zoom, oy + y2 * zoom, ox + (ex + nx) * zoom, oy + (ey + ny) * zoom, ox + (ex - nx) * zoom, oy + (ey - ny) * zoom, KIND.triangle, ink);
        if (weighted) labels.push(edge.weight!, (edge.x1 + 2 * cx + x2) / 4, (edge.y1 + 2 * cy + y2) / 4);
      } else {
        if (bow) curve(edge.x1, edge.y1, (edge.x1 + edge.x2) / 2 + 2 * bow.x, (edge.y1 + edge.y2) / 2 + 2 * bow.y, edge.x2, edge.y2, 1.25, ink);
        else line(edge.x1, edge.y1, edge.x2, edge.y2, 1.25, ink);
        if (weighted) labels.push(edge.weight!, (edge.x1 + edge.nodeX2) / 2 + (bow?.x ?? 0), (edge.y1 + edge.nodeY2) / 2 + (bow?.y ?? 0));
      }
    }
  }
  for (let i = 0; i < labels.length; i += 3) label(labels[i], labels[i + 1], labels[i + 2]);
  byId.clear();
  for (const node of nodes) byId.set(node.id, node);
  // (Keys of nodes long gone are let go of.)
  if (nodeKeys.size > 2 * nodes.length + 64) nodeKeys.clear();
  for (const id of order) {
    const node = byId.get(id);
    if (!node) continue;
    lookOf(id, look);
    const { colorState, runMark, isSelected, isHovered, source, target, connectors } = look;
    const reach = node.r + NODE_REACH;
    const side = Math.ceil(2 * reach * px);
    const name = node.label ?? node.id;
    const flags = +isSelected | (+isHovered << 1) | (+source << 2) | (+target << 3) | (+connectors << 4);
    let known = nodeKeys.get(id);
    if (!known || known.label !== name || known.r !== node.r || known.colorState !== colorState || known.runMark !== runMark || known.flags !== flags) {
      known = { label: name, r: node.r, colorState, runMark, flags, key: `n|${name}|${node.r}|${colorState}|${runMark}|${flags}|${px}|${ink}` };
      nodeKeys.set(id, known);
    }
    const key = known.key;
    spriteOf(key, () => ({
      key,
      w: side,
      h: side,
      cw: side / px,
      ch: side / px,
      paint: (ctx) => {
        ctx.scale(side / (2 * reach), side / (2 * reach));
        const at = { ...node, x: reach, y: reach };
        const c = ctx as unknown as CanvasRenderingContext2D;
        drawNode(c, at, { isSelected, isHovered, colorState, runMark, isEdgeCreateSource: source, isEdgeCreateTarget: target, screenZoom });
        if (connectors) drawConnectors(c, at, true);
      },
    }));
    placedKeys.push(key);
    placedBoxes.push(ox + (node.x - reach) * zoom, oy + (node.y - reach) * zoom, ox + (node.x + reach) * zoom, oy + (node.y + reach) * zoom);
  }
  const fresh = pack(sprites);
  const aw = atlas!.width;
  const ah = atlas!.height;
  for (let i = 0; i < placedKeys.length; i++) {
    const c = cells.get(placedKeys[i])!;
    const b = i * 4;
    put(n++, placedBoxes[b], placedBoxes[b + 1], placedBoxes[b + 2], placedBoxes[b + 3], 0, 0, KIND.sprite, i < labelCount ? LABEL : null, c.x / aw, c.y / ah, (c.x + c.w) / aw, (c.y + c.h) / ah);
  }
  return {
    prims: prims.slice(0, n * PRIM),
    count: n,
    grid: {
      zoom, ox, oy, width: 0.5, minor: GRID_MINOR, major: GRID_MAJOR, minorColor: rgba(getCSSVar("--color-grid-line")), majorColor: rgba(getCSSVar("--color-grid-line-major")),
      // (As the SVG and the canvas draw them: their dots, and the depth of the board's own surface.)
      dot: dotRadius(zoom), rings: DOT_RINGS.slice(1), ...inks(zoom), depthBox: [rect.left, rect.top, rect.right, rect.bottom],
    },
    atlas: fresh,
    atlasVersion,
  };
}

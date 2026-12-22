/**
 * The board in the glass.
 *
 * Clear glass bends a picture of the page behind it (the kit's page snapshot, `dom-snapshot.ts`).
 * The graph is the one thing behind the bars that changes by itself (a drag, a zoom, a pan, a run
 * step), and the snapshot keeps an SVG as an image cached by its size, so it would show the graph's
 * first frame for good. So the graph is not pictured from the page: our own canvas renderers paint
 * it, as it is on screen right now, into the glass's picture (`paintBoard`), and the glass is told
 * to take a new picture whenever the board on screen changes (`watchBoard`). Nothing polls: with
 * the board still and the pointer away, the glass draws nothing.
 *
 * The Performance renderer is a canvas already: the snapshot copies its pixels as they are, so only
 * the SVG graph is painted here. Under the bars, while the WebGPU lane draws the board from the
 * graph's data (`board-data.ts`), either renderer's graph is left out of the pictures instead.
 */
import type { ElementPainter } from "@/components/liquid-glass/dom-snapshot";
import { drawGrid } from "@/components/GraphCanvas/renderers/gridRenderer";
import { gridLook } from "@/theme/grid";
import { drawEdge } from "@/components/GraphCanvas/renderers/edgeRenderer";
import { drawNode } from "@/components/GraphCanvas/renderers/nodeRenderer";
import { drawRunBadges, drawRunEdgeMarks } from "@/components/GraphCanvas/renderers/runRenderer";
import type { EdgeColorState } from "@/theme";
import { bowOf, type EdgeBow } from "@/physics/graphMotion";
import type { GraphEdge } from "@/components/Graph/types";
import { VisualizationState } from "@/constants/visualization";
import { selectAskedEdge, useGraphStore } from "@/store/graphStore";
import { getControlPoint } from "@/utils/geometry/calc";
import { resolveNodeRunMark, resolveNodeVisState } from "@/utils/visualization/nodeVisState";
import { runMarksAt, type Run, type RunMarks } from "@/utils/visualization/runView";
import { holeHere, setMarksShown } from "./board-data";
import { watchAround } from "./observe-around";

/** The graph's element in either renderer (its accessible name). */
const GRAPH = '[aria-label="Graph canvas"]';

/** A run's marks for the step on screen, as the SVG renderer has them (`useRunMarks`), kept while the step stays. */
let marked: { run: Run; index: number; turn: boolean; asked: number | null; marks: RunMarks | null } | null = null;
// (The board from data draws no run marks, so pictures keep the graph while they show.)
setMarksShown(() => marksOnScreen() !== null);
function marksOnScreen(): RunMarks | null {
  const s = useGraphStore.getState();
  const { run, index } = s.visualization.step;
  if (s.visualization.state !== VisualizationState.RUNNING || run.ends.length === 0) return null;
  const turn = s.visualization.runIt?.turn?.limit === index;
  const asked = selectAskedEdge(s);
  if (marked && marked.run === run && marked.index === index && marked.turn === turn && marked.asked === asked) return marked.marks;
  const marks = runMarksAt(run, index, { turn });
  const checked = asked === null ? null : run.events[asked];
  if (checked && (checked.type === "relax" || checked.type === "skip")) marks.edges.push({ from: checked.from, to: checked.to, kind: "ask" });
  marked = { run, index, turn, asked, marks };
  return marks;
}

/**
 * How far past its line an edge's drawing reaches (its arrowhead, its weight's label), and past its
 * circle a node's (its rings and shadow), in graph units: what lies further from the painted part
 * than this is not drawn at all.
 */
const EDGE_REACH = 32;
const NODE_REACH = 32;
type Area = { x0: number; y0: number; x1: number; y1: number };
/** Whether an edge (its ends, as bowed this frame, and the point its curve bends towards) can reach `area`. */
function edgeReaches(edge: GraphEdge, bow: EdgeBow | null, area: Area) {
  const x2 = edge.x2 + (bow?.end?.x ?? 0);
  const y2 = edge.y2 + (bow?.end?.y ?? 0);
  const bend = edge.type === "directed" ? getControlPoint(edge.x1, edge.y1, x2, y2) : { cx: (edge.x1 + x2) / 2, cy: (edge.y1 + y2) / 2 };
  const cx = bend.cx + 2 * (bow?.x ?? 0);
  const cy = bend.cy + 2 * (bow?.y ?? 0);
  return (
    Math.max(edge.x1, x2, cx, edge.nodeX2) + EDGE_REACH > area.x0 &&
    Math.min(edge.x1, x2, cx, edge.nodeX2) - EDGE_REACH < area.x1 &&
    Math.max(edge.y1, y2, cy, edge.nodeY2) + EDGE_REACH > area.y0 &&
    Math.min(edge.y1, y2, cy, edge.nodeY2) - EDGE_REACH < area.y1
  );
}

/**
 * Paints the SVG graph where it is on screen, with our canvas renderers, into a glass's picture of
 * the page: the grid, edges (bowed as they are this frame), a run's marks, nodes in their run state.
 * Only what lies in `region` is painted, and only the edges and nodes that reach it are drawn.
 * Returns false for any other element (the snapshot paints it).
 */
export const paintBoard: ElementPainter = (element, ctx, { origin, region, opacity }) => {
  // The canvas renderer's graph is left out too while the lane draws it from data (the same hole as below); otherwise the snapshot copies its pixels.
  if (element instanceof HTMLCanvasElement && element.matches(GRAPH)) {
    if (!holeHere()) return false;
    const rect = element.getBoundingClientRect();
    const r = region ?? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
    const x0 = Math.max(rect.left, r.left);
    const y0 = Math.max(rect.top, r.top);
    const x1 = Math.min(rect.right, r.right);
    const y1 = Math.min(rect.bottom, r.bottom);
    if (x1 > x0 && y1 > y0) ctx.clearRect(x0 - origin.left, y0 - origin.top, x1 - x0, y1 - y0);
    return true;
  }
  if (!(element instanceof SVGSVGElement) || !element.matches(GRAPH)) return false;
  const vb = element.viewBox.baseVal;
  const rect = element.getBoundingClientRect();
  if (!vb || vb.width <= 0 || vb.height <= 0 || rect.width <= 0 || rect.height <= 0) return true;
  // `preserveAspectRatio="xMidYMid slice"`: the view box covers the element, centred.
  const zoom = Math.max(rect.width / vb.width, rect.height / vb.height);
  const left = rect.left + (rect.width - vb.width * zoom) / 2;
  const top = rect.top + (rect.height - vb.height * zoom) / 2;
  // The part of the graph to paint: the element, cut to the region.
  const r = region ?? { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
  const x0 = Math.max(rect.left, r.left);
  const y0 = Math.max(rect.top, r.top);
  const x1 = Math.min(rect.right, r.right);
  const y1 = Math.min(rect.bottom, r.bottom);
  if (x1 <= x0 || y1 <= y0) return true;
  // (WebGPU lane) The graph is left out of the band, and what the page painted under it: the lane draws the board there from data.
  if (holeHere()) {
    ctx.clearRect(x0 - origin.left, y0 - origin.top, x1 - x0, y1 - y0);
    return true;
  }

  const s = useGraphStore.getState();
  const { nodes, edges, stackingOrder } = s.data;
  const { nodeIds: selected, focusedEdge } = s.selection;
  const { trace, input } = s.visualization;
  const marks = marksOnScreen();

  ctx.save();
  ctx.globalAlpha = opacity;
  ctx.beginPath();
  ctx.rect(x0 - origin.left, y0 - origin.top, x1 - x0, y1 - y0);
  ctx.clip();
  // Graph units to the picture's: the view box's corner at its place on screen, scaled by the zoom.
  ctx.translate(left - origin.left, top - origin.top);
  ctx.scale(zoom, zoom);
  ctx.translate(-vb.x, -vb.y);
  // The grid of the painted part only (the renderer covers the viewport it is given).
  const centre = { x: vb.x + ((x0 + x1) / 2 - left) / zoom, y: vb.y + ((y0 + y1) / 2 - top) / zoom };
  const viewport = { zoom, pan: { x: -centre.x, y: -centre.y }, width: x1 - x0, height: y1 - y0 };
  // (Zooming while the view's zoom is on its way to the one asked for: pictures are taken on each frame of a zoom.)
  drawGrid(ctx, viewport, Math.abs(zoom / s.viewport.zoom - 1) > 1e-6);
  // Under a theme's depth a weight has no plate: its line stops short of it.
  const open = gridLook().depth;

  const order = [...stackingOrder];
  const edgeState = (from: number, to: number): EdgeColorState => {
    const flags = trace.edges.get(`${from}-${to}`);
    return flags?.isUsedInCycle ? "cycle" : flags?.isUsedInShortestPath ? "path" : flags?.isUsedInTraversal ? "traversal" : "default";
  };
  const focused = (from: number, to: number, undirected: boolean) =>
    !!focusedEdge && ((focusedEdge.from === from && focusedEdge.to === to) || (undirected && focusedEdge.from === to && focusedEdge.to === from));
  // The painted part in graph units.
  const area: Area = { x0: vb.x + (x0 - left) / zoom, y0: vb.y + (y0 - top) / zoom, x1: vb.x + (x1 - left) / zoom, y1: vb.y + (y1 - top) / zoom };
  for (const id of order) {
    for (const edge of edges.get(id) ?? []) {
      const bow = bowOf(id, edge.to);
      if (!edgeReaches(edge, bow, area)) continue;
      drawEdge(ctx, edge, { colorState: edgeState(id, edge.to), isFocused: focused(id, edge.to, edge.type === "undirected"), bow, open });
    }
  }
  if (marks) drawRunEdgeMarks(ctx, marks, nodes, edges, zoom, open);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const id of order) {
    const node = byId.get(id);
    if (!node) continue;
    const reach = node.r + NODE_REACH;
    if (node.x + reach < area.x0 || node.x - reach > area.x1 || node.y + reach < area.y0 || node.y - reach > area.y1) continue;
    const flags = trace.nodes.get(id);
    const colorState = resolveNodeVisState(id, flags, input);
    drawNode(ctx, node, { isSelected: selected.has(id), isHovered: false, colorState, runMark: resolveNodeRunMark(flags, colorState) });
  }
  if (marks) drawRunBadges(ctx, marks, nodes, zoom);
  ctx.restore();
  return true;
};

/**
 * Calls `changed` whenever the board on screen changes: anything in the graph's part of the page
 * (an SVG attribute, a node added, the view box following the zoom and pan springs, a canvas
 * redrawn). Changes elsewhere (the bars themselves, which the glass writes to) are left out.
 * `where`: the elements that changed, the graph's own apart (`inGraph`).
 *
 * While the lane draws the graph from data (`holed`), the graph's insides are not watched (its
 * store and its motion say when it changes), only its element's own attributes (`watchAround`);
 * `rewire` follows `holed` when it changes.
 */
export function watchBoard(changed: (where: Set<Element>, inGraph: Set<Element>) => void, holed: () => boolean): { rewire: () => void; stop: () => void } {
  const main = document.querySelector("main");
  if (!main) return { rewire: () => {}, stop: () => {} };
  return watchAround(
    main,
    () => (holed() ? document.querySelector(GRAPH) : null),
    (records) => {
      const graph = document.querySelector(GRAPH);
      const board = graph?.closest("main > *");
      // (`inert` shows nothing: a popup that opens makes the board inert, and lets it go as it closes.)
      if (!board) return;
      // (The elements that changed, for the pictures of the page: see `repicture`.)
      const where = new Set<Element>();
      const inGraph = new Set<Element>();
      for (const record of records) {
        if (!board.contains(record.target) || (record.type === "attributes" && record.attributeName === "inert")) continue;
        const element = record.target instanceof Element ? record.target : record.target.parentElement;
        if (element) (graph!.contains(element) ? inGraph : where).add(element);
      }
      if (where.size || inGraph.size) changed(where, inGraph);
    },
    true,
  );
}

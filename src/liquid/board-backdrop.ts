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
 * the SVG graph is painted here.
 */
import type { ElementPainter } from "@/components/liquid-glass/dom-snapshot";
import { drawGrid } from "@/components/GraphCanvas/renderers/gridRenderer";
import { drawEdge } from "@/components/GraphCanvas/renderers/edgeRenderer";
import { drawNode } from "@/components/GraphCanvas/renderers/nodeRenderer";
import { drawRunBadges, drawRunEdgeMarks } from "@/components/GraphCanvas/renderers/runRenderer";
import type { EdgeColorState } from "@/theme";
import { bowOf } from "@/physics/graphMotion";
import { VisualizationState } from "@/constants/visualization";
import { selectAskedEdge, useGraphStore } from "@/store/graphStore";
import { resolveNodeRunMark, resolveNodeVisState } from "@/utils/visualization/nodeVisState";
import { runMarksAt, type Run, type RunMarks } from "@/utils/visualization/runView";

/** The graph's element in either renderer (its accessible name). */
const GRAPH = '[aria-label="Graph canvas"]';

/** A run's marks for the step on screen, as the SVG renderer has them (`useRunMarks`), kept while the step stays. */
let marked: { run: Run; index: number; turn: boolean; asked: number | null; marks: RunMarks | null } | null = null;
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
 * Paints the SVG graph where it is on screen, with our canvas renderers, into a glass's picture of
 * the page: the grid, edges (bowed as they are this frame), a run's marks, nodes in their run state.
 * Only what lies in `region` is painted. Returns false for any other element (the snapshot paints it).
 */
export const paintBoard: ElementPainter = (element, ctx, { origin, region, opacity }) => {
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
  drawGrid(ctx, viewport);

  const order = [...stackingOrder];
  const edgeState = (from: number, to: number): EdgeColorState => {
    const flags = trace.edges.get(`${from}-${to}`);
    return flags?.isUsedInCycle ? "cycle" : flags?.isUsedInShortestPath ? "path" : flags?.isUsedInTraversal ? "traversal" : "default";
  };
  const focused = (from: number, to: number, undirected: boolean) =>
    !!focusedEdge && ((focusedEdge.from === from && focusedEdge.to === to) || (undirected && focusedEdge.from === to && focusedEdge.to === from));
  for (const id of order) {
    for (const edge of edges.get(id) ?? []) {
      drawEdge(ctx, edge, { colorState: edgeState(id, edge.to), isFocused: focused(id, edge.to, edge.type === "undirected"), bow: bowOf(id, edge.to) });
    }
  }
  if (marks) drawRunEdgeMarks(ctx, marks, nodes, edges, zoom);
  const byId = new Map(nodes.map((node) => [node.id, node]));
  for (const id of order) {
    const node = byId.get(id);
    if (!node) continue;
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
 */
export function watchBoard(changed: () => void): () => void {
  const main = document.querySelector("main");
  if (!main) return () => {};
  const observer = new MutationObserver((records) => {
    const board = document.querySelector(GRAPH)?.closest("main > *");
    if (board && records.some((record) => board.contains(record.target))) changed();
  });
  observer.observe(main, { subtree: true, childList: true, attributes: true, characterData: true });
  return () => observer.disconnect();
}

/**
 * A run's state drawn on the Canvas renderer, as the SVG renderer draws it (`Graph/RunMarks.tsx`):
 * best-so-far parent links, a depth-first search's branch and this step's edge or loop (under the nodes),
 * then value badges (over them).
 */
import type { GraphEdge, GraphNode } from "../../Graph/types";
import type { NodeBadge, RunMarks } from "@/utils/visualization/runView";
import { getCSSVar } from "@/theme";
import { graphFont, graphPlateWidth } from "@/theme/graph-font";
import { aroundLabel, traceStroke, type Stroke } from "@/utils/geometry/labelGap";
import {
  MARK_STYLE, VALUE_BADGE, isQuiet, isStepEdge, markGeometry, markScale, num, orderMarks, type MarkGeometry,
} from "../../Graph/runMarkShapes";

/** Length of a directed edge's arrowhead, which the canvas draws its curve up to (see `edgeRenderer.ts`). */
const ARROW = 18;

/**
 * A mark's line along the edge as the canvas draws it: a directed curve ends at its arrowhead's base.
 * `gap`: the box of a weight's label with no plate, which the line stops short of.
 */
const strokeLine = (ctx: CanvasRenderingContext2D, { x1, y1, x2, y2, cx, cy }: MarkGeometry["line"], gap?: { x: number; y: number; halfWidth: number }) => {
  let stroke: Stroke = { x1, y1, x2, y2 };
  if (cx !== undefined && cy !== undefined) {
    const angle = Math.atan2(y2 - cy, x2 - cx);
    stroke = { x1, y1, cx, cy, x2: x2 - Math.cos(angle) * ARROW, y2: y2 - Math.sin(angle) * ARROW };
  }
  ctx.beginPath();
  traceStroke(ctx, gap ? aroundLabel(stroke, gap.x, gap.y, gap.halfWidth, 10) : [stroke]);
  ctx.stroke();
};

/**
 * Parent links, the branch and the edge this step used, with their chevrons and weights. `open`: a
 * weight's label not on this step's edge has no plate, the board's own surface showing under it (its
 * line stops short of it instead).
 */
export function drawRunEdgeMarks(
  ctx: CanvasRenderingContext2D,
  marks: RunMarks,
  nodes: GraphNode[],
  edges: Map<number, GraphEdge[]>,
  zoom: number,
  open = false,
): void {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const k = markScale(zoom);
  const drawn = orderMarks(marks.edges).flatMap(({ mark, chevron }) => {
    const g = markGeometry(mark, byId, edges);
    return g ? [{ mark, chevron, g }] : [];
  });
  for (const { mark, chevron, g } of drawn) {
    const style = MARK_STYLE[mark.kind];
    const change = mark.kind === "change";
    const ask = mark.kind === "ask";
    // (A weight without a plate: the mark's line stops short of it, and the edge's own label shows, written once.)
    const gap = open && !ask && !change && g.weight !== null
      ? { ...g.label, halfWidth: graphPlateWidth(String(g.weight), 12) / 2 } : undefined;
    ctx.save();
    ctx.globalAlpha = style.opacity ?? 1;
    ctx.strokeStyle = getCSSVar(style.stroke);
    ctx.lineWidth = style.width;
    ctx.lineCap = style.dash ? "butt" : "round";
    ctx.setLineDash(style.dash ?? []);
    strokeLine(ctx, g.line, gap);
    ctx.restore();

    // (A chevron in the label's box that the mark's own plate would cover is left out.)
    const covered = !!gap && !isQuiet(mark.kind) && Math.abs(g.chevron.x - gap.x) <= gap.halfWidth + 1 && Math.abs(g.chevron.y - gap.y) <= 11;
    if (chevron && (!g.directed || g.against) && !covered) {
      const size = 5 * k;
      ctx.save();
      ctx.translate(g.chevron.x, g.chevron.y);
      ctx.rotate(g.chevron.angle);
      ctx.beginPath();
      ctx.moveTo(-size, -size * 0.8);
      ctx.lineTo(size * 0.6, 0);
      ctx.lineTo(-size, size * 0.8);
      ctx.strokeStyle = getCSSVar(isStepEdge(mark.kind) ? style.stroke : "--color-edge-traversal");
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.restore();
    }

    // The weight stays readable over the drawn edge; on this step's edge it is part of the change. The edge a
    // question asks about always shows its weight, even the 1 the graph leaves unwritten.
    if (ask || (g.weight !== null && !isQuiet(mark.kind) && !gap)) {
      ctx.save();
      ctx.fillStyle = getCSSVar(ask ? "--color-state-current" : change ? "--color-state-change" : "--color-paper");
      ctx.beginPath();
      // (24 px in the brand face; as wide as the number in a theme's own: see graph-font.ts.)
      const plate = graphPlateWidth(String(ask ? g.cost : g.weight), 12);
      ctx.roundRect(g.label.x - plate / 2, g.label.y - 10, plate, 20, 4);
      ctx.fill();
      ctx.font = graphFont(600, 12);
      ctx.fillStyle = getCSSVar(ask ? "--color-paper" : change ? "--color-state-change-text" : "--color-text");
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(String(ask ? g.cost : g.weight), g.label.x, g.label.y);
      ctx.restore();
    }
  }
}

/** Value badges (every node, ∞ until reached). */
export function drawRunBadges(ctx: CanvasRenderingContext2D, marks: RunMarks, nodes: GraphNode[], zoom: number): void {
  const k = markScale(zoom);
  const mono = getCSSVar("--font-mono");
  for (const node of nodes) {
    const badge: NodeBadge = marks.nodes.get(node.id) ?? { changed: false };
    if (marks.valued) drawValueBadge(ctx, node, badge, k, mono);
  }
}

/** A value beside a node; when this step lowered it, the old value struck through, then the new one. */
function drawValueBadge(ctx: CanvasRenderingContext2D, node: GraphNode, badge: NodeBadge, k: number, mono: string) {
  const text = num(badge.value);
  const oldText = badge.changed && badge.old !== undefined ? num(badge.old) : undefined;
  const changed = oldText !== undefined;
  const width = VALUE_BADGE.width(text, oldText);
  const h = VALUE_BADGE.height;
  const at = VALUE_BADGE.at(node);
  ctx.save();
  ctx.translate(at.x, at.y);
  ctx.scale(k, k);
  ctx.beginPath();
  ctx.roundRect(-width / 2, -h / 2, width, h, h / 2);
  ctx.fillStyle = getCSSVar(changed ? "--color-state-change" : "--color-badge");
  ctx.fill();
  if (!changed) {
    ctx.strokeStyle = getCSSVar("--color-badge-line");
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.textBaseline = "middle";
  const textColor = getCSSVar(changed ? "--color-state-change-text" : badge.value === undefined ? "--color-text-muted" : "--color-badge-text");
  const bold = `700 ${VALUE_BADGE.fontSize}px ${mono}`;
  if (!changed) {
    ctx.font = bold;
    ctx.textAlign = "center";
    ctx.fillStyle = textColor;
    ctx.fillText(text, 0, 0.5);
  } else {
    // Old value (lighter, struck through), then " → new", centred together.
    const light = `500 ${VALUE_BADGE.fontSize}px ${mono}`;
    const rest = ` → ${text}`;
    ctx.font = light;
    const oldWidth = ctx.measureText(oldText).width;
    ctx.font = bold;
    const restWidth = ctx.measureText(rest).width;
    let x = -(oldWidth + restWidth) / 2;
    ctx.textAlign = "left";
    ctx.fillStyle = textColor;
    ctx.globalAlpha = 0.75;
    ctx.font = light;
    ctx.fillText(oldText, x, 0.5);
    ctx.fillRect(x, -1.6, oldWidth, 1.2);
    ctx.globalAlpha = 1;
    x += oldWidth;
    ctx.font = bold;
    ctx.fillText(rest, x, 0.5);
  }
  ctx.restore();
}

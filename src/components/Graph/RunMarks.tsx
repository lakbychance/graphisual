/**
 * A run's state drawn on the graph by the SVG renderer: value badges (the old value struck through
 * when this step lowered it), best-so-far parent links and the edge this step used; for a
 * depth-first search, the branch it is on. Who waits, who is being worked on and who is done is the
 * nodes' own drawing (`rolesAt`). Only what this step changed is emphasised: a badge it changed and
 * the edge it used carry the change colour (the cycle colour for the edge that closes cycle
 * detection's loop; dashed for the edge Kruskal's skips). The Canvas renderer draws the same (`runRenderer.ts`).
 *
 * Badges keep a readable size on screen whatever the zoom (they scale by 1 / zoom, within limits).
 */
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import type { GraphEdge, GraphNode } from "./types";
import type { GraphLayers } from "./Graph";
import { selectAskedEdge, selectStepIndex, selectStepRun, useGraphStore } from "@/store/graphStore";
import { VisualizationState } from "@/constants/visualization";
import { useGraphPlates } from "@/theme/graph-font";
import { useGridLook } from "@/theme/grid";
import { aroundLabel, strokePath } from "@/utils/geometry/labelGap";
import { runMarksAt, type NodeBadge, type RunMarks } from "@/utils/visualization/runView";
import {
  MARK_STYLE, VALUE_BADGE, isQuiet, isStepEdge, linePath, markGeometry, markScale, num, orderMarks, type DrawnMark,
} from "./runMarkShapes";

/** What the graph carries during a run. */
export interface MarkOptions {
  /** Value badges: on every node (∞ included), only on reached nodes, or none. */
  values: "all" | "reached" | "none";
}

/** The app's set: a value on every node from the start. */
export const APP_MARKS: MarkOptions = { values: "all" };

/**
 * The step on screen's marks, or null outside a run (badges are never shown while editing) or when not
 * `wanted`. While Bellman-Ford's Run it waits at a question about an edge, that edge is marked too (`ask`).
 */
export function useRunMarks(wanted = true): { index: number; marks: RunMarks } | null {
  const run = useGraphStore(selectStepRun);
  const index = useGraphStore(selectStepIndex);
  const running = useGraphStore((s) => s.visualization.state === VisualizationState.RUNNING);
  const asked = useGraphStore(selectAskedEdge);
  const turn = useGraphStore((s) => s.visualization.runIt?.turn?.limit === index);
  if (!wanted || !running || run.ends.length === 0) return null;
  // At a learner's Run it turn, topological sort marks no change (D81).
  const marks = runMarksAt(run, index, { turn });
  const checked = asked === null ? null : run.events[asked];
  if (checked && (checked.type === "relax" || checked.type === "skip")) marks.edges.push({ from: checked.from, to: checked.to, kind: "ask" });
  return { index, marks };
}

export interface MarkLayerProps {
  /** The step shown, so a changed badge pops in again on every step. */
  step: number;
  valued: boolean;
  badges: ReadonlyMap<number, NodeBadge>;
  marks: readonly DrawnMark[];
  nodes: GraphNode[];
  edges: Map<number, GraphEdge[]>;
  options: MarkOptions;
  zoom: number;
}

/** The two drawing layers for `Graph`: edge marks under the nodes, badges over them. */
export function markLayers(props: MarkLayerProps): GraphLayers {
  return { under: <EdgeMarks {...props} />, over: <NodeMarks {...props} /> };
}

/** A small arrowhead at (x, y) pointing along `angle`. */
const Chevron = ({ x, y, angle, size, color }: { x: number; y: number; angle: number; size: number; color: string }) => (
  <path
    d={`M${-size} ${-size * 0.8} L${size * 0.6} 0 L${-size} ${size * 0.8}`}
    transform={`translate(${x} ${y}) rotate(${(angle * 180) / Math.PI})`}
    fill="none"
    stroke={color}
    strokeWidth={2.5}
    strokeLinecap="round"
    strokeLinejoin="round"
  />
);

function EdgeMarks({ marks, nodes, edges, zoom }: MarkLayerProps) {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const k = markScale(zoom);
  const plateOf = useGraphPlates();
  // Under a theme's depth a weight has no plate: a mark's line stops short of it (`aroundLabel`).
  const open = useGridLook().depth;
  const drawn = orderMarks(marks).flatMap(({ mark, chevron }) => {
    const g = markGeometry(mark, byId, edges);
    return g ? [{ mark, chevron, g }] : [];
  });
  return (
    <g className="pointer-events-none" aria-hidden="true">
      {drawn.map(({ mark, chevron, g }) => {
        const style = MARK_STYLE[mark.kind];
        const change = mark.kind === "change";
        const ask = mark.kind === "ask";
        // (A weight without a plate: the mark's line stops short of it, and the edge's own label shows, written once.)
        const gap = open && !ask && !change && g.weight !== null;
        const half = gap ? plateOf(String(g.weight)) / 2 : 0;
        const d = gap ? strokePath(aroundLabel(g.line, g.label.x, g.label.y, half, 10)) : linePath(g.line);
        // (A chevron in the label's box that the mark's own plate would cover is left out.)
        const covered = gap && !isQuiet(mark.kind) && Math.abs(g.chevron.x - g.label.x) <= half + 1 && Math.abs(g.chevron.y - g.label.y) <= 11;
        const stroke = `var(${style.stroke})`;
        // The weight's plate: 24 px in the brand face, as wide as the number in a theme's own (graph-font.ts).
        const plate = plateOf(String(ask ? g.cost : g.weight));
        return (
          <g key={`${mark.kind}-${mark.from}-${mark.to}`}>
            <path
              d={d}
              fill="none"
              stroke={stroke}
              strokeWidth={style.width}
              strokeDasharray={style.dash?.join(" ")}
              strokeOpacity={style.opacity ?? 1}
              strokeLinecap={style.dash ? "butt" : "round"}
            />
            {chevron && (!g.directed || g.against) && !covered && (
              <Chevron x={g.chevron.x} y={g.chevron.y} angle={g.chevron.angle} size={5 * k}
                color={isStepEdge(mark.kind) ? stroke : "var(--color-edge-traversal)"} />
            )}
            {/* The weight stays readable over the drawn edge; on this step's edge it is part of the change. The edge a
                question asks about always shows its weight, even the 1 the graph leaves unwritten. */}
            {(ask || (g.weight !== null && !isQuiet(mark.kind) && !gap)) && (
              <g transform={`translate(${g.label.x} ${g.label.y})`}>
                <rect x={-plate / 2} y={-10} width={plate} height={20} rx={4} fill={ask ? "var(--color-state-current)" : change ? "var(--color-state-change)" : "var(--color-paper)"} />
                <text textAnchor="middle" dominantBaseline="central" className="font-semibold text-sm lg:text-xs"
                  fill={ask ? "var(--color-paper)" : change ? "var(--color-state-change-text)" : "var(--color-text)"}>{ask ? g.cost : g.weight}</text>
              </g>
            )}
          </g>
        );
      })}
    </g>
  );
}

function NodeMarks({ step, valued, badges, nodes, options, zoom }: MarkLayerProps) {
  const reduced = !!useReducedMotion();
  const k = markScale(zoom);
  return (
    <g className="pointer-events-none select-none" aria-hidden="true">
      {nodes.map((node) => (
        <NodeBadges key={node.id} node={node} badge={badges.get(node.id) ?? { changed: false }} options={options}
          k={k} reduced={reduced} step={step} valued={valued} />
      ))}
    </g>
  );
}

function NodeBadges({ node, badge, options, k, reduced, step, valued }: {
  node: GraphNode; badge: NodeBadge; options: MarkOptions; k: number; reduced: boolean; step: number; valued: boolean;
}) {
  const pop = badge.changed && !reduced
    ? { initial: { opacity: 0, scale: 0.6 }, animate: { opacity: 1, scale: 1 }, transition: { duration: 0.18, ease: "easeOut" as const } }
    : {};
  const showValue = valued && (options.values === "all" || (options.values === "reached" && badge.value !== undefined));
  const at = VALUE_BADGE.at(node);

  return (
    <g>
      {showValue && (
        <m.g key={`v-${step}-${badge.changed}`} {...pop} style={{ transformOrigin: `${at.x}px ${at.y}px` }}>
          <g transform={`translate(${at.x} ${at.y}) scale(${k})`}>
            <ValueBadge text={num(badge.value)} old={badge.changed ? badge.old : undefined} muted={badge.value === undefined} />
          </g>
        </m.g>
      )}
    </g>
  );
}

/** A value beside a node; when this step lowered it, the old value struck through, then the new one. */
function ValueBadge({ text, old, muted }: { text: string; old?: number; muted: boolean }) {
  const oldText = old === undefined ? undefined : num(old);
  const changed = oldText !== undefined;
  const width = VALUE_BADGE.width(text, oldText);
  const h = VALUE_BADGE.height;
  return (
    <g>
      <rect
        x={-width / 2}
        y={-h / 2}
        width={width}
        height={h}
        rx={h / 2}
        fill={changed ? "var(--color-state-change)" : "var(--color-badge)"}
        stroke={changed ? "none" : "var(--color-badge-line)"}
        strokeWidth={1}
      />
      <text textAnchor="middle" dominantBaseline="central" fontSize={VALUE_BADGE.fontSize} fontWeight={700} className="font-mono"
        fill={changed ? "var(--color-state-change-text)" : muted ? "var(--color-text-muted)" : "var(--color-badge-text)"}>
        {changed ? (
          <>
            <tspan textDecoration="line-through" fontWeight={500} opacity={0.75}>{oldText}</tspan>
            <tspan> → {text}</tspan>
          </>
        ) : text}
      </text>
    </g>
  );
}

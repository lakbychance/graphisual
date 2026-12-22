import { memo } from "react";
import { getControlPoint } from "../../../utils/geometry/calc";
import { dashOf, useEdgeBow } from "@/physics/graphMotion";
import { GraphEdge } from "../types";
import { cn } from "@/lib/utils";
import { useGraphStore, selectIsEdgeFocused, selectIsAwaitingEdgePick } from "../../../store/graphStore";
import { useShallow } from "zustand/shallow";
import { EDGE } from "../../../constants/graph";
import { useGraphPlates } from "@/theme/graph-font";
import { useGridLook } from "@/theme/grid";
import { aroundLabel, strokePath, type Stroke } from "@/utils/geometry/labelGap";
import { useNodeGlass } from "@/theme";
import { NODE_GLASS } from "../../../constants/ui";

/** A theme's glow under a focused edge (`nodeGlass`): the line stroked wider and fainter beneath it; nothing in a theme without one. */
const FocusGlow = ({ d, width }: { d: string; width: number }) => {
  const glass = useNodeGlass();
  if (!glass || glass.halo <= 0) return null;
  return (
    <>
      {NODE_GLASS.EDGE_HALO.map(([extra, share]) => (
        <path
          key={extra}
          d={d}
          fill="none"
          stroke={glass.haloColor}
          strokeOpacity={glass.haloOpacity * share}
          strokeWidth={width + extra * glass.halo}
          strokeLinecap="round"
          className="pointer-events-none"
        />
      ))}
    </>
  );
};

const drawn = new WeakMap<GraphEdge, { path: string; x: number; y: number; half: number; d: string }>();
/** The edge's path stopping short of its label's box, kept while the edge, its path and its label stay the same (every edge is drawn again on each frame of a drag). */
function pathAround(edge: GraphEdge, path: string, stroke: Stroke, x: number, y: number, half: number): string {
  const kept = drawn.get(edge);
  if (kept && kept.path === path && kept.x === x && kept.y === y && kept.half === half) return kept.d;
  const d = strokePath(aroundLabel(stroke, x, y, half, 10));
  drawn.set(edge, { path, x, y, half, d });
  return d;
}

/**
 * An edge's weight on a plate. `passThrough`: a click on it reaches the edge (while Kruskal's Run it
 * waits for an edge). `open`: the plate is left clear, the board's own surface showing (the line stops
 * short of the label instead: `aroundLabel`).
 */
const WeightLabel = ({ centerX, centerY, weight, plate, passThrough = false, open = false }: { centerX: number; centerY: number; weight: number; plate: number; passThrough?: boolean; open?: boolean }) => {
  return (
  <g className={passThrough ? "pointer-events-none" : undefined}>
    <rect
      x={centerX - plate / 2}
      y={centerY - 10}
      width={plate}
      height={20}
      fill={open ? "transparent" : "var(--color-paper)"}
      rx={4}
    />
    <text
      className="pointer-events-none select-none font-semibold text-sm [-webkit-user-select:none] [-moz-user-select:none] [-ms-user-select:none] lg:text-xs"
      style={{ fill: 'var(--color-text)' }}
      x={centerX}
      y={centerY}
      textAnchor="middle"
      dominantBaseline="central"
    >
      {weight}
    </text>
  </g>
  );
};

interface EdgeProps {
  edge: GraphEdge;
  sourceNodeId: number;
  isVisualizing: boolean;
  onEdgeClick: (edge: GraphEdge, fromNodeId: number, clickPosition: { x: number; y: number }) => void;
}

export const Edge = memo(function Edge({
  edge,
  sourceNodeId,
  isVisualizing,
  onEdgeClick,
}: EdgeProps) {
  // Subscribe to THIS edge's visualization flags only. Each step rebuilds every flags object, so
  // compare their contents: an edge whose look this step leaves alone is not redrawn.
  const visFlags = useGraphStore(useShallow((state) =>
    state.visualization.trace.edges.get(`${sourceNodeId}-${edge.to}`)
  ));

  // Subscribe to keyboard focus state for this edge
  const isFocused = useGraphStore(selectIsEdgeFocused(sourceNodeId, edge.to));
  // Kruskal's Run it: while the run waits for the learner to pick an edge, a click on this one picks it.
  const pickable = useGraphStore(selectIsAwaitingEdgePick);

  // While an end of this edge is moving, its middle lags behind by `bow` (null at rest).
  const bow = useEdgeBow(sourceNodeId, edge.to);
  const bowX = bow?.x ?? 0;
  const bowY = bow?.y ?? 0;

  // An edge that was just drawn (always directed) starts where the drafted line ended and with its dashes, and settles from there.
  const x2 = edge.x2 + (bow?.end?.x ?? 0);
  const y2 = edge.y2 + (bow?.end?.y ?? 0);
  const dash = dashOf(bow)?.join(" ");

  const control = getControlPoint(edge.x1, edge.y1, x2, y2);
  const c1x = control.cx + 2 * bowX;
  const c1y = control.cy + 2 * bowY;
  const directedPath = `M${edge.x1} ${edge.y1} Q${c1x} ${c1y} ${x2} ${y2}`;
  const undirectedPath = bow
    ? `M${edge.x1},${edge.y1} Q${(edge.x1 + edge.x2) / 2 + 2 * bowX},${(edge.y1 + edge.y2) / 2 + 2 * bowY} ${edge.x2},${edge.y2}`
    : `M${edge.x1},${edge.y1} L${edge.x2},${edge.y2}`;

  // Under a theme's depth the weight has no plate: the drawn line stops at its label's box (the hit area stays whole).
  const open = useGridLook().depth;
  const weighted = edge.weight !== undefined && edge.weight !== EDGE.DEFAULT_WEIGHT;
  // (24 px in the brand face; as wide as the number in a theme's own: see graph-font.ts.)
  const plateOf = useGraphPlates();
  const plate = weighted ? plateOf(String(edge.weight)) : 0;
  const drawnPath = (path: string, stroke: Stroke, x: number, y: number) =>
    open && weighted ? pathAround(edge, path, stroke, x, y, plate / 2) : path;

  // Generate edge key - includes type and marker to force Safari to repaint SVG markers
  const getEdgeKey = (markerId?: string) => {
    const base = `${sourceNodeId}-${edge.to}-${edge.type}`;
    return markerId ? `${base}-${markerId}` : base;
  };

  const getEdgeColor = () => {
    if (isFocused) return "var(--color-accent-form)";
    if (visFlags?.isUsedInCycle) return "var(--color-edge-cycle)";
    if (visFlags?.isUsedInShortestPath) return "var(--color-edge-path)";
    if (visFlags?.isUsedInTraversal) return "var(--color-edge-traversal)";
    return "var(--color-edge-default)";
  };

  const getArrowMarkerId = () => {
    if (isFocused) return "arrowhead-focused";
    if (visFlags?.isUsedInCycle) return "arrowhead-cycle";
    if (visFlags?.isUsedInShortestPath) return "arrowhead-path";
    if (visFlags?.isUsedInTraversal) return "arrowhead-traversal";
    return "arrowhead-default";
  };

  const edgeColor = getEdgeColor();
  const arrowMarkerId = getArrowMarkerId();
  const hoverColor = "var(--color-accent-form)";

  const handleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (pickable) {
      useGraphStore.getState().pickEdge(sourceNodeId, edge.to);
    } else if (!isVisualizing) {
      onEdgeClick(edge, sourceNodeId, { x: e.clientX, y: e.clientY });
    }
  };

  const handleMouseEnter = (e: React.MouseEvent<SVGPathElement>) => {
    // Don't override styles when focused (CSS class handles it) or visualizing
    if (!isVisualizing && !isFocused) {
      // Target the visible sibling path (next element after the hit area)
      const visiblePath = e.currentTarget.nextElementSibling as SVGPathElement | null;
      if (visiblePath) {
        visiblePath.style.stroke = hoverColor;
        if (edge.type === 'directed') {
          visiblePath.style.markerEnd = 'url(#arrowhead-focused)';
        }
      }
    }
  };

  const handleMouseLeave = (e: React.MouseEvent<SVGPathElement>) => {
    // Don't override styles when focused (CSS class handles it)
    if (!isFocused) {
      const visiblePath = e.currentTarget.nextElementSibling as SVGPathElement | null;
      if (visiblePath) {
        visiblePath.style.stroke = edgeColor;
        if (edge.type === 'directed') {
          visiblePath.style.markerEnd = `url(#${arrowMarkerId})`;
        }
      }
    }
  };

  const getStrokeWidth = () => {
    return edge.type === "directed" ? 2 : 2.5;
  };

  if (edge.type === "directed") {
    // Calculate actual center of quadratic bezier curve at t=0.5
    // Q(0.5) = (P0 + 2*P1 + P2) / 4
    const centerX = (edge.x1 + 2 * c1x + x2) / 4;
    const centerY = (edge.y1 + 2 * c1y + y2) / 4;
    const drawn = drawnPath(directedPath, { x1: edge.x1, y1: edge.y1, cx: c1x, cy: c1y, x2, y2 }, centerX, centerY);

    return (
      <g key={getEdgeKey(arrowMarkerId)}>
        {isFocused && <FocusGlow d={drawn} width={getStrokeWidth()} />}
        {/* Invisible wider path for easier click/tap targeting */}
        <path
          d={directedPath}
          fill="transparent"
          stroke="transparent"
          strokeWidth={EDGE.HIT_THRESHOLD * 2}
          onClick={handleClick}
          onMouseEnter={handleMouseEnter}
          onMouseLeave={handleMouseLeave}
          className={cn(
            "edge-hit-area cursor-pointer",
            isVisualizing && !pickable && "pointer-events-none",
          )}
        />
        <path
          id={`${sourceNodeId}${edge.to}`}
          d={drawn}
          style={{
            // Only set stroke via style when not focused (CSS class handles focused state)
            ...(!isFocused && {
              stroke: edgeColor,
              strokeWidth: getStrokeWidth(),
            }),
          }}
          className={cn(
            "fill-transparent pointer-events-none",
            isFocused && "edge-focused"
          )}
          strokeDasharray={dash}
          markerEnd={`url(#${arrowMarkerId})`}
        />
        {weighted && (
          <WeightLabel centerX={centerX} centerY={centerY} weight={edge.weight!} plate={plate} passThrough={pickable} open={open} />
        )}
      </g>
    );
  }

  // Undirected edge
  const centerX = (edge.x1 + edge.nodeX2) / 2 + bowX;
  const centerY = (edge.y1 + edge.nodeY2) / 2 + bowY;
  const drawn = drawnPath(
    undirectedPath,
    bow
      ? { x1: edge.x1, y1: edge.y1, cx: (edge.x1 + edge.x2) / 2 + 2 * bowX, cy: (edge.y1 + edge.y2) / 2 + 2 * bowY, x2: edge.x2, y2: edge.y2 }
      : { x1: edge.x1, y1: edge.y1, x2: edge.x2, y2: edge.y2 },
    centerX,
    centerY,
  );

  return (
    <g key={getEdgeKey()}>
      {isFocused && <FocusGlow d={drawn} width={getStrokeWidth()} />}
      {/* Invisible wider path for easier click/tap targeting */}
      <path
        d={undirectedPath}
        fill="transparent"
        stroke="transparent"
        strokeWidth={EDGE.HIT_THRESHOLD * 2}
        onClick={handleClick}
        onMouseEnter={handleMouseEnter}
        onMouseLeave={handleMouseLeave}
        className={cn(
          "edge-hit-area cursor-pointer",
          isVisualizing && !pickable && "pointer-events-none",
        )}
      />
      <path
        d={drawn}
        id={`${sourceNodeId}${edge.to}`}
        style={{
          // Only set stroke via style when not focused (CSS class handles focused state)
          ...(!isFocused && {
            stroke: edgeColor,
            strokeWidth: getStrokeWidth(),
          }),
        }}
        className={cn(
          "fill-transparent pointer-events-none",
          isFocused && "edge-focused"
        )}
      />
      {weighted && (
        <WeightLabel centerX={centerX} centerY={centerY} weight={edge.weight!} plate={plate} passThrough={pickable} open={open} />
      )}
    </g>
  );
});

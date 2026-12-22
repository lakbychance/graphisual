import { useEffect, type RefObject } from "react";
import type { GraphEdge, GraphNode, NodeRunState } from "../components/Graph/types";
import type { HoveredEdge, PreviewEdge, SelectionBox } from "../components/GraphCanvas/types";
import { type EdgeColorState, type NodeColorState, getCSSVar } from "@/theme";
import { cssVarGeneration } from "@/theme/css-variables";
import { applyViewportTransform, resetTransform } from "../components/GraphCanvas/ViewportTransform";
import { drawGrid } from "../components/GraphCanvas/renderers/gridRenderer";
import { drawNode, drawConnectors } from "../components/GraphCanvas/renderers/nodeRenderer";
import { drawDraftEdge, drawEdge, drawSelectionBox } from "../components/GraphCanvas/renderers/edgeRenderer";
import { drawRunBadges, drawRunEdgeMarks } from "../components/GraphCanvas/renderers/runRenderer";
import type { RunMarks } from "@/utils/visualization/runView";
import { bowOf, useDraftShape, useMotionFrame } from "@/physics/graphMotion";

interface UseCanvasRenderLoopProps {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  canvasSize: { width: number; height: number };
  zoom: number;
  pan: { x: number; y: number };
  nodes: GraphNode[];
  edges: Map<number, GraphEdge[]>;
  stackingOrder: Set<number>;
  selectedNodeIds: Set<number>;
  hoveredNodeId: number | null;
  hoveredBodyNodeId: number | null;
  hoveredEdge: HoveredEdge | null;
  edgeDragSource: number | null;
  edgeDragTarget: number | null;
  previewEdge: PreviewEdge | null;
  selectionBox: SelectionBox | null;
  getNodeColorState: (nodeId: number) => NodeColorState;
  getNodeRunMark: (nodeId: number) => NodeRunState | null;
  getEdgeColorState: (fromId: number, toId: number) => EdgeColorState;
  isEdgeFocused: (fromId: number, toId: number) => boolean;
  /** The run's marks for the step on screen, or null outside a run. */
  runMarks: RunMarks | null;
  currentAlgorithm: unknown;
  isVisualizing: boolean;
  theme: unknown;
}

/**
 * What the canvas last drew: the board it shows, with the view (zoom and pan as drawn) it was drawn
 * at; `steady` while that zoom is the one the frame before was drawn at too.
 */
export type CanvasFrame = Pick<
  UseCanvasRenderLoopProps,
  | "zoom" | "pan" | "nodes" | "edges" | "stackingOrder" | "selectedNodeIds" | "hoveredNodeId" | "hoveredBodyNodeId" | "hoveredEdge"
  | "edgeDragSource" | "edgeDragTarget" | "selectionBox" | "getNodeColorState" | "getNodeRunMark" | "getEdgeColorState"
  | "isEdgeFocused" | "runMarks" | "currentAlgorithm" | "isVisualizing"
> & { width: number; height: number; drafting: boolean; colours: number; steady: boolean };
/**
 * Each canvas's last frame (kept, not used, here): for whatever draws the board as this canvas shows
 * it, frame for frame, elsewhere on the page.
 */
export const canvasDrawn = new WeakMap<HTMLCanvasElement, CanvasFrame>();

export function isEdgeHovered(
  nodeId: number,
  edge: { to: number; type: string },
  hoveredEdge: HoveredEdge | null
): boolean {
  if (!hoveredEdge) return false;
  if (hoveredEdge.sourceNodeId === nodeId && hoveredEdge.toNodeId === edge.to) {
    return true;
  }
  if (edge.type === "undirected") {
    return hoveredEdge.sourceNodeId === edge.to && hoveredEdge.toNodeId === nodeId;
  }
  return false;
}

export function useCanvasRenderLoop({
  canvasRef,
  canvasSize,
  zoom,
  pan,
  nodes,
  edges,
  stackingOrder,
  selectedNodeIds,
  hoveredNodeId,
  hoveredBodyNodeId,
  hoveredEdge,
  edgeDragSource,
  edgeDragTarget,
  previewEdge,
  selectionBox,
  getNodeColorState,
  getNodeRunMark,
  getEdgeColorState,
  isEdgeFocused,
  runMarks,
  currentAlgorithm,
  isVisualizing,
  theme,
}: UseCanvasRenderLoopProps): void {
  // The edge being drawn, and a counter that changes on every simulated frame so
  // the canvas redraws while edges are still settling.
  const draft = useDraftShape();
  const motionFrame = useMotionFrame();

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const width = canvas.clientWidth;
    const height = canvas.clientHeight;

    if (width === 0 || height === 0) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);

    const actualViewport = { zoom, pan, width, height };

    ctx.fillStyle = getCSSVar("--color-paper");
    ctx.fillRect(0, 0, width, height);

    applyViewportTransform(ctx, actualViewport, dpr);
    // Same for every node this frame, so read it once instead of per node.
    const pixelScale = Math.abs(ctx.getTransform().a);
    drawGrid(ctx, actualViewport);

    const orderedNodeIds = [...stackingOrder];

    for (const nodeId of orderedNodeIds) {
      const nodeEdges = edges.get(nodeId);
      if (!nodeEdges) continue;

      for (const edge of nodeEdges) {
        const hovered = isEdgeHovered(nodeId, edge, hoveredEdge);
        drawEdge(ctx, edge, {
          colorState: getEdgeColorState(nodeId, edge.to),
          isFocused: isEdgeFocused(nodeId, edge.to) || hovered,
          bow: bowOf(nodeId, edge.to),
        });
      }
    }

    if (draft) drawDraftEdge(ctx, draft);

    if (runMarks) drawRunEdgeMarks(ctx, runMarks, nodes, edges, zoom);

    for (const nodeId of orderedNodeIds) {
      const node = nodes.find((candidate) => candidate.id === nodeId);
      if (!node) continue;

      const isSelected = selectedNodeIds.has(nodeId);
      const isHovered = hoveredNodeId === nodeId;
      const isEdgeDragSourceNode = edgeDragSource === nodeId;
      const isEdgeDragTargetNode = edgeDragTarget === nodeId;

      drawNode(ctx, node, {
        isSelected,
        isHovered: hoveredBodyNodeId === nodeId && !!currentAlgorithm && !isVisualizing,
        colorState: getNodeColorState(nodeId),
        runMark: getNodeRunMark(nodeId),
        isEdgeCreateSource: isEdgeDragSourceNode,
        isEdgeCreateTarget: isEdgeDragTargetNode,
        pixelScale,
        screenZoom: pixelScale / dpr,
      });

      if (isHovered && !isVisualizing && !currentAlgorithm && !edgeDragSource) {
        drawConnectors(ctx, node, true);
      }
    }

    if (runMarks) drawRunBadges(ctx, runMarks, nodes, zoom);

    if (selectionBox) {
      drawSelectionBox(
        ctx,
        selectionBox.startX,
        selectionBox.startY,
        selectionBox.currentX,
        selectionBox.currentY
      );
    }

    resetTransform(ctx);
    canvasDrawn.set(canvas, {
      zoom, pan, width, height, nodes, edges, stackingOrder, selectedNodeIds, hoveredNodeId, hoveredBodyNodeId, hoveredEdge,
      edgeDragSource, edgeDragTarget, selectionBox, getNodeColorState, getNodeRunMark, getEdgeColorState, isEdgeFocused, runMarks,
      currentAlgorithm, isVisualizing, drafting: !!draft, colours: cssVarGeneration(), steady: (canvasDrawn.get(canvas)?.zoom ?? zoom) === zoom,
    });
  }, [
    canvasSize,
    zoom,
    pan,
    nodes,
    edges,
    stackingOrder,
    selectedNodeIds,
    hoveredNodeId,
    hoveredBodyNodeId,
    hoveredEdge,
    edgeDragSource,
    edgeDragTarget,
    getNodeColorState,
    getNodeRunMark,
    getEdgeColorState,
    isEdgeFocused,
    runMarks,
    previewEdge,
    draft,
    motionFrame,
    selectionBox,
    currentAlgorithm,
    isVisualizing,
    theme,
    canvasRef,
  ]);
}

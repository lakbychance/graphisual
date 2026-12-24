import React, { useRef, useCallback, useState, memo } from "react";
import { nodeArrival } from "@/physics/graphMotion";
import { useReducedMotion } from "motion/react";
import * as m from "motion/react-m";
import { cn } from "@/lib/utils";
import { EdgeConnector } from "../EdgeConnector";
import { DRAG_THRESHOLD, STROKE_ANIMATION, NODE_STROKE, NODE_STATE_MARK, NODE_RING, NODE_RUN_RING, NODE_GLASS, glossArc } from "../../../constants/ui";
import { NODE } from "../../../constants/graph";
import { useGraphStore } from "../../../store/graphStore";
import { useShallow } from "zustand/shallow";
import { useIsDesktop } from "../../../hooks/useMediaQuery";
import { useAppHaptics } from "../../../hooks/useAppHaptics";
import { resolveNodeRunMark, resolveNodeVisState } from "../../../utils/visualization/nodeVisState";
import { useNodeGlass } from "@/theme";

export interface NodeProps {
  nodeId: number;
  onNodeMove: (nodeId: number, x: number, y: number) => void;
  /** A single-node drag has ended (not called for a click or a group drag). */
  onNodeDrop: (nodeId: number) => void;
  onGroupMove: (nodeIds: number[], deltaX: number, deltaY: number) => void;
  onConnectorDragStart: (
    sourceNodeId: number,
    position: string,
    startX: number,
    startY: number
  ) => void;
  isVisualizing: boolean;
  isAlgorithmSelected: boolean;
  onNodeSelect: (nodeId: number | null) => void;
  screenToSvgCoords: (clientX: number, clientY: number) => { x: number; y: number };
  isGestureActive: () => boolean;
  onLabelEdit: (nodeId: number) => void;
}


export const Node = memo(function Node(props: NodeProps) {
  const {
    nodeId,
    onNodeMove,
    onNodeDrop,
    onGroupMove,
    onConnectorDragStart,
    isVisualizing,
    isAlgorithmSelected,
    onNodeSelect,
    screenToSvgCoords,
    isGestureActive,
    onLabelEdit,
  } = props;

  // Subscribe to THIS node's data only
  const node = useGraphStore(useShallow((state) =>
    state.data.nodes.find((n) => n.id === nodeId)
  ));

  // Subscribe to THIS node's visualization flags only. Each step rebuilds every flags object, so
  // compare their contents: a node whose look this step leaves alone is not redrawn.
  const visFlags = useGraphStore(useShallow((state) => state.visualization.trace.nodes.get(nodeId)));

  const visualizationInput = useGraphStore((state) => state.visualization.input);

  // Derived selector: only re-renders when THIS node's selection state changes
  const isSelected = useGraphStore((state) => state.selection.nodeIds.has(nodeId));

  const bringNodeToFront = useGraphStore((state) => state.bringNodeToFront);

  const [isHovered, setIsHovered] = useState(false);
  const [isBodyHovered, setIsBodyHovered] = useState(false);
  const isDragging = useRef(false);
  const prefersReducedMotion = useReducedMotion();
  // How this theme brings a node in (laid down, dropped, drawn); read once, when the node appears.
  const [arrival] = useState(nodeArrival);
  const isDesktop = useIsDesktop();
  const haptics = useAppHaptics();
  // A theme's glass bead and glow (null: the node as every other theme draws it).
  const glass = useNodeGlass();

  // Group-level hover (hit area + body) — used for connector visibility
  const handleMouseEnter = useCallback(() => {
    if (!isVisualizing) {
      setIsHovered(true);
    }
  }, [isVisualizing]);

  const handleMouseLeave = useCallback(() => {
    setIsHovered(false);
    setIsBodyHovered(false);
  }, []);

  // Body-only hover — used for algorithm mode scale effect
  const handleBodyMouseEnter = useCallback(() => {
    if (!isVisualizing) {
      setIsBodyHovered(true);
    }
  }, [isVisualizing]);

  const handleBodyMouseLeave = useCallback(() => {
    setIsBodyHovered(false);
  }, []);

  const handleConnectorDrag = useCallback(
    (position: string, startX: number, startY: number) => {
      onConnectorDragStart(nodeId, position, startX, startY);
    },
    [nodeId, onConnectorDragStart]
  );

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<SVGCircleElement>) => {
      // Don't allow interactions during pinch gestures
      if (isGestureActive()) return;
      // Don't allow dragging/deletion when visualizing or algorithm is selected
      if (isVisualizing || isAlgorithmSelected) return;

      event.stopPropagation();
      const target = event.target as SVGCircleElement;
      target.setPointerCapture(event.pointerId);

      const startX = event.clientX;
      const startY = event.clientY;
      isDragging.current = false;

      // Capture initial SVG position for delta calculation
      const startSvgPos = screenToSvgCoords(startX, startY);
      let lastSvgPos = startSvgPos;

      // Get current selection from store at drag start (avoids subscription)
      const currentSelection = useGraphStore.getState().selection.nodeIds;

      // Determine if we're doing a group drag (this node is part of multi-selection)
      const isGroupDrag = isSelected && currentSelection.size > 1;
      const groupNodeIds = isGroupDrag ? Array.from(currentSelection) : [];

      const handlePointerMove = (e: PointerEvent) => {
        // Stop node drag if pinch gesture starts
        if (isGestureActive()) return;

        const deltaScreenX = Math.abs(e.clientX - startX);
        const deltaScreenY = Math.abs(e.clientY - startY);

        // Check if movement exceeds threshold - user is dragging
        if (deltaScreenX > DRAG_THRESHOLD || deltaScreenY > DRAG_THRESHOLD) {
          // Bring node(s) to front on first drag movement
          if (!isDragging.current) {
            if (isGroupDrag) {
              // Bring all selected nodes to front, preserving their relative order
              useGraphStore.getState().bringNodesToFront(groupNodeIds);
            } else {
              bringNodeToFront(nodeId);
              // If dragging an unselected node, select only that node
              if (!isSelected) {
                onNodeSelect(nodeId);
                haptics.light();
              }
            }
            // Set cursor to move while dragging
            target.style.cursor = 'move';
          }
          isDragging.current = true;

          const currentSvgPos = screenToSvgCoords(e.clientX, e.clientY);

          if (isGroupDrag) {
            // Group drag: move all selected nodes by delta
            const deltaX = currentSvgPos.x - lastSvgPos.x;
            const deltaY = currentSvgPos.y - lastSvgPos.y;
            onGroupMove(groupNodeIds, deltaX, deltaY);
            lastSvgPos = currentSvgPos;
          } else {
            // Single node drag: move to absolute position
            onNodeMove(nodeId, currentSvgPos.x, currentSvgPos.y);
          }
        }
      };

      const handlePointerUp = (e: PointerEvent) => {
        target.releasePointerCapture(e.pointerId);
        document.removeEventListener("pointermove", handlePointerMove);
        document.removeEventListener("pointerup", handlePointerUp);

        // Reset cursor
        target.style.cursor = '';

        if (isDragging.current && !isGroupDrag) onNodeDrop(nodeId);

        // If not dragging and not pinching, toggle node selection (single click)
        if (!isDragging.current && !isGestureActive()) {
          if (isSelected) {
            onNodeSelect(null);
          } else {
            onNodeSelect(nodeId);
            haptics.light();
          }
        }
        isDragging.current = false;
      };

      document.addEventListener("pointermove", handlePointerMove);
      document.addEventListener("pointerup", handlePointerUp);
    },
    [nodeId, onNodeMove, onNodeDrop, onGroupMove, onNodeSelect, isVisualizing, isAlgorithmSelected, screenToSvgCoords, isSelected, isGestureActive, bringNodeToFront, haptics]
  );

  const handleDoubleClick = useCallback(
    (event: React.MouseEvent) => {
      if (!isDesktop || isVisualizing || isAlgorithmSelected) return;
      event.preventDefault();
      event.stopPropagation();
      onLabelEdit(nodeId);
    },
    [isDesktop, isVisualizing, isAlgorithmSelected, onLabelEdit, nodeId]
  );

  // Early return if node not found - after all hooks
  if (!node) return null;

  // Hide connectors when visualizing or algorithm is selected (CSS handles hiding during edge drag)
  const connectorsVisible = !isVisualizing && !isAlgorithmSelected && isHovered;

  // Hit area radius: node radius + padding for connectors and touch target
  const hitAreaRadius = node.r + NODE.HIT_AREA_PADDING;

  const visState = resolveNodeVisState(node.id, visFlags, visualizationInput);
  // Where a run has the node: waiting or being worked on (a ring), or done with (a pale fill)
  const runMark = resolveNodeRunMark(visFlags, visState);
  const isDone = runMark === 'done';

  // Solid colors (not gradients) so Framer Motion can animate the fill smoothly
  const getNodeFill = () => isDone ? "var(--color-state-done)" : `var(--gradient-${visState}-mid)`;

  // Stroke color for non-selected states (selected state handled by Framer Motion animate)
  const getNodeStroke = () =>
    visState === 'default' ? "var(--color-node-stroke)" : `var(--color-tint-${visState})`;

  // State is also told by shape (outline weight, inner ring), not by colour alone.
  const stateMark = NODE_STATE_MARK[visState];
  const restStroke = NODE_STROKE.DEFAULT + stateMark.boost;
  const bodyR = isAlgorithmSelected && isBodyHovered ? node.r * NODE.HOVER_SCALE : node.r;
  // Selected, under a theme's glow: a thinner rim in the glow's colour, the glow round it.
  const halo = isSelected && !!glass && glass.halo > 0;
  const selectedStroke = halo ? [NODE_STROKE.DEFAULT, NODE_GLASS.HALO_PEAK, NODE_GLASS.HALO_RIM] : [NODE_STROKE.DEFAULT, NODE_STROKE.ACTIVE, NODE_STROKE.SELECTED];
  // A theme's glass bead, as plain gradient layers (a pattern would be redrawn at every zoom step).
  // It takes the place of the crosshatch, which a glass theme leaves at 0.
  const bead = !!glass && (glass.rim > 0 || glass.shade > 0 || glass.gloss > 0);
  // Drawn round its own origin and moved as one: a drag changes one attribute, and the sliver's shape
  // (which eases when the node grows) does not change at all.
  const glossAt = bead && glass.gloss > 0 ? glossArc(0, 0, bodyR, glass.gloss) : null;
  const gloss = glossAt && glossAt.radius > 0 ? glossAt : null;
  const overlayTransition = prefersReducedMotion ? 'none' : `r ${STROKE_ANIMATION.DURATION}s`;

  return (
    <m.g
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      initial={prefersReducedMotion ? false : { scale: arrival?.from ?? 0, opacity: 0 }}
      animate={{ scale: 1, opacity: 1 }}
      transition={prefersReducedMotion ? { duration: 0 } : {
        type: 'spring',
        stiffness: arrival?.stiffness ?? 600,
        damping: arrival?.damping ?? 28,
        // In a theme's own entrance the node is fully there as it lands; only its size is still settling.
        ...(arrival ? { opacity: { duration: 0.12 } } : {}),
      }}
      style={{ transformOrigin: `${node.x}px ${node.y}px` }}
    >
      {/* Invisible hit area - styled via DOM during edge drag */}
      <circle
        cx={node.x}
        cy={node.y}
        r={hitAreaRadius}
        id={`hit-${node.id}`}
        className="node-hit-area fill-transparent pointer-events-auto [transition:fill_150ms,stroke_150ms]"
      />
      {/* A theme's glow round a selected node, under it: brightest at the rim, fading outward */}
      {halo && (
        <m.circle
          cx={node.x}
          cy={node.y}
          r={node.r + glass.halo}
          fill="url(#nodeHalo)"
          className="pointer-events-none"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: STROKE_ANIMATION.POP_DURATION * STROKE_ANIMATION.POP_TIMES[1], ease: [...STROKE_ANIMATION.POP_EASE] }}
        />
      )}
      {/* Main node token - tangible, pickable button */}
      <m.circle
        onPointerDown={handlePointerDown}
        onDoubleClick={handleDoubleClick}
        onMouseEnter={handleBodyMouseEnter}
        onMouseLeave={handleBodyMouseLeave}
        initial={{
          r: node.r
        }}
        animate={{
          fill: getNodeFill(),
          stroke: isSelected ? (halo ? 'var(--node-halo-color)' : 'var(--color-accent-form)') : getNodeStroke(),
          // Keyframes for pop effect: default → active → selected
          strokeWidth: isSelected ? selectedStroke : restStroke,
          r: bodyR,
        }}
        transition={prefersReducedMotion ? { duration: 0 } : {
          fill: { duration: STROKE_ANIMATION.DURATION },
          stroke: { duration: STROKE_ANIMATION.DURATION },
          strokeWidth: isSelected
            ? { duration: STROKE_ANIMATION.POP_DURATION, times: [...STROKE_ANIMATION.POP_TIMES], ease: [...STROKE_ANIMATION.POP_EASE] }
            : { duration: STROKE_ANIMATION.DURATION },
          r: { duration: STROKE_ANIMATION.DURATION },
        }}
        className={cn(
          // Cursor: pointer when algorithm selected, grab otherwise
          isAlgorithmSelected ? "cursor-pointer" : "cursor-default"
        )}
        cx={node.x}
        cy={node.y}
        id={node.id.toString()}
      />
      {/* A theme's glass bead: the hue brightening toward the rim, a soft shade toward the bottom, a sliver of light on the upper rim */}
      {bead && (
        <g transform={`translate(${node.x} ${node.y})`} className="pointer-events-none">
          {glass.rim > 0 && <circle r={bodyR} fill={`url(#nodeGlassRim-${visState})`} className="pointer-events-none" style={{ transition: overlayTransition }} />}
          {glass.shade > 0 && <circle r={bodyR} fill="url(#nodeGlassShade)" className="pointer-events-none" style={{ transition: overlayTransition }} />}
          {gloss && (
            <path
              d={`M ${gloss.x0} ${gloss.y} A ${gloss.radius} ${gloss.radius} 0 0 1 ${gloss.x1} ${gloss.y}`}
              fill="none"
              stroke="url(#nodeGlassGloss)"
              strokeWidth={gloss.width}
              strokeLinecap="round"
              className="pointer-events-none"
              style={{ transition: prefersReducedMotion ? 'none' : `d ${STROKE_ANIMATION.DURATION}s` }}
            />
          )}
        </g>
      )}
      {/* Inner ring for states that carry one (path, end, cycle) */}
      {stateMark.ring !== 'none' && (
        <circle
          cx={node.x}
          cy={node.y}
          r={bodyR - NODE_RING.INSET}
          fill="none"
          stroke={getNodeStroke()}
          strokeWidth={NODE_RING.WIDTH}
          strokeDasharray={stateMark.ring === 'dashed' ? NODE_RING.DASH.join(' ') : undefined}
          className="pointer-events-none"
          style={{ transition: prefersReducedMotion ? 'none' : `r ${STROKE_ANIMATION.DURATION}s` }}
        />
      )}
      {/* Crosshatch pattern overlay — plain circle with CSS transition instead of motion.circle. A done node is flat. */}
      {!isDone && !bead && (
        <circle
          cx={node.x}
          cy={node.y}
          r={bodyR}
          fill="url(#crosshatch)"
          mask="url(#sphereMask)"
          className="pointer-events-none"
          style={{ transition: prefersReducedMotion ? 'none' : `r ${STROKE_ANIMATION.DURATION}s` }}
        />
      )}
      {/* Run ring: dashed while the node waits in the queue or stack, solid ink while it is worked on */}
      {(runMark === 'waiting' || runMark === 'current') && (
        <m.circle
          key={runMark}
          cx={node.x}
          cy={node.y}
          r={node.r + NODE_RUN_RING.GAP}
          fill="none"
          stroke={runMark === 'current' ? "var(--color-state-current)" : "var(--color-state-waiting)"}
          strokeWidth={runMark === 'current' ? NODE_RUN_RING.CURRENT_WIDTH : NODE_RUN_RING.WAITING_WIDTH}
          strokeDasharray={runMark === 'waiting' ? NODE_RUN_RING.WAITING_DASH.join(' ') : undefined}
          className="pointer-events-none"
          initial={prefersReducedMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: STROKE_ANIMATION.DURATION }}
        />
      )}
      {/* Edge Connectors - only mounted on hover to avoid unnecessary renders during drag */}
      {connectorsVisible && (
        <>
          <EdgeConnector
            nodeX={node.x}
            nodeY={node.y}
            nodeR={node.r}
            position="top"
            onDragStart={handleConnectorDrag}
          />
          <EdgeConnector
            nodeX={node.x}
            nodeY={node.y}
            nodeR={node.r}
            position="right"
            onDragStart={handleConnectorDrag}
          />
          <EdgeConnector
            nodeX={node.x}
            nodeY={node.y}
            nodeR={node.r}
            position="bottom"
            onDragStart={handleConnectorDrag}
          />
          <EdgeConnector
            nodeX={node.x}
            nodeY={node.y}
            nodeR={node.r}
            position="left"
            onDragStart={handleConnectorDrag}
          />
        </>
      )}

      {/* Node label - hidden while editing to avoid overlap with portal input */}
      <text
        className="pointer-events-none select-none font-bold text-sm [text-anchor:middle] [dominant-baseline:central] [-webkit-user-select:none] [-moz-user-select:none] [-ms-user-select:none] lg:text-xs"
        style={{
          fill: isDone ? 'var(--color-state-done-text)' : 'var(--color-text)',
          transition: prefersReducedMotion ? 'none' : `fill ${STROKE_ANIMATION.DURATION}s`,
        }}
        x={node.x}
        y={node.y}
      >
        {node.label || node.id}
      </text>
    </m.g>
  );
});

import { GraphNode } from "../../components/Graph/types";
import { NODE } from "../../constants/graph";

export const calculateCurve = (
  x1: number,
  y1: number,
  x2: number,
  y2: number
) => {
  const mpx = (x2 + x1) * 0.5;
  const mpy = (y2 + y1) * 0.5;

  // angle of perpendicular to line:
  const theta = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;

  // distance of control point from mid-point of line:
  const offset = NODE.RADIUS;

  // location of control point:
  const c1x = mpx + offset * Math.cos(theta);
  const c1y = mpy + offset * Math.sin(theta);
  const directedPath = `M${x1} ${y1} Q${c1x} ${c1y} ${x2} ${y2}`;
  return directedPath;
};
export const calculateTextLoc = (
  x1: number,
  y1: number,
  x2: number,
  y2: number
) => {
  const mpx = (x2 + x1) * 0.5;
  const mpy = (y2 + y1) * 0.5;

  // angle of perpendicular to line:
  const theta = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;

  // distance of control point from mid-point of line:
  const offset = NODE.RADIUS;

  // location of control point:
  const c1x = mpx + offset * Math.cos(theta);
  const c1y = mpy + offset * Math.sin(theta);
  return { c1x, c1y };
};

/**
 * Get the control point for a directed edge's quadratic bezier curve.
 * Offset perpendicular to the line at its midpoint by NODE.RADIUS.
 */
export const getControlPoint = (
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { cx: number; cy: number } => {
  const mpx = (x2 + x1) * 0.5;
  const mpy = (y2 + y1) * 0.5;
  const theta = Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2;
  const offset = NODE.RADIUS;

  return {
    cx: mpx + offset * Math.cos(theta),
    cy: mpy + offset * Math.sin(theta),
  };
};
//calculates accurate x2,y2 for the edge to just intersect the node
export const calculateAccurateCoords = (
  x1: number,
  y1: number,
  x2: number,
  y2: number
) => {
  const distance = Math.sqrt((x2 - x1) * (x2 - x1) + (y2 - y1) * (y2 - y1));
  // Two nodes on the very same spot: the edge has no length (and no direction), so it ends where it starts.
  if (distance === 0) return { tempX: x1, tempY: y1 };
  const d2 = distance - NODE.RADIUS;
  const ratio = d2 / distance;
  const dx = (x2 - x1) * ratio;
  const dy = (y2 - y1) * ratio;
  const tempX = x1 + dx;
  const tempY = y1 + dy;
  return { tempX, tempY };
};
//find the to Node for the edge drawn - uses hit area radius for forgiving drop zone
export const findToNodeForTouchBasedDevices = (
  x: number,
  y: number,
  nodes: GraphNode[]
) => {
  return nodes.find((node: GraphNode) =>
    doesPointLieOnCircle(x, y, NODE.RADIUS + NODE.HIT_AREA_PADDING, node.x, node.y)
  );
};

//test if point lies on the circle
export const doesPointLieOnCircle = (
  centerX: number,
  centerY: number,
  radius: number,
  pointX: number,
  pointY: number
) => {
  const difference = Math.sqrt(
    Math.pow(centerX - pointX, 2) + Math.pow(centerY - pointY, 2)
  );
  return difference <= radius;
};

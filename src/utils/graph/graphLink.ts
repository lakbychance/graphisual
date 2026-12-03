/**
 * A graph carried in a URL (`?graph=`), so a landing page can hand the graph a
 * visitor arranged to the app. The value is untrusted: decoding validates every
 * field and returns null for anything malformed.
 *
 * Format: `x,y,label;x,y,label|from,to,weight,d;from,to,weight,u`
 * (node positions, then edges between node indexes; `d` directed, `u` undirected).
 */
import { EDGE } from "../../constants/graph";
import type { GraphSpec } from "./graphGenerator";

export const MAX_NODES = 40;
export const MAX_EDGES = 200;
/** A linked graph smaller than this box grows to fill it, centred on the canvas origin. */
const FIT = { halfWidth: 320, halfHeight: 210 };
/** How far from the canvas origin a link may place a node (decoding refuses anything further). */
const REACH = 5000;

/**
 * Where a link puts each point: centred, and rounded to whole units. A graph smaller than the link's
 * box grows evenly to fill it; a bigger one keeps the spacing the sharer saw (D90), so a tidied graph
 * opens as tidy (one wider or taller than a link can reach, `REACH`, is brought in to fit it).
 * Points already placed this way stay where they are, so a graph opened from a link
 * sits exactly where its link put it (A* reads its guesses from these, so a link opens the same run).
 */
export function linkPoints(points: ReadonlyArray<{ x: number; y: number }>): Array<{ x: number; y: number }> {
  const xs = points.map((n) => n.x);
  const ys = points.map((n) => n.y);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const spanX = Math.max(1, Math.max(...xs) - Math.min(...xs));
  const spanY = Math.max(1, Math.max(...ys) - Math.min(...ys));
  // Only a graph too big for a link to carry at all (past `REACH`) is brought in to fit it.
  const scale = Math.min(Math.max(1, Math.min((FIT.halfWidth * 2) / spanX, (FIT.halfHeight * 2) / spanY)), (2 * REACH - 2) / spanX, (2 * REACH - 2) / spanY);
  return points.map((n) => ({ x: Math.round((n.x - cx) * scale), y: Math.round((n.y - cy) * scale) }));
}

/**
 * Whether a graph is wider or taller than the link's box, so a link keeps its own spacing rather than
 * fitting it to the box (D90): only such a graph can open bigger than the canvas.
 */
export function outgrowsLinkBox(points: ReadonlyArray<{ x: number; y: number }>): boolean {
  const xs = points.map((n) => n.x);
  const ys = points.map((n) => n.y);
  return Math.max(...xs) - Math.min(...xs) > FIT.halfWidth * 2 || Math.max(...ys) - Math.min(...ys) > FIT.halfHeight * 2;
}

export function encodeGraphLink(spec: GraphSpec): string {
  const at = linkPoints(spec.nodes);
  const nodes = spec.nodes.map((n, i) => [at[i].x, at[i].y, n.label ?? ""].join(","));
  const edges = spec.edges.map((e) => [e.from, e.to, e.weight, e.directed ? "d" : "u"].join(","));
  return `${nodes.join(";")}|${edges.join(";")}`;
}

export function decodeGraphLink(value: string): GraphSpec | null {
  const [nodePart, edgePart = "", ...rest] = value.split("|");
  if (rest.length > 0 || !nodePart) return null;

  const nodes: GraphSpec["nodes"] = [];
  for (const chunk of nodePart.split(";")) {
    const [x, y, label = ""] = chunk.split(",");
    const nx = Number(x);
    const ny = Number(y);
    if (x === "" || y === "" || !Number.isFinite(nx) || !Number.isFinite(ny) || Math.abs(nx) > REACH || Math.abs(ny) > REACH) return null;
    // Labels follow the app's own rule: up to five characters, no asterisks.
    nodes.push({ x: nx, y: ny, label: label.replace(/\*/g, "").slice(0, 5) || undefined });
  }
  if (nodes.length === 0 || nodes.length > MAX_NODES) return null;

  const edges: GraphSpec["edges"] = [];
  const seen = new Set<string>();
  for (const chunk of edgePart ? edgePart.split(";") : []) {
    const [f, t, w, kind] = chunk.split(",");
    const from = Number(f);
    const to = Number(t);
    const weight = Number(w);
    const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i < nodes.length;
    if (!inRange(from) || !inRange(to) || from === to) return null;
    if (!Number.isInteger(weight) || weight < EDGE.MIN_WEIGHT || weight > EDGE.MAX_WEIGHT) return null;
    if (kind !== "d" && kind !== "u") return null;
    // One edge per pair of nodes, whichever way it points.
    const key = from < to ? `${from}-${to}` : `${to}-${from}`;
    if (seen.has(key)) return null;
    seen.add(key);
    edges.push({ from, to, weight, directed: kind === "d" });
  }
  if (edges.length > MAX_EDGES) return null;

  return { nodes, edges };
}

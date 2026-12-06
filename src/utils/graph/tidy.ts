/**
 * Tidy (D76, D87): moves the nodes of the graph on the canvas just enough that it reads clearly,
 * keeping the layout as drawn. A node that was on the left stays on the left; nothing is laid out
 * afresh. A readable graph (`untidiness` counts what is not) has:
 *   - room between any two nodes (one and a half radii between their rims);
 *   - no node on an edge it is not part of;
 *   - no weight label on a node or on another label;
 *   - and no crossing a small move of one node would remove.
 *
 * How: only what is crowded spreads. Each crowd (nodes whose rims are closer than the room between
 * nodes, with the nodes those are that close to, and so on) first grows about its own middle (which
 * changes no order and no crossing within it), never over the middle of the graph; nodes that
 * already have room stay where they were drawn. Then whatever still collides is pushed apart, each
 * push along the line between the two things, so they keep their sides, and the parts that still
 * collide grow a little more about their own middles where pushing stalls. So a node with room moves
 * only when a spreading crowd comes up against it, or when it is caught up in a line problem: an
 * edge over a node it is not part of, a label on a node or label, or a crossing that a small move
 * removes (nodes whose edges cross others try a few places near where they are, taking one only
 * where their edges cross fewer and they pass no node they had not passed in the drawing). A graph
 * drawn as one crowd grows about the middle of the whole graph, as does any graph where spreading
 * its crowds where they are would break a rule above (turn too many of the drawing's orders round,
 * say) or leave more colliding. On a screen too small for the result at its smallest zoom (`Room`),
 * nodes come a little closer, and the graph grows down rather than across (or the other way) to
 * fit. No randomness: the same graph always tidies the same way, and a tidy graph stays where it is.
 *
 * Kept orders (about 95%): a pair drawn 3 node widths or more apart the other way (`ORDER_NEAR`) can
 * never count as turned round; it counts as kept.
 *
 * Pure: positions in, positions out. The store applies them (one undo step) and the view fits them.
 */
import type { GraphEdge, GraphNode } from "../../components/Graph/types";
import { EDGE, EDGE_TYPE, NODE } from "../../constants/graph";
import { calculateAccurateCoords } from "../geometry/calc";

type Point = { x: number; y: number };

const R = NODE.RADIUS;

/** The length of (x, y) (`Math.hypot` is slow in the loops here). */
const len = (x: number, y: number) => Math.sqrt(x * x + y * y);

/** The room a readable graph keeps, in canvas units (a node's radius is 30). */
const TIDY_ROOM = {
  /** Between the rims of two nodes. */
  node: 1.5 * R,
  /** Between a node's rim and an edge it is not part of. */
  edge: 8,
  /** Around a weight label. */
  label: 2,
} as const;

/** Two nodes whose rims are closer than this touch (2 pixels at the smallest zoom). */
const TOUCH = 4;
/** Tidy aims this much past each room, so the graph it leaves is still readable once rounded. */
const SLACK = 4;
/** Centre to centre, the nearest two nodes come (on a screen with room for them). */
const NODE_ROOM = 2 * R + TIDY_ROOM.node;
/** How many rounds of pushing apart, at most (a tidy graph needs none). */
const ROUNDS = 400;
/** How far one round may move a node, so a crowd spreads rather than scatters. */
const STEP = 20;
/** A crowd is spread out evenly up to this much. */
const MAX_SPREAD = 1.6;
/**
 * When pushing stalls for `STALL` rounds, the graph grows by `GROWTH`; on each axis it reaches at
 * most `MAX_GROWTH` times as far as the learner drew it (`boundsFor`, D93).
 */
const STALL = 12;
const GROWTH = 1.08;
const MAX_GROWTH = 2;
/** The radii of the places near a node that the crossing pass tries, and how far from its place it may go. */
const NEAR = [0.25, 0.5, 1].map((f) => f * NODE_ROOM);
const DIRECTIONS = 12;
const PASSES = 6;
/**
 * How much checking (pairs of nodes, edges and labels compared) one go at tidying may do, so it
 * stays quick on a dense graph: once it runs out, the go keeps the best it has. Counted, not timed,
 * so the same graph always tidies the same way.
 */
const WORK = 6_000_000;

/** Checking left for the go under way (see `WORK`). */
let work = 0;
/** D98: how many of the drawing's pair orders a tidied graph keeps, at least. */
const ORDER_KEPT = 0.95;
/**
 * Owner, 2026-12-05: a pair's order across can be turned round only when the two were drawn less
 * than this far apart up and down (and the other way round): three node widths, the gap at which two
 * nodes no longer read as side by side (or one above the other). A pair drawn farther apart still
 * counts among the orders, as one kept.
 */
const ORDER_NEAR = 6 * R;
/** Rounds of uncrossing and pushing apart a messy graph may take to cross no more than it did. */
const ATTEMPTS = 6;
/** Directions a nudged node is tried in, and passes over the nodes at most (see `nudge`). */
const NUDGE_DIRECTIONS = 16;
const NUDGE_RADII = [0.25, 0.375, 0.5, 0.75, 1].map((f) => Math.round(f * NODE_ROOM));
const NUDGE_PASSES = 3;
/** How much judging (pairs of edges, and edges with nodes) one round of nudging may do (see `nudge`). */
const NUDGE_WORK = 2_000_000;
/** How many times Tidy may go over its own result while it keeps getting tidier (see `tidyLayout`). */
const SETTLE = 8;

/** An edge as drawn: a two-way edge once, by its ends' places in the node list. */
interface Line {
  a: number;
  b: number;
  directed: boolean;
  /** The weight label's text, or null when it shows none (a weight of 1). */
  text: string | null;
}

/** The edges as drawn: an undirected edge once (it is kept both ways), a one-way edge each way it goes. */
function linesOf(nodes: readonly GraphNode[], edges: ReadonlyMap<number, readonly GraphEdge[]>): Line[] {
  const at = new Map(nodes.map((n, i) => [n.id, i]));
  const seen = new Set<string>();
  const lines: Line[] = [];
  for (const list of edges.values()) {
    for (const e of list) {
      const a = at.get(e.from);
      const b = at.get(e.to);
      if (a === undefined || b === undefined || a === b) continue;
      const directed = e.type !== EDGE_TYPE.UNDIRECTED;
      const key = directed ? `${a}>${b}` : `${Math.min(a, b)}-${Math.max(a, b)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      lines.push({ a, b, directed, text: e.weight === EDGE.DEFAULT_WEIGHT ? null : String(e.weight) });
    }
  }
  return lines;
}

/** Points along a quadratic one-way edge (it bows out by a radius), as the renderers draw it. */
const CURVE_STEPS = 8;

/**
 * The line as drawn, as x, y pairs into `out`: straight for an undirected edge; for a one-way edge,
 * the curve from the centre of its start to the rim of its end. Returns how many points.
 */
function pathOf(line: Line, xs: Float64Array, ys: Float64Array, out: Float64Array): number {
  const sx = xs[line.a];
  const sy = ys[line.a];
  if (!line.directed) {
    out[0] = sx;
    out[1] = sy;
    out[2] = xs[line.b];
    out[3] = ys[line.b];
    return 2;
  }
  const { cx, cy, tx, ty } = curveOf(line, xs, ys);
  for (let i = 0; i <= CURVE_STEPS; i++) {
    const t = i / CURVE_STEPS;
    const u = 1 - t;
    out[2 * i] = u * u * sx + 2 * u * t * cx + t * t * tx;
    out[2 * i + 1] = u * u * sy + 2 * u * t * cy + t * t * ty;
  }
  return CURVE_STEPS + 1;
}

/** A one-way edge's control point and end, as the renderers work them out (`getControlPoint`). */
function curveOf(line: Line, xs: Float64Array, ys: Float64Array) {
  const sx = xs[line.a];
  const sy = ys[line.a];
  const d = len(xs[line.b] - sx, ys[line.b] - sy);
  const { tempX: tx, tempY: ty } = d > 0 ? calculateAccurateCoords(sx, sy, xs[line.b], ys[line.b]) : { tempX: sx, tempY: sy };
  const theta = Math.atan2(ty - sy, tx - sx) - Math.PI / 2;
  return { cx: (sx + tx) / 2 + R * Math.cos(theta), cy: (sy + ty) / 2 + R * Math.sin(theta), tx, ty };
}

interface Box {
  cx: number;
  cy: number;
  hw: number;
  hh: number;
}

/** Where the line's weight label sits, as a box (null when it shows none). */
function labelOf(line: Line, xs: Float64Array, ys: Float64Array): Box | null {
  if (line.text === null) return null;
  // A plate 24 wide and 20 high, widened for a longer number.
  const hw = Math.max(12, (line.text.length * 7 + 6) / 2);
  if (!line.directed) return { cx: (xs[line.a] + xs[line.b]) / 2, cy: (ys[line.a] + ys[line.b]) / 2, hw, hh: 10 };
  const { cx, cy, tx, ty } = curveOf(line, xs, ys);
  return { cx: (xs[line.a] + 2 * cx + tx) / 4, cy: (ys[line.a] + 2 * cy + ty) / 4, hw, hh: 10 };
}

/** The point of the drawn line nearest (px, py): how far, where, and how far along (0 at a, 1 at b). */
function nearest(path: Float64Array, count: number, px: number, py: number) {
  let best = Infinity;
  let qx = 0;
  let qy = 0;
  let along = 0;
  let nx = 0;
  let ny = 1;
  for (let i = 0; i + 1 < count; i++) {
    const ax = path[2 * i];
    const ay = path[2 * i + 1];
    const dx = path[2 * i + 2] - ax;
    const dy = path[2 * i + 3] - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2)) : 0;
    const x = ax + t * dx;
    const y = ay + t * dy;
    const d = len(px - x, py - y);
    if (d < best) {
      best = d;
      qx = x;
      qy = y;
      along = (i + t) / (count - 1);
      const span = Math.sqrt(len2) || 1;
      nx = -dy / span;
      ny = dx / span;
    }
  }
  return { d: best, qx, qy, along, nx, ny };
}

/** How far a circle's centre is from a box (0 inside it). */
function boxDistance(box: Box, x: number, y: number) {
  const dx = Math.max(0, Math.abs(x - box.cx) - box.hw);
  const dy = Math.max(0, Math.abs(y - box.cy) - box.hh);
  return len(dx, dy);
}

/** Which side of the line through p and q the point r is on (0 on it). */
const side = (px: number, py: number, qx: number, qy: number, rx: number, ry: number) => Math.sign((qx - px) * (ry - py) - (qy - py) * (rx - px));

/** Whether two chords cross (properly: not where they share an end). */
function crosses(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) {
  return side(ax, ay, bx, by, cx, cy) * side(ax, ay, bx, by, dx, dy) < 0 && side(cx, cy, dx, dy, ax, ay) * side(cx, cy, dx, dy, bx, by) < 0;
}

/** The chords edges are counted on for crossings: each pair of joined nodes once, whichever way. */
function chordsOf(lines: Line[]): Array<[number, number]> {
  const seen = new Set<string>();
  const chords: Array<[number, number]> = [];
  for (const { a, b } of lines) {
    const key = `${Math.min(a, b)}-${Math.max(a, b)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    chords.push([a, b]);
  }
  return chords;
}

/** What makes a graph hard to read (see the top of this file); all zero, but for crossings, when it is tidy. */
export interface Untidiness {
  /** Pairs of nodes whose rims touch or overlap. */
  touching: number;
  /** Pairs of nodes closer than the room between them. */
  nodeOverlaps: number;
  /** A node on (or too near) an edge it is not part of, counted per node and edge. */
  nodeOnEdge: number;
  /** A weight label on a node, or on another label. */
  labelOverlaps: number;
  /** Pairs of edges that cross. */
  crossings: number;
}

/** What makes the graph hard to read, counted (see `Untidiness`). */
export function untidiness(nodes: readonly GraphNode[], edges: ReadonlyMap<number, readonly GraphEdge[]>): Untidiness {
  const xs = Float64Array.from(nodes, (n) => n.x);
  const ys = Float64Array.from(nodes, (n) => n.y);
  const lines = linesOf(nodes, edges);
  return { ...collisionsOf(xs, ys, lines, NODE_ROOM), touching: collisionsOf(xs, ys, [], 2 * R + TOUCH).nodeOverlaps, crossings: crossingsOf(xs, ys, lines) };
}

/** The collisions in a layout (see `Untidiness`), with nodes `apart` centre to centre. */
function collisionsOf(xs: Float64Array, ys: Float64Array, lines: Line[], apart: number): Omit<Untidiness, "crossings" | "touching"> {
  const n = xs.length;
  const path = new Float64Array(2 * (CURVE_STEPS + 1));
  const result = { nodeOverlaps: 0, nodeOnEdge: 0, labelOverlaps: 0 };
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) if (len(xs[i] - xs[j], ys[i] - ys[j]) < apart) result.nodeOverlaps++;
  }
  const labels = lines.map((l) => labelOf(l, xs, ys));
  lines.forEach((line, li) => {
    const count = pathOf(line, xs, ys, path);
    for (let k = 0; k < n; k++) {
      if (k !== line.a && k !== line.b && nearest(path, count, xs[k], ys[k]).d < R + TIDY_ROOM.edge) result.nodeOnEdge++;
    }
    const box = labels[li];
    if (!box) return;
    for (let k = 0; k < n; k++) if (boxDistance(box, xs[k], ys[k]) < R + TIDY_ROOM.label) result.labelOverlaps++;
    for (let lj = li + 1; lj < lines.length; lj++) {
      const other = labels[lj];
      if (other && overlapX(box, other, TIDY_ROOM.label) > 0 && overlapY(box, other, TIDY_ROOM.label) > 0) result.labelOverlaps++;
    }
  });
  return result;
}

const overlapX = (p: Box, q: Box, room: number) => p.hw + q.hw + room - Math.abs(p.cx - q.cx);
const overlapY = (p: Box, q: Box, room: number) => p.hh + q.hh + room - Math.abs(p.cy - q.cy);

/**
 * The box, in canvas units, that the node centres of a tidied graph should keep within to show whole
 * on screen at its smallest zoom.
 */
export interface Room {
  width: number;
  height: number;
  /** A phone's screen (upright or on its side), where rims may come down to ¾ R apart (D91). */
  phone?: boolean;
}

/**
 * The closest two nodes may come, centre to centre, on this screen (D91): 1.5 R between rims, or ¾ R
 * on a phone. Tidy never brings a pair closer than this, or than they were drawn if closer still.
 */
const floorOf = (room: Room | undefined) => 2 * R + (room?.phone ? 0.75 : 1.5) * R;

/**
 * The room between node rims Tidy tries, widest first: on a screen too small for a graph spaced the
 * first way (`room`), it takes the first that fits (the last when none does).
 */
const GAPS = [1.5, 1.25, 1, 0.75].map((f) => f * R);

/**
 * Where Tidy puts each node, by id. Nodes it leaves where they are keep their exact places; the
 * ones it moves land on whole numbers. Given the `room` the screen has, nodes come closer (down to
 * three quarters of a radius between rims) where that is what keeps the whole graph on screen, and a
 * graph too big even so shrinks evenly to fit. `drawn`: the graph as the learner drew it, when
 * `nodes` is Tidy's own result (pressed again): growth counts from there.
 */
export function tidyLayout(
  nodes: readonly GraphNode[], edges: ReadonlyMap<number, readonly GraphEdge[]>, room?: Room, drawn: readonly GraphNode[] = nodes,
): Map<number, Point> {
  const lines = linesOf(nodes, edges);
  // Tidy keeps a result only when it is no worse than the drawing on any count (`allowed`, D94) and
  // tidier than what it started from (`tidier`), and goes over its own result again while that keeps
  // getting tidier (`SETTLE` times at most): a graph it cannot make tidier stays where it is, and
  // one it has tidied as far as it can, so a second press moves nothing.
  const asDrawnScore = scoreOf(drawn, lines, room);
  const allowed = allowedBy(asDrawnScore, room);
  // A drawing too big for the screen shrinks to fit, which brings its nodes closer: it settles on
  // until they have the screen's room between them too (or it gets no tidier).
  const tooBig = asDrawnScore[0] > 0;
  // A graph drawn as one crowd keeps every pair's order as it always has (see `gentleness`).
  const oneCrowd = isOneCrowd(drawn);
  const gentle = gentleness(drawn, oneCrowd);
  const asDrawn = nodes.every((node, i) => node.x === drawn[i].x && node.y === drawn[i].y);
  let current: readonly GraphNode[] = nodes;
  let score = scoreOf(current, lines, room);
  for (let round = 0; round < SETTLE; round++) {
    // Tidy's own result (this go's or a press before), once readable, is left as it is: not moved
    // again for a little more room or fewer crossings (a graph drawn as one crowd settles as before).
    if (!oneCrowd && readable(score) && score[0] === 0 && (!tooBig || score[6] === 0) && (round > 0 || !asDrawn)) break;
    // Each go has the same checking to spend, so going again from where one stopped repeats it.
    work = WORK;
    // Each go takes the last result as the drawing (as a second press would), but stays within the
    // growth the graph as the learner drew it allows (`boundsFor`, D93).
    const at = tidyOnce(current, drawn, edges, room, lines, allowed, gentle);
    let next = at ? current.map((node) => ({ ...node, ...at.get(node.id)! })) : current;
    let nextScore = at ? scoreOf(next, lines, room) : score;
    if (!tidier(nextScore, score)) {
      // Nothing found that way from the drawing itself (a graph too busy to push apart within the
      // rules): single nodes, a step at a time, where that alone is allowed and tidier (`nudge`).
      // Then on as before from there; Tidy's own results are not nudged, so pressing again on one
      // repeats the go that found nothing.
      if (current !== nodes || !asDrawn) break;
      next = nudge(current, drawn, lines, room, allowed, gentle);
      if (next === current) break;
      nextScore = scoreOf(next, lines, room);
    }
    current = next;
    score = nextScore;
  }
  return new Map(current.map((node) => [node.id, { x: node.x, y: node.y }]));
}

/** The places a single node is tried at when Tidy nudges it (see `nudge`): around it, near to far. */
export function nudgesOf(at: Point): Point[] {
  return NUDGE_RADII.flatMap((radius) => Array.from({ length: NUDGE_DIRECTIONS }, (_, k) => ({
    x: Math.round(at.x + radius * Math.cos((2 * Math.PI * k) / NUDGE_DIRECTIONS)),
    y: Math.round(at.y + radius * Math.sin((2 * Math.PI * k) / NUDGE_DIRECTIONS)),
  })));
}

/**
 * Small, careful moves: each node in turn goes to the place among `nudgesOf` it that leaves the
 * graph tidiest, if that is `allowed` (D94), within `boundsFor` (D93), and tidier on what matters
 * (nodes touching, on edges, label overlaps, crossings: not merely nodes further apart, which is no
 * reason to grow a graph, D92); passes go on until none helps (`NUDGE_PASSES` at most). Only what
 * involves the node that moves is judged again.
 */
function nudge(
  nodes: readonly GraphNode[], drawn: readonly GraphNode[], lines: Line[], room: Room | undefined, allowed: (score: number[]) => boolean, gentle: Gentleness,
): readonly GraphNode[] {
  const n = nodes.length;
  const box = boundsFor(nodes, drawn, room);
  const xs = Float64Array.from(nodes, (node) => node.x);
  const ys = Float64Array.from(nodes, (node) => node.y);
  const chords = chordsOf(lines);
  const chordsAt = Array.from({ length: n }, () => [] as number[]);
  chords.forEach(([a, b], c) => {
    chordsAt[a].push(c);
    chordsAt[b].push(c);
  });
  const linesAt = Array.from({ length: n }, () => [] as number[]);
  lines.forEach(({ a, b }, l) => {
    linesAt[a].push(l);
    linesAt[b].push(l);
  });
  // Each line as drawn (its path, the box round it, its label), redrawn only when an end moves.
  const paths = lines.map(() => new Float64Array(2 * (CURVE_STEPS + 1)));
  const counts = new Int32Array(lines.length);
  const bounds = new Float64Array(4 * lines.length);
  const boxes: Array<Box | null> = lines.map(() => null);
  const redraw = (l: number) => {
    const count = (counts[l] = pathOf(lines[l], xs, ys, paths[l]));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let p = 0; p < count; p++) {
      minX = Math.min(minX, paths[l][2 * p]);
      maxX = Math.max(maxX, paths[l][2 * p]);
      minY = Math.min(minY, paths[l][2 * p + 1]);
      maxY = Math.max(maxY, paths[l][2 * p + 1]);
    }
    bounds.set([minX, minY, maxX, maxY], 4 * l);
    boxes[l] = labelOf(lines[l], xs, ys);
  };
  lines.forEach((_, l) => redraw(l));
  const edgeRoom = R + TIDY_ROOM.edge;
  const onEdge = (k: number, l: number) =>
    xs[k] > bounds[4 * l] - edgeRoom && xs[k] < bounds[4 * l + 2] + edgeRoom && ys[k] > bounds[4 * l + 1] - edgeRoom && ys[k] < bounds[4 * l + 3] + edgeRoom
    && nearest(paths[l], counts[l], xs[k], ys[k]).d < edgeRoom;
  const place = (v: number, x: number, y: number) => {
    xs[v] = x;
    ys[v] = y;
    for (const l of linesAt[v]) redraw(l);
  };

  // The screen's floor (`floorOf`), and how near v's nearest node is, as `local` last found it.
  const floor = floorOf(room);
  let nearestToV = Infinity;

  /** The counts (as `scoreOf`) of everything node v is part of: its pairs, its edges, their labels. */
  const local = (v: number): number[] => {
    let touching = 0, onEdges = 0, labels = 0, crossings = 0, close = 0, belowFloor = 0;
    nearestToV = Infinity;
    for (let u = 0; u < n; u++) {
      if (u === v) continue;
      const d = len(xs[u] - xs[v], ys[u] - ys[v]);
      if (d < 2 * R + TOUCH) touching++;
      if (d < NODE_ROOM) close++;
      if (d < floor) belowFloor++;
      nearestToV = Math.min(nearestToV, d);
    }
    const mine = linesAt[v];
    for (let l = 0; l < lines.length; l++) {
      if (mine.includes(l)) continue;
      if (onEdge(v, l)) onEdges++;
      const box = boxes[l];
      if (box && boxDistance(box, xs[v], ys[v]) < R + TIDY_ROOM.label) labels++;
    }
    mine.forEach((l, i) => {
      const { a, b } = lines[l];
      for (let k = 0; k < n; k++) if (k !== a && k !== b && onEdge(k, l)) onEdges++;
      const box = boxes[l];
      if (!box) return;
      for (let k = 0; k < n; k++) if (boxDistance(box, xs[k], ys[k]) < R + TIDY_ROOM.label) labels++;
      for (let o = 0; o < lines.length; o++) {
        const other = boxes[o];
        // A pair of v's own labels is counted once.
        if (o === l || !other || mine.indexOf(o) > -1 && mine.indexOf(o) < i) continue;
        if (overlapX(box, other, TIDY_ROOM.label) > 0 && overlapY(box, other, TIDY_ROOM.label) > 0) labels++;
      }
    });
    for (const c of chordsAt[v]) {
      const [a, b] = chords[c];
      for (let o = 0; o < chords.length; o++) {
        const [p, q] = chords[o];
        if (p === a || p === b || q === a || q === b) continue;
        if (crosses(xs[a], ys[a], xs[b], ys[b], xs[p], ys[p], xs[q], ys[q])) crossings++;
      }
    }
    return [touching, onEdges, labels, crossings, close, belowFloor];
  };

  let score = scoreOf(nodes, lines, room);
  // Every pair already keeps at least this far apart; a move must keep the moved node so too.
  const closest = Math.min(score[7], floor);
  let budget = NUDGE_WORK;
  // Roughly what judging one place costs: v's pairs, every line against v, v's lines against every node and label.
  let moved = false;
  for (let pass = 0; pass < NUDGE_PASSES && budget > 0; pass++) {
    let any = false;
    for (let v = 0; v < n && budget > 0; v++) {
      const x0 = xs[v];
      const y0 = ys[v];
      const before = local(v);
      const cost = n + lines.length + linesAt[v].length * (n + lines.length + chords.length);
      let best: { x: number; y: number; score: number[] } | null = null;
      for (const at of nudgesOf({ x: x0, y: y0 })) {
        budget -= cost;
        if (at.x < box.minX || at.x > box.maxX || at.y < box.minY || at.y > box.maxY) continue;
        place(v, at.x, at.y);
        const after = local(v);
        const trial = [outsideOf(xs, ys, room), ...score.slice(1, 7).map((s, k) => s - before[k] + after[k]), Math.min(score[7], nearestToV)];
        if (nearestToV < closest) continue;
        if (allowed(trial) && tidier(trial.slice(0, 5), (best?.score ?? score).slice(0, 5)) && gentle.ok(xs, ys)) best = { x: at.x, y: at.y, score: trial };
      }
      place(v, best?.x ?? x0, best?.y ?? y0);
      if (best) {
        score = best.score;
        any = moved = true;
      }
    }
    if (!any) break;
  }
  return moved ? nodes.map((node, i) => (xs[i] === node.x && ys[i] === node.y ? node : { ...node, x: xs[i], y: ys[i] })) : nodes;
}

/**
 * Which scores a result may have, against the drawing's (D94): no more nodes touching, nodes on
 * edges or label overlaps than the drawing has, and no more crossings, except that crossings may rise
 * by a tenth (rounded up) where fewer edges run over nodes. Where the drawing has nodes on top of
 * each other and the result fewer, crossings are not held to the drawing's (D93: a pile spreads as
 * far as it needs): edges lying on top of each other hide their crossings, so its count means nothing.
 * Nor may any pair come closer than the screen's floor allows (`floorOf`, D91).
 */
function allowedBy(drawn: number[], room: Room | undefined) {
  const [outside, touching, onEdge, labels, crossings, , belowFloor, nearestPair] = drawn;
  // D91: no pair closer than it was drawn, or than the screen's floor, whichever is less; and no
  // more pairs under the floor than the drawing had.
  const closest = Math.min(nearestPair, floorOf(room));
  return (score: number[]) =>
    score[0] <= outside && score[1] <= touching && score[2] <= onEdge && score[3] <= labels
    && (score[4] <= crossings || (score[1] < touching) || (score[2] < onEdge && score[4] <= crossings + Math.ceil(crossings / 10)))
    && score[6] <= belowFloor && score[7] >= closest;
}

/**
 * How far a tidied graph may reach, across and down, about the middle of the graph at hand (D93): at
 * most twice as far as the learner drew it (`origin`), and never past the `room` on screen. An axis
 * where twice is less than a square grid of the nodes needs (⌈√n⌉ times the room between nodes,
 * centre to centre: a pile) gets that grid with a row to spare for their edges' labels, ⌈√n⌉ + 1
 * times. Never smaller than the graph at hand already is.
 */
export function boundsFor(nodes: readonly Point[], origin: readonly Point[], room: Room | undefined): Bounds {
  const extent = (ps: readonly Point[], axis: "x" | "y") => Math.max(...ps.map((p) => p[axis])) - Math.min(...ps.map((p) => p[axis]));
  const side = Math.ceil(Math.sqrt(nodes.length));
  const reach = (axis: "x" | "y", screen: number | undefined) => {
    const twice = MAX_GROWTH * extent(origin, axis);
    const most = twice < side * NODE_ROOM ? (side + 1) * NODE_ROOM : twice;
    return Math.max(Math.min(most, screen ?? Infinity), extent(nodes, axis));
  };
  const w = reach("x", room?.width) / 2;
  const h = reach("y", room?.height) / 2;
  const mx = (Math.min(...nodes.map((p) => p.x)) + Math.max(...nodes.map((p) => p.x))) / 2;
  const my = (Math.min(...nodes.map((p) => p.y)) + Math.max(...nodes.map((p) => p.y))) / 2;
  return { minX: mx - w, maxX: mx + w, minY: my - h, maxY: my + h };
}

/**
 * What a layout is judged on, most important first: how far it reaches past the `room` on screen
 * (D91: the whole graph shows on a phone), nodes that touch, nodes on edges, label overlaps,
 * crossings, and last nodes closer than the room between nodes. Nodes that do not touch are not
 * worth blowing a graph up for: only a layout otherwise as tidy brings them further apart.
 */
function scoreOf(nodes: readonly Point[], lines: Line[], room: Room | undefined): number[] {
  const xs = Float64Array.from(nodes, (n) => n.x);
  const ys = Float64Array.from(nodes, (n) => n.y);
  const { nodeOverlaps: touching, nodeOnEdge, labelOverlaps } = collisionsOf(xs, ys, lines, 2 * R + TOUCH);
  const { nodeOverlaps: close } = collisionsOf(xs, ys, [], NODE_ROOM);
  const { nodeOverlaps: belowFloor } = collisionsOf(xs, ys, [], floorOf(room));
  let nearestPair = Infinity;
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) nearestPair = Math.min(nearestPair, len(xs[i] - xs[j], ys[i] - ys[j]));
  // The last two are not ranked (see `tidier`), only held to the drawing's (`allowedBy`).
  return [outsideOf(xs, ys, room), touching, nodeOnEdge, labelOverlaps, crossingsOf(xs, ys, lines), close, belowFloor, nearestPair];
}

/** How many of a score's counts `tidier` ranks: the rest are only held to the drawing's. */
const RANKED = 6;

/** How far, in all, a layout reaches past the room on screen, across and down (whole units). */
function outsideOf(xs: ArrayLike<number>, ys: ArrayLike<number>, room: Room | undefined) {
  if (!room) return 0;
  const over = (vs: ArrayLike<number>, most: number) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < vs.length; i++) {
      lo = Math.min(lo, vs[i]);
      hi = Math.max(hi, vs[i]);
    }
    return Math.max(0, hi - lo - most);
  };
  return Math.ceil(over(xs, room.width) + over(ys, room.height));
}

/**
 * D98: how gentle a layout is against the drawing. The pairs of nodes whose order counts (at least a
 * radius apart on that axis, and not on top of each other in the drawing: nodes piled up have no
 * order to keep, they have to come apart), and each node's side of the drawing's middle (a node
 * within a radius of it has none). A gentle layout keeps `ORDER_KEPT` of those orders and moves no
 * node to the other side of the middle. A pair drawn `ORDER_NEAR` or more apart the other way counts
 * as kept whatever the layout does. `asBefore` (a graph drawn as one crowd): far pairs turned round
 * count too, as Tidy always has.
 */
function gentleness(origin: readonly Point[], asBefore: boolean) {
  const n = origin.length;
  // Each pair's order on an axis, and whether the pair was drawn near the other way.
  const pairs: Array<[number, number, "x" | "y", number, boolean]> = [];
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (len(origin[i].x - origin[j].x, origin[i].y - origin[j].y) < 2 * R + TOUCH) continue;
      for (const axis of ["x", "y"] as const) {
        const was = origin[i][axis] - origin[j][axis];
        const apart = axis === "x" ? origin[i].y - origin[j].y : origin[i].x - origin[j].x;
        if (Math.abs(was) < R) continue;
        pairs.push([i, j, axis, Math.sign(was), Math.abs(apart) < ORDER_NEAR]);
      }
    }
  }
  const middle = (vs: ArrayLike<number>) => {
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < vs.length; i++) {
      lo = Math.min(lo, vs[i]);
      hi = Math.max(hi, vs[i]);
    }
    return (lo + hi) / 2;
  };
  const sideOf = (axis: "x" | "y") => {
    const m = middle(origin.map((p) => p[axis]));
    return origin.map((p) => (Math.abs(p[axis] - m) >= R ? Math.sign(p[axis] - m) : 0));
  };
  const sides = { x: sideOf("x"), y: sideOf("y") };
  const most = Math.floor((1 - ORDER_KEPT) * pairs.length);
  return {
    /** Orders the layout turns round: of the near pairs (the only ones that count), and of all pairs. */
    flips(xs: ArrayLike<number>, ys: ArrayLike<number>) {
      let count = 0;
      let all = 0;
      for (const [i, j, axis, sign, isNear] of pairs) {
        const vs = axis === "x" ? xs : ys;
        if (Math.sign(vs[i] - vs[j]) === sign) continue;
        all++;
        if (isNear) count++;
      }
      return { near: count, all };
    },
    /** Whether the layout puts a node more than a radius to the other side of its middle. */
    crossesMiddle(xs: ArrayLike<number>, ys: ArrayLike<number>) {
      for (const axis of ["x", "y"] as const) {
        const vs = axis === "x" ? xs : ys;
        const m = middle(vs);
        for (let i = 0; i < n; i++) if (sides[axis][i] !== 0 && (vs[i] - m) * sides[axis][i] < -R) return true;
      }
      return false;
    },
    ok(xs: ArrayLike<number>, ys: ArrayLike<number>) {
      const flips = this.flips(xs, ys);
      return (asBefore ? flips.all : flips.near) <= most && !this.crossesMiddle(xs, ys);
    },
  };
}

type Gentleness = ReturnType<typeof gentleness>;

/** Whether the layout at `at` (by id) is gentle (see `gentleness`). */
const gentleAt = (gentle: Gentleness, nodes: readonly GraphNode[], at: ReadonlyMap<number, Point>) =>
  gentle.ok(nodes.map((node) => at.get(node.id)!.x), nodes.map((node) => at.get(node.id)!.y));

/** Whether a layout scored `a` is strictly tidier than one scored `b` (the first difference decides). */
function tidier(a: number[], b: number[]) {
  const i = a.findIndex((v, k) => k < RANKED && v !== b[k]);
  return i >= 0 && a[i] < b[i];
}

/**
 * One go at tidying the graph at `from` (`origin` is how the learner drew it), as `tidyLayout`: the
 * widest room between nodes whose result fits the screen, is `allowed` and is tidier than `from`, or
 * else the tidiest allowed result any room gave (one too big for the screen shrunk evenly to fit);
 * null when none is allowed.
 */
function tidyOnce(
  from: readonly GraphNode[], origin: readonly GraphNode[], edges: ReadonlyMap<number, readonly GraphEdge[]>, room: Room | undefined, lines: Line[],
  allowed: (score: number[]) => boolean, gentle: Gentleness,
) {
  const start = scoreOf(from, lines, room);
  let best: { at: Map<number, Point>; score: number[] } | null = null;
  // A graph drawn all as one crowd (no node with room around it) spreads as a whole, as it always has.
  const oneCrowd = isOneCrowd(origin);
  // The nodes that have room: a crowd may shove one aside (`local`), but not far (see `SHOVE`).
  const hadRoom = new Uint8Array(from.length).fill(1);
  for (const part of problemsOf(Float64Array.from(from, (p) => p.x), Float64Array.from(from, (p) => p.y), lines)) for (const i of part) hadRoom[i] = 0;
  const shovedFar = (at: Map<number, Point>) => from.some((node, i) => hadRoom[i] && len(at.get(node.id)!.x - node.x, at.get(node.id)!.y - node.y) > SHOVE);
  // Spreading where it is, no node drawn in no crowd ends more than `SHOVE` from where the learner
  // drew it, whatever line it is caught up in, and over every go (each starts from the last; one a go
  // that grew the whole graph took further, from where it is: `tetherOf`).
  const anchor = tetherOf(from, origin);
  const thrown = (at: Map<number, Point>) => from.some((node, i) => anchor.on[i] && len(at.get(node.id)!.x - anchor.x[i], at.get(node.id)!.y - anchor.y[i]) > SHOVE + 1);
  // A drawing too big for the screen has to change: being readable as drawn is no reason to leave it.
  const fitsAsDrawn = start[0] === 0;
  const fromDrawing = from.every((node, i) => node.x === origin[i].x && node.y === origin[i].y);
  // Whether the best result so far fits the screen as it is (not shrunk).
  let fits = false;
  for (const gap of GAPS) {
    // Crowds spread about their own middles first, the nodes with room held still; where that is
    // not allowed, not gentle or leaves something colliding, crowds may push those nodes; and where
    // that fails too, the whole graph spreads about its middle (`Spreading`). Each goes with the same
    // checking to spend, and is taken where it is tidier.
    const left = work;
    let tidied: ReturnType<typeof tidyWith> | null = null;
    let shrunk = false;
    // A closer room tried only because what fit is not readable yet (see below): the whole graph spreads.
    const readableOnly = fits && best !== null;
    for (const spreading of oneCrowd || readableOnly ? (["whole"] as const) : (["still", "local", "whole"] as const)) {
      if (spreading !== "still") work = left;
      tidied = tidyWith(from, origin, edges, 2 * R + gap, room, spreading);
      const at = room ? shrunkInto(tidied.at, room) : tidied.at;
      shrunk = at !== tidied.at;
      const score = scoreOf([...at.values()], lines, room);
      const ok = allowed(score) && gentleAt(gentle, from, at)
        && (tidied.whole || !thrown(tidied.at)) && (spreading !== "local" || !shovedFar(at));
      if (ok && (!best || tidier(score, best.score))) {
        best = { at, score };
        fits = at === tidied.at;
      }
      // Shrunk to fit the screen, the room between nodes counts as it ends up, after the shrink.
      const spaced = !shrunk || score[6] === 0;
      if (!tidied.messy || tidied.whole || (ok && spaced && readable(score) && tidied.clean)) break;
      // Readable where it is (nothing touching, no edge over a node, no label on a node or label), or
      // readable already: kept, not traded for a little more room or fewer crossings by moving nodes
      // that had room.
      if ((ok && readable(score) && spaced) || (readable(start) && fitsAsDrawn)) break;
    }
    // A graph that was readable already, and fits, only had its crossings looked at: closer nodes would not help.
    if (!room || (!tidied!.messy && !shrunk)) break;
    // Not readable yet (a line still over a node, say, where the nodes that had room were held): the
    // closer rooms are tried too, the whole graph spreading among them.
    if ((fits && tidier(best!.score, start) && (oneCrowd || readable(best!.score) || fromDrawing)) || work <= 0) break;
  }
  // Plain even growth of each crowded part (`problemsOf`) about its own middle, both ways or one
  // (D100), as far as its box allows (D93): it keeps the part's orders and crossings, and on a busy
  // graph is often what clears lines over nodes; nodes with room stay where they are. Taken only
  // where it helps more than spacing (as `nudge`: nodes merely further apart are no reason to grow a
  // graph), and not for nodes on top of each other, which growing cannot part (they go to the
  // pushing). Tried when the pushing found nothing tidier, so a graph it can tidy pays nothing for it.
  const xs = Float64Array.from(from, (node) => node.x);
  const ys = Float64Array.from(from, (node) => node.y);
  const boxOf = boxesFor(xs, ys, origin, room, boundsFor(from, origin, room));
  const stuck = !best || !tidier(best.score, start);
  // Where growing the parts alone helps nothing (or the graph was drawn as one crowd), the whole graph
  // grows about its middle: from the drawing only, not on top of a go that spread crowds where they
  // are (that would throw the nodes it held still twice as far).
  const all = from.map((_, i) => i);
  const local = oneCrowd ? [] : problemsOf(xs, ys, lines);
  const growths = local.length === 0 ? [[all]] : fromDrawing ? [local, [all]] : [local];
  for (const parts of start[1] === 0 && stuck ? growths : []) {
    let grown = false;
    for (const [across, down] of GROWTHS) {
      const at = grownBy(from, across, down, parts, boxOf);
      if (!at || (parts === local && thrown(at))) continue;
      const score = scoreOf([...at.values()], lines, room);
      if (!allowed(score) || !tidier(score.slice(0, RANKED - 1), start.slice(0, RANKED - 1)) || !gentleAt(gentle, from, at)) continue;
      grown = true;
      if (!best || tidier(score, best.score)) best = { at, score };
    }
    if (grown) break;
  }
  return best?.at ?? null;
}

/** How far a crowd spreading where it is may shove a node that had room, at most: the room between nodes. */
const SHOVE = NODE_ROOM;

/** Whether a layout scored so has nothing touching, no edge over a node and no label overlap. */
const readable = (score: number[]) => score[1] === 0 && score[2] === 0 && score[3] === 0;

/** The even growths Tidy tries, across and down (see `tidyOnce`). */
const GROWTHS = [1.1, 1.25, 1.5, 2].flatMap((f) => [[f, f], [f, 1], [1, f]]);

/**
 * The layout with each of the `parts` grown about its own middle by up to `across` and `down`, within
 * its box (`boxOf`); the other nodes stay. Null when none would grow.
 */
function grownBy(
  nodes: readonly GraphNode[], across: number, down: number, parts: number[][], boxOf: (part: number[]) => Bounds,
): Map<number, Point> | null {
  const xs = Float64Array.from(nodes, (n) => n.x);
  const ys = Float64Array.from(nodes, (n) => n.y);
  let grew = false;
  for (const part of parts) if (grow(xs, ys, boxOf(part), across, down, part)) grew = true;
  if (!grew) return null;
  return new Map(nodes.map((n, i) => [n.id, xs[i] === n.x && ys[i] === n.y ? { x: n.x, y: n.y } : { x: Math.round(xs[i]), y: Math.round(ys[i]) }]));
}

/**
 * Nodes in parts: `join` puts nodes in one part (and whatever parts they were in already); `parts`
 * lists the parts of two or more nodes, each in node order, by their first node.
 */
function partition(n: number) {
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const find = (i: number) => {
    while (parent[i] !== i) i = parent[i] = parent[parent[i]];
    return i;
  };
  return {
    join(a: number, ...others: number[]) {
      for (const b of others) {
        const [p, q] = [find(a), find(b)];
        if (p !== q) parent[Math.max(p, q)] = Math.min(p, q);
      }
    },
    parts(): number[][] {
      const by = new Map<number, number[]>();
      for (let i = 0; i < n; i++) {
        const root = find(i);
        const part = by.get(root);
        if (part) part.push(i);
        else by.set(root, [i]);
      }
      return [...by.values()].filter((part) => part.length > 1);
    },
  };
}

/**
 * Where the nodes the learner drew in no crowd (`crowdsOf` the drawing, `origin`, at the room between
 * nodes) are held to, within `SHOVE`, while crowds spread where they are: where they were drawn; or,
 * for one already further from there in `at` (a go that grew the whole graph), where it is.
 */
function tetherOf(at: readonly Point[], origin: readonly Point[]): Tether {
  const on = new Uint8Array(at.length).fill(1);
  for (const crowd of crowdsOf(Float64Array.from(origin, (p) => p.x), Float64Array.from(origin, (p) => p.y), NODE_ROOM)) for (const i of crowd) on[i] = 0;
  const away = (i: number) => len(at[i].x - origin[i].x, at[i].y - origin[i].y) > SHOVE + 1;
  return { x: Float64Array.from(at, (p, i) => (away(i) ? p.x : origin[i].x)), y: Float64Array.from(at, (p, i) => (away(i) ? p.y : origin[i].y)), on };
}

/** Whether every node is in one crowd (`crowdsOf`, at the room between nodes on any screen). */
function isOneCrowd(nodes: readonly Point[]) {
  const crowds = crowdsOf(Float64Array.from(nodes, (p) => p.x), Float64Array.from(nodes, (p) => p.y), NODE_ROOM + SLACK);
  return crowds.length === 1 && crowds[0].length === nodes.length;
}

/** The crowds: nodes closer than `within` centre to centre, and the nodes those are that close to, and so on. */
function crowdsOf(xs: Float64Array, ys: Float64Array, within: number): number[][] {
  const n = xs.length;
  const crowds = partition(n);
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(xs[i] - xs[j]) < within && Math.abs(ys[i] - ys[j]) < within && len(xs[i] - xs[j], ys[i] - ys[j]) < within) crowds.join(i, j);
    }
  }
  return crowds.parts();
}

/**
 * The parts of the graph something is wrong in, as `untidiness` counts it: nodes without the room
 * between them (and the nodes those crowd), a node on an edge with the edge's ends, a label on a node
 * with the node and the label's edge's ends, two labels on each other with both edges' ends.
 */
function problemsOf(xs: Float64Array, ys: Float64Array, lines: Line[]): number[][] {
  const n = xs.length;
  const parts = partition(n);
  for (const crowd of crowdsOf(xs, ys, NODE_ROOM)) parts.join(crowd[0], ...crowd);
  const path = new Float64Array(2 * (CURVE_STEPS + 1));
  const labels = lines.map((l) => labelOf(l, xs, ys));
  lines.forEach((line, li) => {
    const count = pathOf(line, xs, ys, path);
    for (let k = 0; k < n; k++) {
      if (k !== line.a && k !== line.b && nearest(path, count, xs[k], ys[k]).d < R + TIDY_ROOM.edge) parts.join(k, line.a, line.b);
    }
    const box = labels[li];
    if (!box) return;
    for (let k = 0; k < n; k++) if (boxDistance(box, xs[k], ys[k]) < R + TIDY_ROOM.label) parts.join(k, line.a, line.b);
    for (let lj = li + 1; lj < lines.length; lj++) {
      const other = labels[lj];
      if (other && overlapX(box, other, TIDY_ROOM.label) > 0 && overlapY(box, other, TIDY_ROOM.label) > 0) parts.join(line.a, line.b, lines[lj].a, lines[lj].b);
    }
  });
  return parts.parts();
}

/**
 * The box a part of the graph (by node) may grow within, as `boundsFor` it alone (about its own
 * middle, at most twice as far as it was drawn, `origin`), within the whole graph's box (`whole`),
 * growing clear of the graph's middle (see `grow`); the whole graph's box for the whole graph.
 */
function boxesFor(xs: Float64Array, ys: Float64Array, origin: readonly Point[], room: Room | undefined, whole: Bounds) {
  return (part: number[]): Bounds => {
    if (part.length === xs.length) return whole;
    const own = boundsFor(part.map((i) => ({ x: xs[i], y: ys[i] })), part.map((i) => origin[i]), room);
    return {
      minX: Math.max(own.minX, whole.minX), maxX: Math.min(own.maxX, whole.maxX),
      minY: Math.max(own.minY, whole.minY), maxY: Math.min(own.maxY, whole.maxY),
      clear: true,
    };
  };
}

/** The layout as it is when it fits the room; else shrunk evenly about its middle until it does. */
function shrunkInto(at: Map<number, Point>, room: Room): Map<number, Point> {
  const xs = [...at.values()].map((p) => p.x);
  const ys = [...at.values()].map((p) => p.y);
  const [minX, maxX, minY, maxY] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  if (maxX - minX <= room.width && maxY - minY <= room.height) return at;
  const scale = Math.min(room.width / (maxX - minX), room.height / (maxY - minY));
  const mx = (minX + maxX) / 2;
  const my = (minY + maxY) / 2;
  return new Map([...at].map(([id, p]) => [id, { x: Math.round(mx + (p.x - mx) * scale), y: Math.round(my + (p.y - my) * scale) }]));
}

/**
 * How `tidyWith` spreads crowds: about their own middles with the nodes that had room held still
 * (`still`), the same but letting a crowd push them (`local`), or the whole graph about its middle.
 */
type Spreading = "still" | "local" | "whole";

/**
 * Tidy from `nodes`, with nodes at least `apart` centre to centre (growing no further than `room`):
 * no node passes another it had not passed there, and the edges end up crossing no more than they
 * did, where it can; the graph stays within `boundsFor` the graph as the learner drew it (`origin`).
 * `spreading`: how crowds spread (see `Spreading`; a graph that is one crowd grows as a whole). Also
 * whether anything collided to begin with, whether anything still does (`clean`), and whether the
 * whole graph grew (`whole`).
 */
function tidyWith(
  nodes: readonly GraphNode[], origin: readonly GraphNode[], edges: ReadonlyMap<number, readonly GraphEdge[]>, apart: number, room: Room | undefined,
  spreading: Spreading,
) {
  const drawn = nodes;
  const n = nodes.length;
  const xs = Float64Array.from(nodes, (node) => node.x);
  const ys = Float64Array.from(nodes, (node) => node.y);
  let messy = false;
  let clean = true;
  const local = spreading !== "whole";
  let whole = !local;
  if (n >= 2) {
    const lines = linesOf(nodes, edges);
    const collided = collisionsOf(xs, ys, lines, apart);
    messy = collided.nodeOverlaps + collided.nodeOnEdge + collided.labelOverlaps > 0;
    // Where the graph may reach (D93): twice as far as drawn, and the room on screen, at most; and
    // where each part of it may (`boxesFor`).
    const box = boundsFor(nodes, origin, room);
    const drawnBox = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
    unstack(xs, ys);
    if (messy) {
      const crossed = crossingsOf(Float64Array.from(drawn, (node) => node.x), Float64Array.from(drawn, (node) => node.y), lines);
      // Not `local`, or all one crowd (at the room between nodes on any screen): the graph grows as a
      // whole, in `spread` and where pushing stalls.
      const crowds = local ? crowdsOf(xs, ys, NODE_ROOM + SLACK) : [];
      whole ||= crowds.length === 1 && crowds[0].length === n;
      // The nodes that had room, in no crowd and in nothing wrong: crowds push off them, not them away.
      const settled = new Uint8Array(n).fill(spreading === "still" ? 1 : 0);
      if (spreading === "still") for (const part of problemsOf(xs, ys, lines)) for (const i of part) settled[i] = 0;
      // Held still, a node in no crowd moves at most `SHOVE` from here, even to clear a line; and
      // spreading where it is either way, a node the learner drew in no crowd moves at most `SHOVE`
      // from where they drew it.
      const tether: Tether | null = local ? { x: xs.slice(), y: ys.slice(), on: new Uint8Array(n).fill(spreading === "still" ? 1 : 0) } : null;
      for (const crowd of tether ? crowds : []) for (const i of crowd) tether!.on[i] = 0;
      const anchor = tetherOf(nodes, origin);
      for (let i = 0; tether && i < n; i++) {
        if (!anchor.on[i]) continue;
        tether.on[i] = 1;
        tether.x[i] = anchor.x[i];
        tether.y[i] = anchor.y[i];
      }
      // Held still, the graph also keeps within its own outline, but for the room its crowds need.
      const reach = spreading === "still" && !whole ? outlineFor(drawnBox, crowds, xs, ys, apart, box) : box;
      const boxOf = boxesFor(xs, ys, origin, room, reach);
      spread(xs, ys, whole ? null : boxOf, reach, apart);
      // Rounds of bolder moves against crossings (a node may land on an edge or label, which pushing
      // apart then clears), pushing apart, and careful moves; until the edges cross no more than they
      // did, keeping the clean layout with the fewest crossings.
      let best: { xs: Float64Array; ys: Float64Array; clean: boolean; crossings: number } | null = null;
      for (let round = 0; round < ATTEMPTS; round++) {
        uncross(xs, ys, lines, origin, false, apart, reach, tether);
        const clean = pushApart(xs, ys, lines, reach, whole ? null : { boxOf, origin, settled, tether }, apart) === 0;
        uncross(xs, ys, lines, origin, true, apart, reach, tether);
        const crossings = crossingsOf(xs, ys, lines);
        if (!best || (clean && !best.clean) || (clean === best.clean && crossings < best.crossings)) best = { xs: xs.slice(), ys: ys.slice(), clean, crossings };
        // Done once clean and crossing no more than in the drawing: more rounds would move more.
        if (clean && crossings <= crossed) break;
      }
      xs.set(best!.xs);
      ys.set(best!.ys);
      clean = best!.clean;
      // A held node a growing part carried further than `SHOVE` comes back to it.
      for (let i = 0; tether && i < n; i++) {
        const away = len(xs[i] - tether.x[i], ys[i] - tether.y[i]);
        if (!tether.on[i] || away <= SHOVE) continue;
        xs[i] = tether.x[i] + ((xs[i] - tether.x[i]) * SHOVE) / away;
        ys[i] = tether.y[i] + ((ys[i] - tether.y[i]) * SHOVE) / away;
        clean = false;
      }
    } else {
      uncross(xs, ys, lines, origin, true, apart, box, null);
    }
  }
  const at = new Map(nodes.map((node, i) => {
    const moved = Math.abs(xs[i] - node.x) >= 0.5 || Math.abs(ys[i] - node.y) >= 0.5;
    return [node.id, moved ? { x: Math.round(xs[i]), y: Math.round(ys[i]) } : { x: node.x, y: node.y }];
  }));
  return { at, messy, clean, whole };
}

/**
 * The box round the drawing (`outline`), widened by a twentieth of it each side, and further on a
 * side a crowd needs more room on than it has there (a square grid of its nodes, `apart` and a little
 * between them); within `box`.
 */
function outlineFor(outline: Bounds, crowds: number[][], xs: Float64Array, ys: Float64Array, apart: number, box: Bounds): Bounds {
  const extra = { minX: 0.05 * (outline.maxX - outline.minX), maxX: 0, minY: 0.05 * (outline.maxY - outline.minY), maxY: 0 };
  extra.maxX = extra.minX;
  extra.maxY = extra.minY;
  for (const crowd of crowds) {
    const half = (Math.ceil(Math.sqrt(crowd.length)) * (apart + SLACK)) / 2;
    const { x, y } = middleOf(Float64Array.from(crowd, (i) => xs[i]), Float64Array.from(crowd, (i) => ys[i]));
    extra.minX = Math.max(extra.minX, half - (x - outline.minX));
    extra.maxX = Math.max(extra.maxX, half - (outline.maxX - x));
    extra.minY = Math.max(extra.minY, half - (y - outline.minY));
    extra.maxY = Math.max(extra.maxY, half - (outline.maxY - y));
  }
  return {
    minX: Math.max(box.minX, outline.minX - extra.minX), maxX: Math.min(box.maxX, outline.maxX + extra.maxX),
    minY: Math.max(box.minY, outline.minY - extra.minY), maxY: Math.min(box.maxY, outline.maxY + extra.maxY),
  };
}

/** Nodes stacked on one spot fan out a little from it (a sunflower, in list order), so they can be told apart and pushed apart. */
function unstack(xs: Float64Array, ys: Float64Array) {
  // Judged by where the nodes were drawn: each fanned-out node still counts on its spot, so the
  // next one on it takes the next place (its own angle and distance).
  const x0 = xs.slice();
  const y0 = ys.slice();
  for (let i = 1; i < xs.length; i++) {
    let k = 0;
    for (let j = 0; j < i; j++) if (Math.abs(x0[i] - x0[j]) < 0.5 && Math.abs(y0[i] - y0[j]) < 0.5) k++;
    if (k === 0) continue;
    const angle = k * 2.399963229728653; // the golden angle
    xs[i] = x0[i] + 4 * Math.sqrt(k) * Math.cos(angle);
    ys[i] = y0[i] + 4 * Math.sqrt(k) * Math.sin(angle);
  }
}

/** A box node centres keep within. */
interface Bounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** For a part of the graph: it grows clear of the middle of the whole graph (see `grow`). */
  clear?: boolean;
}

/**
 * Each crowd (`crowdsOf`: nodes closer than the room between nodes, with the nodes they crowd), where
 * most of its nodes sit closer to their nearest neighbour than that, grows about its own middle until
 * they do (up to `MAX_SPREAD`), within its box (`boxOf`); nodes with room stay where they are. Growing
 * moves no node of the crowd past another, across or down, and makes or unmakes no crossing within
 * it. A clump grows as far as a square grid of its nodes needs (a row, a row's worth); nodes on the
 * very same spot are then left to the pushing. Without `boxOf` the whole graph is one crowd that
 * grows about its middle, a clump as far as its `box` allows.
 */
function spread(xs: Float64Array, ys: Float64Array, boxOf: ((part: number[]) => Bounds) | null, box: Bounds, apart: number) {
  const n = xs.length;
  const target = apart + SLACK;
  for (const crowd of boxOf ? crowdsOf(xs, ys, target) : [Array.from(xs, (_, i) => i)]) {
    const nearestTo = crowd.map((i) => {
      let best = Infinity;
      for (const j of crowd) if (j !== i) best = Math.min(best, len(xs[i] - xs[j], ys[i] - ys[j]));
      return best;
    }).sort((p, q) => p - q);
    const median = nearestTo[Math.floor((crowd.length - 1) / 2)];
    if (median >= 0.95 * target) continue;
    // D100: only the way nodes crowd each other grows (a row of nodes too close side by side grows across).
    let across = false;
    let down = false;
    for (const i of crowd) {
      for (const j of crowd) {
        if (j <= i) continue;
        const ex = Math.abs(xs[i] - xs[j]);
        const ey = Math.abs(ys[i] - ys[j]);
        if (len(ex, ey) >= target) continue;
        if (ex >= ey) across = true;
        else down = true;
      }
    }
    const whole = crowd.length === n;
    const clump = median < 0.5 * target;
    // A clump grows as far as it may: growing keeps every order (D98), where pushing a crowd apart
    // would turn many round. The whole graph, as far as its box allows; a crowd within it, as far as a
    // grid of its nodes needs (its rows or columns `target` apart), so the nodes around it keep their
    // places.
    const rows = across && down ? Math.ceil(Math.sqrt(crowd.length)) : crowd.length;
    const fill = (vs: Float64Array) => {
      let lo = Infinity, hi = -Infinity;
      for (const i of crowd) {
        lo = Math.min(lo, vs[i]);
        hi = Math.max(hi, vs[i]);
      }
      return whole ? Infinity : Math.max(1, ((rows - 1) * target) / Math.max(hi - lo, 1));
    };
    const scale = (vs: Float64Array) => (clump ? fill(vs) : Math.min(MAX_SPREAD, target / median));
    grow(xs, ys, whole ? box : boxOf!(crowd), across ? scale(xs) : 1, down ? scale(ys) : 1, crowd);
  }
}

/**
 * The nodes `members` (all of them when not given) grow about their middle by up to `across` and
 * `down`, as far as `box` allows; returns whether they grew. A part of the graph whose box is to
 * `clear` the middle of the whole graph grows no node across it (D98): where the part reaches over
 * the middle it grows about the middle instead, and where it lies to one side, about a point far
 * enough out that its nearest node comes to the middle at most.
 */
function grow(xs: Float64Array, ys: Float64Array, box: Bounds, across: number, down: number, members?: readonly number[]) {
  const ids = members ?? Array.from(xs, (_, i) => i);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const i of ids) {
    minX = Math.min(minX, xs[i]);
    maxX = Math.max(maxX, xs[i]);
    minY = Math.min(minY, ys[i]);
    maxY = Math.max(maxY, ys[i]);
  }
  const sx = Math.max(1, Math.min(across, (box.maxX - box.minX) / Math.max(maxX - minX, 1)));
  const sy = Math.max(1, Math.min(down, (box.maxY - box.minY) / Math.max(maxY - minY, 1)));
  if (sx <= 1.001 && sy <= 1.001) return false;
  const about = (lo: number, hi: number, scale: number, middle: number | undefined) => {
    const own = (lo + hi) / 2;
    if (middle === undefined || scale <= 1) return own;
    if (lo <= middle && middle <= hi) return middle;
    return lo > middle ? Math.min(own, (scale * lo - middle) / (scale - 1)) : Math.max(own, (scale * hi - middle) / (scale - 1));
  };
  const middle = box.clear ? middleOf(xs, ys) : undefined;
  const mx = about(minX, maxX, sx, middle?.x);
  const my = about(minY, maxY, sy, middle?.y);
  for (const i of ids) {
    xs[i] = Math.max(box.minX, Math.min(box.maxX, mx + (xs[i] - mx) * sx));
    ys[i] = Math.max(box.minY, Math.min(box.maxY, my + (ys[i] - my) * sy));
  }
  return true;
}

/** The middle of the box round the nodes. */
function middleOf(xs: Float64Array, ys: Float64Array): Point {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < xs.length; i++) {
    minX = Math.min(minX, xs[i]);
    maxX = Math.max(maxX, xs[i]);
    minY = Math.min(minY, ys[i]);
    maxY = Math.max(maxY, ys[i]);
  }
  return { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
}

/** Nodes kept within `SHOVE` of where they were (`x`, `y`), those `on`. */
interface Tether {
  x: Float64Array;
  y: Float64Array;
  on: Uint8Array;
}

/** A direction for two things on the very same spot, the same every time. */
function fallback(i: number, j: number) {
  const angle = ((i * 7 + j * 3) % 16) * (Math.PI / 8);
  return [Math.cos(angle), Math.sin(angle)];
}

/**
 * Rounds of pushing apart whatever collides, until nothing does (or `ROUNDS` run out): two nodes
 * along the line between them, a node and an edge it sits on away from each other, a label and a node
 * apart (a label on its own edge's node lengthens the edge), two labels apart by their edges' ends.
 * Where pushing stalls, what collides grows a little: with `parts`, each part that collides about its
 * own middle, within its box (`boxesFor`); without, the whole graph about its middle.
 */
function pushApart(
  xs: Float64Array, ys: Float64Array, lines: Line[], box: Bounds,
  parts: { boxOf: (part: number[]) => Bounds; origin: readonly Point[]; settled: Uint8Array; tether: Tether | null } | null, apart: number,
): number {
  const n = xs.length;
  // Pushing crowds apart where they are (`parts`), no node is pushed over the middle of the graph
  // (D98): a node drawn a radius or more to one side of the drawing's middle stops at the middle.
  const sides = parts && (["x", "y"] as const).map((axis) => {
    const vs = parts.origin.map((p) => p[axis]);
    const middle = (Math.min(...vs) + Math.max(...vs)) / 2;
    return vs.map((v) => (Math.abs(v - middle) >= R ? Math.sign(v - middle) : 0));
  });
  const dx = new Float64Array(n);
  const dy = new Float64Array(n);
  const path = new Float64Array(2 * (CURVE_STEPS + 1));
  const push = (i: number, x: number, y: number) => {
    dx[i] += x;
    dy[i] += y;
  };
  // The pushes of one collision, [node, x, y] each: the nodes that had room (`parts.settled`) stay
  // and the others take their share, unless every one of them had room.
  const still = parts?.settled;
  const shove = (moves: Array<[number, number, number]>) => {
    let all = 0;
    let free = 0;
    for (const [i, x, y] of moves) {
      const amount = len(x, y);
      all += amount;
      if (!still?.[i]) free += amount;
    }
    const scale = free > 0 ? all / free : 1;
    for (const [i, x, y] of moves) if (free === 0 || !still?.[i]) push(i, x * scale, y * scale);
  };
  const nodeRoom = apart + SLACK;
  const edgeRoom = R + TIDY_ROOM.edge + SLACK;
  const labelRoom = R + TIDY_ROOM.label + SLACK;
  const labelGap = TIDY_ROOM.label + SLACK;
  const pairs = new Set(lines.filter((l) => l.directed).map((l) => `${l.a}>${l.b}`));
  const twoWay = lines.map((l) => l.directed && pairs.has(`${l.b}>${l.a}`));
  // Collisions left, the fewest so far, and rounds since then.
  let left = 0;
  let fewest = Infinity;
  let stalled = 0;
  for (let round = 0; round < ROUNDS && work > 0; round++) {
    // Each line's path and label are worked out afresh every round, a few dozen steps each.
    work -= (n * n) / 2 + lines.length * (n + 40) + (lines.length * lines.length) / 2;
    dx.fill(0);
    dy.fill(0);
    let collisions = 0;
    // What collides with what this round: where pushing stalls, those parts grow.
    const colliding = partition(n);

    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const ex = xs[i] - xs[j];
        const ey = ys[i] - ys[j];
        if (Math.abs(ex) >= nodeRoom || Math.abs(ey) >= nodeRoom) continue;
        const d = len(ex, ey);
        if (d >= nodeRoom) continue;
        collisions++;
        colliding.join(i, j);
        const [ux, uy] = d > 1e-6 ? [ex / d, ey / d] : fallback(i, j);
        const half = (nodeRoom - d) / 2;
        shove([[i, ux * half, uy * half], [j, -ux * half, -uy * half]]);
      }
    }

    const labels = lines.map((line) => labelOf(line, xs, ys));
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      const count = pathOf(line, xs, ys, path);
      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      for (let p = 0; p < count; p++) {
        minX = Math.min(minX, path[2 * p]);
        maxX = Math.max(maxX, path[2 * p]);
        minY = Math.min(minY, path[2 * p + 1]);
        maxY = Math.max(maxY, path[2 * p + 1]);
      }
      for (let k = 0; k < n; k++) {
        if (k === line.a || k === line.b) continue;
        if (xs[k] < minX - edgeRoom || xs[k] > maxX + edgeRoom || ys[k] < minY - edgeRoom || ys[k] > maxY + edgeRoom) continue;
        const near = nearest(path, count, xs[k], ys[k]);
        if (near.d >= edgeRoom) continue;
        collisions++;
        colliding.join(k, line.a, line.b);
        // Away from the edge; for one of a pair of one-way edges between the same two nodes, away from
        // the straight line between them, on the side the node is on: between the pair's two curves,
        // away from either curve would only push it onto the other.
        const away = twoWay[li] ? nearest(Float64Array.of(xs[line.a], ys[line.a], xs[line.b], ys[line.b]), 2, xs[k], ys[k]) : near;
        const [ux, uy] = away.d > 1e-6 ? [(xs[k] - away.qx) / away.d, (ys[k] - away.qy) / away.d] : [away.nx, away.ny];
        const amount = edgeRoom - near.d;
        shove([
          [k, ux * amount * 0.5, uy * amount * 0.5],
          [line.a, -ux * amount * 0.5 * (1 - near.along), -uy * amount * 0.5 * (1 - near.along)],
          [line.b, -ux * amount * 0.5 * near.along, -uy * amount * 0.5 * near.along],
        ]);
      }

      const box = labels[li];
      if (!box) continue;
      for (let k = 0; k < n; k++) {
        if (Math.abs(xs[k] - box.cx) >= box.hw + labelRoom || Math.abs(ys[k] - box.cy) >= box.hh + labelRoom) continue;
        const d = boxDistance(box, xs[k], ys[k]);
        if (d >= labelRoom) continue;
        collisions++;
        colliding.join(k, line.a, line.b);
        const amount = labelRoom - d;
        if (k === line.a || k === line.b) {
          // On its own edge's node: the edge grows, carrying the label off the node.
          const ex = xs[line.b] - xs[line.a];
          const ey = ys[line.b] - ys[line.a];
          const span = len(ex, ey);
          const [ux, uy] = span > 1e-6 ? [ex / span, ey / span] : fallback(line.a, line.b);
          shove([[line.a, -ux * amount * 0.5, -uy * amount * 0.5], [line.b, ux * amount * 0.5, uy * amount * 0.5]]);
          continue;
        }
        const ex = xs[k] - box.cx;
        const ey = ys[k] - box.cy;
        const span = len(ex, ey);
        const [ux, uy] = span > 1e-6 ? [ex / span, ey / span] : fallback(k, li);
        shove([[k, ux * amount * 0.5, uy * amount * 0.5], [line.a, -ux * amount * 0.25, -uy * amount * 0.25], [line.b, -ux * amount * 0.25, -uy * amount * 0.25]]);
      }
      for (let lj = li + 1; lj < lines.length; lj++) {
        const other = labels[lj];
        if (!other) continue;
        const px = overlapX(box, other, labelGap);
        const py = overlapY(box, other, labelGap);
        if (px <= 0 || py <= 0) continue;
        const them = lines[lj];
        const shared = [line.a, line.b].filter((e) => e === them.a || e === them.b);
        // Two one-way edges between the same nodes keep their labels apart by themselves.
        if (shared.length === 2) continue;
        collisions++;
        colliding.join(line.a, line.b, them.a, them.b);
        // Apart along the axis they overlap least on.
        const alongX = px <= py;
        const sign = (alongX ? box.cx - other.cx : box.cy - other.cy) >= 0 ? 1 : -1;
        const amount = (alongX ? px : py) / 2;
        const moves: Array<[number, number, number]> = [];
        const move = (l: Line, s: number) => {
          const ends = [l.a, l.b].filter((e) => !shared.includes(e));
          for (const e of ends) moves.push([e, alongX ? (s * amount * 2) / ends.length : 0, alongX ? 0 : (s * amount * 2) / ends.length]);
        };
        move(line, sign);
        move(them, -sign);
        shove(moves);
      }
    }

    left = collisions;
    if (collisions === 0) return 0;
    if (collisions < fewest) {
      fewest = collisions;
      stalled = 0;
    } else if (++stalled >= STALL) {
      // Too crowded to push apart: each part where things collide grows a little about its own middle,
      // the way its pushes go (D100: across when they push mostly across, down when mostly down, both
      // when both), within its box, and pushing goes on. The rest of the graph stays where it is.
      stalled = 0;
      let grew = false;
      for (const whole of parts ? colliding.parts() : [Array.from(xs, (_, i) => i)]) {
        // Nodes that had room stay, unless the part is all such nodes; held ones (`Tether`) stay.
        const free = whole.filter((i) => !still?.[i] && !parts?.tether?.on[i]);
        const part = free.length > 0 ? free : whole;
        if (part.length < 2) continue;
        let pushX = 0;
        let pushY = 0;
        for (const i of part) {
          pushX += Math.abs(dx[i]);
          pushY += Math.abs(dy[i]);
        }
        if (grow(xs, ys, parts?.boxOf(part) ?? box, pushX >= pushY / 2 ? GROWTH : 1, pushY >= pushX / 2 ? GROWTH : 1, part)) grew = true;
      }
      if (grew) {
        fewest = Infinity;
        continue;
      }
    }
    const middle = sides && middleOf(xs, ys);
    for (let i = 0; i < n; i++) {
      const moved = len(dx[i], dy[i]);
      const scale = moved > STEP ? STEP / moved : 1;
      xs[i] += dx[i] * scale;
      ys[i] += dy[i] * scale;
      // The box holds the graph in: what has no room across finds it down, or the other way.
      xs[i] = Math.max(box.minX, Math.min(box.maxX, xs[i]));
      ys[i] = Math.max(box.minY, Math.min(box.maxY, ys[i]));
      const tether = parts?.tether;
      if (tether?.on[i]) {
        const away = len(xs[i] - tether.x[i], ys[i] - tether.y[i]);
        if (away > SHOVE) {
          xs[i] = tether.x[i] + ((xs[i] - tether.x[i]) * SHOVE) / away;
          ys[i] = tether.y[i] + ((ys[i] - tether.y[i]) * SHOVE) / away;
        }
      }
      if (!sides || !middle) continue;
      if ((xs[i] - middle.x) * sides[0][i] < 0) xs[i] = middle.x;
      if ((ys[i] - middle.y) * sides[1][i] < 0) ys[i] = middle.y;
    }
  }
  return left;
}

/**
 * Crossings a small move of one node removes: each node with a crossing edge tries places around it
 * (`NEAR`, `DIRECTIONS`, and towards the middle of its neighbours) and takes the one where its edges
 * cross fewest, if that is fewer than now, it collides with nothing it does not collide with already,
 * and it passes no node it had not passed in the drawing (`passed`). Passes repeat until none helps.
 */
function uncross(
  xs: Float64Array, ys: Float64Array, lines: Line[], drawn: readonly GraphNode[], careful: boolean, apart: number, box: Bounds, tether: Tether | null,
): boolean {
  const n = xs.length;
  const chords = chordsOf(lines);
  if (chords.length < 2) return false;
  let any = false;
  const touching = Array.from({ length: n }, () => [] as number[]);
  chords.forEach(([a, b], c) => {
    touching[a].push(c);
    touching[b].push(c);
  });
  const neighbours = Array.from({ length: n }, () => [] as number[]);
  for (const [a, b] of chords) {
    neighbours[a].push(b);
    neighbours[b].push(a);
  }
  const linesAt = Array.from({ length: n }, () => [] as number[]);
  lines.forEach(({ a, b }, l) => {
    linesAt[a].push(l);
    linesAt[b].push(l);
  });
  const home = { x: xs.slice(), y: ys.slice() };

  // Each line as drawn, kept up to date as nodes move: its path, the box round the path, its label.
  const paths = lines.map(() => new Float64Array(2 * (CURVE_STEPS + 1)));
  const counts = new Int32Array(lines.length);
  const bounds = new Float64Array(4 * lines.length);
  const labels: Array<Box | null> = lines.map(() => null);
  const redraw = (l: number) => {
    const count = (counts[l] = pathOf(lines[l], xs, ys, paths[l]));
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (let p = 0; p < count; p++) {
      minX = Math.min(minX, paths[l][2 * p]);
      maxX = Math.max(maxX, paths[l][2 * p]);
      minY = Math.min(minY, paths[l][2 * p + 1]);
      maxY = Math.max(maxY, paths[l][2 * p + 1]);
    }
    bounds.set([minX, minY, maxX, maxY], 4 * l);
    labels[l] = labelOf(lines[l], xs, ys);
  };
  lines.forEach((_, l) => redraw(l));

  // Edge pairs left to check: a dense graph stops looking for small moves once they run out.
  /** Crossings of the edges at node v. */
  const crossingsAt = (v: number) => {
    let count = 0;
    work -= touching[v].length * chords.length;
    for (const c of touching[v]) {
      const [a, b] = chords[c];
      for (let o = 0; o < chords.length; o++) {
        const [p, q] = chords[o];
        if (o === c || p === a || p === b || q === a || q === b) continue;
        if (crosses(xs[a], ys[a], xs[b], ys[b], xs[p], ys[p], xs[q], ys[q])) count++;
      }
    }
    return count;
  };

  /**
   * Nodes v has passed since the drawing, left to right or top to bottom. Two nodes that were within a
   * radius of each other across (or up and down) were level that way: neither was left of the other.
   */
  const passed = (v: number) => {
    let count = 0;
    for (let u = 0; u < n; u++) {
      if (u === v) continue;
      const wasX = drawn[v].x - drawn[u].x;
      const wasY = drawn[v].y - drawn[u].y;
      // Nodes on top of each other in the drawing (a clump or pile) had no order to keep.
      if (len(wasX, wasY) < 2 * R + TOUCH) continue;
      if (Math.abs(wasX) >= R && Math.sign(xs[v] - xs[u]) !== Math.sign(wasX)) count++;
      if (Math.abs(wasY) >= R && Math.sign(ys[v] - ys[u]) !== Math.sign(wasY)) count++;
    }
    return count;
  };

  // D98: no node goes more than a radius to the other side of the graph's middle from where it was drawn.
  const middle = (vs: ArrayLike<number>) => {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < vs.length; k++) {
      lo = Math.min(lo, vs[k]);
      hi = Math.max(hi, vs[k]);
    }
    return (lo + hi) / 2;
  };
  const drawnMiddle = { x: middle(drawn.map((p) => p.x)), y: middle(drawn.map((p) => p.y)) };
  const acrossMiddle = (v: number) => {
    for (const [vs, axis] of [[xs, "x"], [ys, "y"]] as const) {
      const side = drawn[v][axis] - drawnMiddle[axis];
      if (Math.abs(side) < R) continue;
      if ((vs[v] - middle(vs)) * Math.sign(side) < -R) return true;
    }
    return false;
  };

  // Collisions are judged with half the slack, so rounding cannot make one.
  const nodeRoom = apart + SLACK / 2;
  const edgeRoom = R + TIDY_ROOM.edge + SLACK / 2;
  const labelRoom = R + TIDY_ROOM.label + SLACK / 2;
  const labelGap = TIDY_ROOM.label + SLACK / 2;
  const onPath = (l: number, x: number, y: number) =>
    x > bounds[4 * l] - edgeRoom && x < bounds[4 * l + 2] + edgeRoom && y > bounds[4 * l + 1] - edgeRoom && y < bounds[4 * l + 3] + edgeRoom
    && nearest(paths[l], counts[l], x, y).d < edgeRoom;

  /** Collisions that involve node v or its edges (when not `careful`, only with other nodes). */
  const collisionsAt = (v: number) => {
    let count = 0;
    for (let u = 0; u < n; u++) if (u !== v && len(xs[u] - xs[v], ys[u] - ys[v]) < nodeRoom) count++;
    if (!careful) return count;
    const mine = linesAt[v];
    for (let l = 0; l < lines.length; l++) {
      const line = lines[l];
      const box = labels[l];
      if (!mine.includes(l)) {
        if (onPath(l, xs[v], ys[v])) count++;
        if (box && boxDistance(box, xs[v], ys[v]) < labelRoom) count++;
        continue;
      }
      for (let k = 0; k < n; k++) if (k !== line.a && k !== line.b && onPath(l, xs[k], ys[k])) count++;
      if (!box) continue;
      for (let k = 0; k < n; k++) if (boxDistance(box, xs[k], ys[k]) < labelRoom) count++;
      for (let o = 0; o < lines.length; o++) {
        const other = labels[o];
        if (o !== l && other && overlapX(box, other, labelGap) > 0 && overlapY(box, other, labelGap) > 0) count++;
      }
    }
    return count;
  };

  const moveTo = (v: number, x: number, y: number) => {
    xs[v] = x;
    ys[v] = y;
    for (const l of linesAt[v]) redraw(l);
  };
  const reach = NEAR[NEAR.length - 1];

  for (let pass = 0; pass < PASSES; pass++) {
    let moved = false;
    for (let v = 0; v < n && work > 0; v++) {
      const now = crossingsAt(v);
      if (now === 0) continue;
      const x0 = xs[v];
      const y0 = ys[v];
      const collisions = collisionsAt(v);
      const passes = passed(v);
      const places: Point[] = [];
      for (const radius of NEAR) {
        for (let k = 0; k < DIRECTIONS; k++) {
          const angle = (2 * Math.PI * k) / DIRECTIONS;
          places.push({ x: x0 + radius * Math.cos(angle), y: y0 + radius * Math.sin(angle) });
        }
      }
      if (neighbours[v].length > 0) {
        const mx = neighbours[v].reduce((sum, u) => sum + xs[u], 0) / neighbours[v].length;
        const my = neighbours[v].reduce((sum, u) => sum + ys[u], 0) / neighbours[v].length;
        for (const f of [0.25, 0.5, 0.75, 1]) places.push({ x: x0 + (mx - x0) * f, y: y0 + (my - y0) * f });
      }
      let best: { x: number; y: number; crossings: number } | null = null;
      for (const { x, y } of places) {
        if (len(x - home.x[v], y - home.y[v]) > reach) continue;
        if (tether?.on[v] && len(x - tether.x[v], y - tether.y[v]) > SHOVE) continue;
        if (x < box.minX || x > box.maxX || y < box.minY || y > box.maxY) continue;
        xs[v] = x;
        ys[v] = y;
        const crossings = crossingsAt(v);
        if (crossings >= (best?.crossings ?? now) || passed(v) > passes || acrossMiddle(v)) continue;
        moveTo(v, x, y);
        if (collisionsAt(v) <= collisions) best = { x, y, crossings };
      }
      moveTo(v, best?.x ?? x0, best?.y ?? y0);
      if (best) moved = any = true;
    }
    if (!moved) break;
  }
  return any;
}

/** How many pairs of edges cross. */
function crossingsOf(xs: Float64Array, ys: Float64Array, lines: Line[]) {
  const chords = chordsOf(lines);
  let count = 0;
  for (let i = 0; i < chords.length; i++) {
    const [a, b] = chords[i];
    for (let j = i + 1; j < chords.length; j++) {
      const [c, d] = chords[j];
      if (a === c || a === d || b === c || b === d) continue;
      if (crosses(xs[a], ys[a], xs[b], ys[b], xs[c], ys[c], xs[d], ys[d])) count++;
    }
  }
  return count;
}

/** The graph with its nodes at `at` (by id; nodes missing from it stay), its edges drawn between them. */
export function withPositions(
  nodes: readonly GraphNode[], edges: ReadonlyMap<number, readonly GraphEdge[]>, at: ReadonlyMap<number, Point>,
): { nodes: GraphNode[]; edges: Map<number, GraphEdge[]> } {
  const placed = nodes.map((node) => {
    const p = at.get(node.id);
    return p && (p.x !== node.x || p.y !== node.y) ? { ...node, x: p.x, y: p.y } : node;
  });
  const byId = new Map(placed.map((node) => [node.id, node]));
  const drawn = new Map<number, GraphEdge[]>();
  for (const [id, list] of edges) {
    drawn.set(id, list.map((edge) => {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      if (!from || !to || (edge.x1 === from.x && edge.y1 === from.y && edge.nodeX2 === to.x && edge.nodeY2 === to.y)) return edge;
      const { tempX, tempY } = calculateAccurateCoords(from.x, from.y, to.x, to.y);
      return { ...edge, x1: from.x, y1: from.y, x2: tempX, y2: tempY, nodeX2: to.x, nodeY2: to.y };
    }));
  }
  return { nodes: placed, edges: drawn };
}

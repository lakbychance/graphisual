/**
 * Frames: the state of a run after a number of its events.
 *
 * `applyEvent` is the one pure reducer. `frameAt` replays from cached checkpoints so
 * scrubbing anywhere in a long run stays cheap.
 */
import type { AlgorithmEvent, AnswerEvent, EdgeClass, WeightedEdge } from "./events";

/** A depth-first search's discovery time, and finish time once it is done with the node. */
export interface DepthFirstTimes {
  d: number;
  f?: number;
}

export interface QueueItem {
  id: number;
  value?: number;
}

export interface Frame {
  /** Pseudocode line of the last event applied (null before the first). */
  line: number | null;
  /** Iteration of the last event applied (null before the first). */
  group: number | null;
  /** The node being worked on: the one settled most recently, or the one a depth-first search returned to. */
  current: number | null;
  /** The edge the last event looked at, if it looked at one. */
  edge: { from: number; to: number } | null;
  /** Final nodes, in the order they became final. */
  settled: readonly number[];
  /** Nodes a depth-first search is done with, in the order it finished them. */
  finished: readonly number[];
  /** For each settled node, the node it was reached from. */
  via: ReadonlyMap<number, number>;
  /** Best value known so far per node (distance, key or depth; for topological sort, the edges still pointing in). Missing means ∞. */
  dist: ReadonlyMap<number, number>;
  /** For each node, the node its best value came through. */
  prev: ReadonlyMap<number, number>;
  /** The frontier, in insertion order. */
  queue: readonly QueueItem[];
  /** Classified edges, keyed `from-to`, from classify events. */
  edgeClass: ReadonlyMap<string, EdgeClass>;
  /** The edge a cycle search found closing a loop back to a node still in progress (`ClassifyEvent.loop`), once found. */
  loop: { from: number; to: number } | null;
  /** A depth-first search's discovery and finish times, per node it has visited. */
  times: ReadonlyMap<number, DepthFirstTimes>;
  /** A*'s guess of each node's remaining cost to the target (its h), from its `guess` event. */
  guesses: ReadonlyMap<number, number>;
  /** Kruskal's list of edges, cheapest first (see `EdgesEvent`); its other fields name edges by their place in it. */
  edgeList: readonly WeightedEdge[];
  /** Kruskal's: what became of each edge it has looked at, by its place in `edgeList`. */
  edgeState: ReadonlyMap<number, "added" | "skipped">;
  /** Kruskal's groups: each node's group, named by one of its nodes. Two nodes are in one group when they share it. */
  groups: ReadonlyMap<number, number>;
  answer: AnswerEvent | null;
}

export const emptyFrame: Frame = {
  line: null,
  group: null,
  current: null,
  edge: null,
  settled: [],
  finished: [],
  via: new Map(),
  dist: new Map(),
  prev: new Map(),
  queue: [],
  edgeClass: new Map(),
  loop: null,
  times: new Map(),
  guesses: new Map(),
  edgeList: [],
  edgeState: new Map(),
  groups: new Map(),
  answer: null,
};

const withEntry = <K, V>(map: ReadonlyMap<K, V>, key: K, value: V) => new Map(map).set(key, value);

/** The frame after `event`. Never mutates `frame`. */
export function applyEvent(frame: Frame, event: AlgorithmEvent): Frame {
  const next: Frame = { ...frame, line: event.line, group: event.group, edge: null };
  switch (event.type) {
    case "start":
      if (event.value !== undefined) next.dist = withEntry(frame.dist, event.node, event.value);
      break;
    case "count":
      next.dist = new Map([...frame.dist, ...event.counts.map(({ node, value }) => [node, value] as const)]);
      break;
    case "guess":
      next.guesses = new Map(event.guesses.map(({ node, value }) => [node, value]));
      break;
    case "edges":
      next.edgeList = event.edges;
      break;
    case "groups":
      next.groups = new Map(event.nodes.map((id) => [id, id]));
      break;
    case "union": {
      next.edge = { from: event.from, to: event.to };
      next.edgeState = withEntry(frame.edgeState, event.edge, "added");
      const [keep, join] = [frame.groups.get(event.from), frame.groups.get(event.to)];
      next.groups = new Map([...frame.groups].map(([id, group]) => [id, group === join ? keep! : group]));
      break;
    }
    case "closes":
      next.edge = { from: event.from, to: event.to };
      next.edgeState = withEntry(frame.edgeState, event.edge, "skipped");
      break;
    case "enqueue":
      next.queue = [...frame.queue.filter((item) => item.id !== event.node), { id: event.node, value: event.value }];
      if (event.value !== undefined) next.dist = withEntry(frame.dist, event.node, event.value);
      if (event.from !== undefined) {
        next.prev = withEntry(frame.prev, event.node, event.from);
        next.edge = { from: event.from, to: event.node };
      }
      break;
    case "relax": {
      next.edge = { from: event.from, to: event.to };
      next.dist = withEntry(frame.dist, event.to, event.next);
      next.prev = withEntry(frame.prev, event.to, event.from);
      const queued = frame.queue.some((item) => item.id === event.to);
      if (queued) {
        next.queue = frame.queue.map((item) => (item.id === event.to ? { id: item.id, value: event.next } : item));
      } else if (event.queue) {
        next.queue = [...frame.queue, { id: event.to, value: event.next }];
      }
      break;
    }
    case "skip":
      next.edge = { from: event.from, to: event.to };
      break;
    case "settle":
      next.current = event.node;
      next.settled = [...frame.settled, event.node];
      next.queue = frame.queue.filter((item) => item.id !== event.node);
      if (event.via !== undefined) {
        next.via = withEntry(frame.via, event.node, event.via);
        next.edge = { from: event.via, to: event.node };
      }
      if (event.value !== undefined) next.dist = withEntry(frame.dist, event.node, event.value);
      if (event.time !== undefined) next.times = withEntry(frame.times, event.node, { d: event.time });
      break;
    case "classify":
      next.edge = { from: event.from, to: event.to };
      next.edgeClass = withEntry(frame.edgeClass, `${event.from}-${event.to}`, event.kind);
      if (event.loop) next.loop = { from: event.from, to: event.to };
      break;
    case "finish": {
      next.current = event.parent ?? null;
      next.finished = [...frame.finished, event.node];
      const found = frame.times.get(event.node);
      if (found) next.times = withEntry(frame.times, event.node, { d: found.d, f: event.time });
      break;
    }
    case "answer":
      next.current = null;
      next.answer = event;
      break;
  }
  return next;
}

/** A checkpoint is kept every this many events. */
const CHECKPOINT_EVERY = 32;

/** checkpoints[k] is the frame after the first k * CHECKPOINT_EVERY events. */
const checkpointCache = new WeakMap<readonly AlgorithmEvent[], Frame[]>();

/**
 * The frame after the first `i` events (0 is the frame before anything happened).
 * `i` is clamped to 0..events.length. Treat `events` as immutable once passed in:
 * checkpoints are cached per array.
 */
export function frameAt(events: readonly AlgorithmEvent[], i: number): Frame {
  const target = Math.max(0, Math.min(Math.floor(i), events.length));
  let checkpoints = checkpointCache.get(events);
  if (!checkpoints) {
    checkpoints = [emptyFrame];
    checkpointCache.set(events, checkpoints);
  }
  const wanted = Math.floor(target / CHECKPOINT_EVERY);
  // Extend the checkpoints up to the one at or before `target`.
  while (checkpoints.length <= wanted) {
    const k = checkpoints.length;
    let frame = checkpoints[k - 1];
    for (let e = (k - 1) * CHECKPOINT_EVERY; e < k * CHECKPOINT_EVERY; e++) frame = applyEvent(frame, events[e]);
    checkpoints.push(frame);
  }
  let frame = checkpoints[wanted];
  for (let e = wanted * CHECKPOINT_EVERY; e < target; e++) frame = applyEvent(frame, events[e]);
  return frame;
}

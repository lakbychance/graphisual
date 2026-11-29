/**
 * A* Search Adapter
 *
 * Finds the shortest path between two nodes like Dijkstra's, with a sense of direction: it takes
 * the waiting node with the least f = g + h, where g is the node's distance from the start so far
 * and h a guess of what is left to the target.
 *
 * The guess is the node's straight-line distance to the target on the canvas, scaled down so it never
 * overshoots: with k the least weight-per-length of any edge (an edge's weight over the distance
 * between its ends), h(n) = k · |n − target|. Along any edge u → v, h(u) − h(v) ≤ k · |u − v| ≤ w,
 * so the guess is consistent (and never overshoots): A* finds a shortest route, and like Dijkstra's
 * settles each node once, its g then final. A guess is rounded down to a whole number, which keeps
 * it consistent as weights are whole numbers, and keeps the sums plain. An edge that weighs 0 makes
 * k 0: every guess is 0 and A* runs just like Dijkstra's.
 *
 * Positions are read as a link carries the graph (see `buildRun`), so a step link opens the very
 * same guesses. The app runs it only with no negative edge (`needs`).
 */

import { AStarIcon } from "../icons";
import { decide, firstOption, type AlgorithmEvent, type ChoicePolicy, type GuessEvent } from "../engine";
import { AlgorithmAdapter, AlgorithmInput, AlgorithmType } from "../types";
import { nameOrder } from "./nameOrder";
import { noRoute } from "./refusals";

const PSEUDOCODE = [
  "h[·] ← straight-line distance to target, scaled down",
  "g[·] ← ∞, g[source] ← 0",
  "queue ← { source }",
  "while queue is not empty:",
  "    u ← queue.extractMin(f = g + h)",
  "    if u = target: stop",
  "    for each edge (u, v, w):",
  "        if g[u] + w < g[v]:",
  "            g[v] ← g[u] + w",
  "            prev[v] ← u",
  "            v joins or moves up the queue",
  "walk prev[] back from target",
];

/**
 * Pseudocode line of each kind of event. A relaxation is one event, so it points at the g it
 * changes; the lines under it run in the same step.
 */
const LINE = { guess: 0, start: 1, loop: 3, extract: 4, stop: 5, check: 7, relax: 8, walk: 11 } as const;

/**
 * Guesses at or under k · distance, shaved by this share so a guess that sits exactly on a whole
 * number never rounds up through floating-point error (the slack is far below any weight of 1).
 */
const SHAVE = 1e-9;

/**
 * Each node's guess of its remaining cost to `target`, and an edge that weighs 0 when one makes every
 * guess 0. Every guess is 0 when a node has no position, or no edge joins two nodes apart.
 */
export function guesses({ adjacencyList, nodes }: AlgorithmInput, target: number): Pick<GuessEvent, "guesses" | "zero"> {
  const at = new Map(nodes.map((n) => [n.id, n]));
  const ids = nameOrder({ nodes });
  const placed = nodes.every((n) => n.x !== undefined && n.y !== undefined) && at.has(target);
  const apart = (a: number, b: number) => {
    const p = at.get(a);
    const q = at.get(b);
    return p && q ? Math.hypot(p.x! - q.x!, p.y! - q.y!) : 0;
  };
  let k = Infinity;
  let zero: GuessEvent["zero"];
  for (const edges of adjacencyList.values()) {
    for (const { from, to, weight, type } of edges) {
      if (weight === 0 && from !== to && zero === undefined) zero = { from, to, directed: type === "directed" };
      const length = placed ? apart(from, to) : 0;
      if (length > 0) k = Math.min(k, weight / length);
    }
  }
  const scale = !placed || zero || k === Infinity ? 0 : k * (1 - SHAVE);
  const guess = (id: number) => (scale === 0 ? 0 : Math.max(0, Math.floor(scale * apart(id, target))));
  return { guesses: ids.map((node) => ({ node, value: guess(node) })), ...(zero && { zero }) };
}

/**
 * How many nodes Dijkstra's settles on this input before it takes `target` at `cost` (and the target
 * itself), and whether its ties could make it settle more: every node closer to the start than the
 * target, and maybe some exactly as far. Found by plain relaxation, independent of the run.
 */
function dijkstraSettles({ adjacencyList, startNodeId }: AlgorithmInput, target: number, cost: number) {
  const dist = new Map([[startNodeId, 0]]);
  for (let changed = true; changed;) {
    changed = false;
    for (const edges of adjacencyList.values()) {
      for (const { from, to, weight } of edges) {
        const via = dist.get(from);
        if (via !== undefined && via + weight < (dist.get(to) ?? Infinity)) {
          dist.set(to, via + weight);
          changed = true;
        }
      }
    }
  }
  const values = [...dist].filter(([id]) => id !== target).map(([, d]) => d);
  return { least: values.filter((d) => d < cost).length + 1, tied: values.some((d) => d === cost) };
}

/**
 * Everything A* does on this input, as events. Empty when there is no destination. Which node to
 * take next is a decision: every waiting node at the least f is valid, in name order, and `choose`
 * picks one (by default the first).
 */
function aStarEvents(input: AlgorithmInput, choose: ChoicePolicy = firstOption): AlgorithmEvent[] {
  const { adjacencyList, startNodeId: start, endNodeId: end } = input;
  if (end === undefined) return [];

  const order = nameOrder(input);
  for (const id of [...adjacencyList.keys(), start, end]) if (!order.includes(id)) order.push(id);
  const guessed = guesses(input, end);
  const h = new Map(guessed.guesses.map(({ node, value }) => [node, value]));
  const g = new Map<number, number>([[start, 0]]);
  const f = (id: number) => (g.get(id) ?? Infinity) + (h.get(id) ?? 0);
  const prev = new Map<number, number>();
  const waiting = new Set([start]);
  const settled = new Set<number>();
  let group = 0;
  const events: AlgorithmEvent[] = [
    { type: "guess", target: end, ...guessed, line: LINE.guess, group },
    { type: "enqueue", node: start, value: 0, line: LINE.start, group },
  ];

  for (;;) {
    group += 1;
    if (waiting.size === 0) {
      events.push({ type: "answer", kind: "route", start, target: end, path: null, line: LINE.loop, group });
      return events;
    }
    // The waiting nodes at the least f, in name order.
    const least = Math.min(...[...waiting].map(f));
    const lowest = order.filter((id) => waiting.has(id) && f(id) === least);
    const current = decide(events, choose, "next", lowest, { line: LINE.extract, group });
    waiting.delete(current);
    settled.add(current);
    const value = g.get(current)!;
    events.push({
      type: "settle", node: current, value, via: prev.get(current), line: current === end ? LINE.stop : LINE.extract, group,
      ...(lowest.length > 1 && { ties: lowest }),
      ...(current === end && { target: true }),
    });

    if (current === end) {
      const path = [end];
      for (let at = prev.get(end); at !== undefined; at = prev.get(at)) path.unshift(at);
      const { least: dijkstra, tied } = dijkstraSettles(input, end, value);
      const fewer = settled.size < dijkstra ? { settled: settled.size, dijkstra, ...(tied && { atLeast: true as const }) } : undefined;
      events.push({ type: "answer", kind: "route", start, target: end, path, cost: value, line: LINE.walk, group: group + 1, ...(fewer && { fewer }) });
      return events;
    }

    for (const edge of adjacencyList.get(current) ?? []) {
      if (!order.includes(edge.to)) continue; // an edge to a node outside the graph
      const base = { from: current, to: edge.to, weight: edge.weight, group };
      if (settled.has(edge.to)) {
        events.push({ type: "skip", ...base, reason: "settled", line: LINE.check });
        continue;
      }
      const old = g.get(edge.to) ?? Infinity;
      const next = value + edge.weight;
      if (next < old) {
        g.set(edge.to, next);
        prev.set(edge.to, current);
        waiting.add(edge.to);
        events.push({ type: "relax", ...base, old, next, queue: true, line: LINE.relax });
      } else {
        events.push({ type: "skip", ...base, reason: "not-shorter", value: next, current: old, line: LINE.check });
      }
    }
  }
}

const aStarAdapter: AlgorithmAdapter = {
  metadata: {
    id: "astar",
    name: "A* search",
    type: AlgorithmType.PATHFINDING,
    tagline: "Dijkstra's with a sense of direction",
    icon: AStarIcon,
    inputStepHints: ["Select the source node", "Now select the destination node"],
    landing: false,
  },

  pseudocode: PSEUDOCODE,
  events: aStarEvents,

  needs: ["no-negative-edges"],
  refusal: noRoute("Path is not possible for the given vertices."),
};

export default aStarAdapter;

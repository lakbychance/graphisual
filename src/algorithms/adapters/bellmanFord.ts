/**
 * Bellman-Ford Algorithm Adapter
 *
 * Finds the shortest path from a source to all vertices.
 * Unlike Dijkstra, it can handle negative edge weights.
 * Also detects negative weight cycles.
 */

import { BellmanFordIcon } from "../icons";
import { nid } from "../traceHelpers";
import { negativeLoop, untrusted, type AlgorithmEvent, type RouteAnswer, type WeightedEdge } from "../engine";
import { AlgorithmAdapter, AlgorithmInput, AlgorithmType } from "../types";
import { EDGE_TYPE } from "../../constants/graph";
import { nameOrder } from "./nameOrder";
import { noRoute } from "./refusals";

const PSEUDOCODE = [
  "dist[·] ← ∞, dist[source] ← 0",
  "repeat V − 1 times or until no change:",
  "    for each edge (u, v, w):",
  "        if dist[u] + w < dist[v]:",
  "            dist[v] ← dist[u] + w",
  "            prev[v] ← u",
  "if the last round changed, check again:",
  "    if an edge improves: negative cycle",
  "walk prev[] back from target",
];

/**
 * Pseudocode line of each kind of event. A relaxation is one event, so it points at the
 * distance it changes; the line under it runs in the same step.
 */
const LINE = { start: 0, rounds: 1, check: 3, relax: 4, cycleCheck: 6, cycle: 7, walk: 8 } as const;

/**
 * The negative loop behind an edge that still improves after every round (`from` → `to`): the loop
 * the parent links close once `to`'s parent is `from`, walked back from `to`. After V − 1 rounds a
 * walk back from a node the extra pass can still lower always meets a loop, and a loop of parent
 * links always weighs less than 0 (each link is the edge that last lowered its end). `parents` maps
 * each node to the edge that last lowered it. Read from the node first by name.
 */
function loopBehind(input: AlgorithmInput, parents: Map<number, WeightedEdge>, edge: WeightedEdge): { loop: WeightedEdge[]; twoWay?: true } {
  const back = new Map(parents).set(edge.to, edge);
  const seen = new Set<number>();
  let at = edge.to;
  while (!seen.has(at)) {
    seen.add(at);
    at = back.get(at)!.from;
  }
  const loop: WeightedEdge[] = [];
  let node = at;
  do {
    const link = back.get(node)!;
    loop.unshift(link);
    node = link.from;
  } while (node !== at);
  const order = nameOrder({ nodes: loop.map((e) => input.nodes.find((n) => n.id === e.from) ?? { id: e.from }) });
  const first = loop.findIndex((e) => e.from === order[0]);
  const read = [...loop.slice(first), ...loop.slice(0, first)];
  // One two-way edge walked there and back: both ways weigh the same, and a two-way edge of that weight joins the two.
  const [a, b] = read;
  const twoWay = read.length === 2 && a.weight === b.weight
    && (input.adjacencyList.get(a.from) ?? []).some((e) => e.to === a.to && e.weight === a.weight && e.type === EDGE_TYPE.UNDIRECTED);
  return { loop: read, ...(twoWay && { twoWay: true as const }) };
}

/**
 * Everything Bellman-Ford does on this input, as events. Empty when there is no destination.
 * Group 0 is the start and group k is round k. A round that changes nothing ends the rounds early;
 * if every round changed something, one more pass looks for a negative cycle. A start that is also
 * the destination runs the rounds too: a negative cycle through it makes even its distance 0 untrue.
 */
function bellmanFordEvents(input: AlgorithmInput): AlgorithmEvent[] {
  const { adjacencyList, nodes, startNodeId: start, endNodeId: end } = input;
  if (end === undefined) return [];
  const events: AlgorithmEvent[] = [{ type: "start", node: start, value: 0, line: LINE.start, group: 0 }];

  const edges = [...adjacencyList.values()].flat();
  const dist = new Map<number, number>();
  for (const node of nodes) dist.set(node.id, node.id === start ? 0 : Infinity);
  for (const id of adjacencyList.keys()) if (!dist.has(id)) dist.set(id, id === start ? 0 : Infinity);
  const prev = new Map<number, number>();
  /** The edge that last lowered each node. */
  const parents = new Map<number, WeightedEdge>();
  const rounds = Math.max(nodes.length, dist.size) - 1;

  let group = 0;
  let changed = true;
  for (let round = 1; round <= rounds && changed; round++) {
    group = round;
    changed = false;
    for (const { from, to, weight } of edges) {
      const base = dist.get(from) ?? Infinity;
      const old = dist.get(to) ?? Infinity;
      const edge = { from, to, weight, group };
      if (base === Infinity) {
        events.push({ type: "skip", ...edge, reason: "unreached", line: LINE.check });
      } else if (base + weight < old) {
        dist.set(to, base + weight);
        prev.set(to, from);
        parents.set(to, { from, to, weight });
        changed = true;
        events.push({ type: "relax", ...edge, old, next: base + weight, line: LINE.relax });
      } else {
        events.push({ type: "skip", ...edge, reason: "not-shorter", value: base + weight, current: old, line: LINE.check });
      }
    }
    // A round that changed nothing ends the rounds: its last check is where the loop's "until no change" is decided.
    const last = events[events.length - 1];
    if (!changed && last.group === group) last.line = LINE.rounds;
  }

  group += 1;
  if (changed) {
    // Every round changed something, so check once more: an edge that still improves means a negative cycle.
    for (const { from, to, weight } of edges) {
      const base = dist.get(from) ?? Infinity;
      const current = dist.get(to) ?? Infinity;
      const edge = { from, to, weight, group };
      if (base === Infinity) {
        events.push({ type: "skip", ...edge, reason: "unreached", check: true, line: LINE.cycleCheck });
      } else if (base + weight < current) {
        events.push({
          type: "answer", kind: "route", start, target: end, path: null,
          negativeCycle: { from, to, weight, value: base + weight, current, ...loopBehind(input, parents, { from, to, weight }) },
          line: LINE.cycle, group,
        });
        return events;
      } else {
        events.push({ type: "skip", ...edge, reason: "not-shorter", value: base + weight, current, check: true, line: LINE.cycleCheck });
      }
    }
    group += 1;
  }

  const cost = dist.get(end) ?? Infinity;
  const path = [end];
  if (cost !== Infinity) for (let at = prev.get(end); at !== undefined; at = prev.get(at)) path.unshift(at);
  const reached = cost !== Infinity && path[0] === start;
  events.push({
    type: "answer", kind: "route", start, target: end, path: reached ? path : null,
    ...(reached && { cost }), line: reached ? LINE.walk : LINE.rounds, group,
  });
  return events;
}

const bellmanFordAdapter: AlgorithmAdapter = {
  metadata: {
    id: "bellman-ford",
    name: "Bellman-Ford",
    type: AlgorithmType.PATHFINDING,
    tagline: "Handle negative weights",
    icon: BellmanFordIcon,
    inputStepHints: ["Select the source node", "Now select the destination node"],
  },

  pseudocode: PSEUDOCODE,
  events: bellmanFordEvents,

  refusal: noRoute((answer) => answer.negativeCycle
    ? `${negativeLoop(answer.negativeCycle)}; ${untrusted}`
    : `No route from ${nid(answer.start)} to ${nid(answer.target)}`),

  // The negative loop the refusal names: its edges and nodes, in the cycle colour.
  refusalEvidence: (events) => {
    const loop = events.find((e): e is RouteAnswer => e.type === "answer" && e.kind === "route")?.negativeCycle?.loop;
    return loop && { nodes: loop.map((e) => e.from), edges: loop.map(({ from, to }) => ({ from, to })) };
  },
};

export default bellmanFordAdapter;

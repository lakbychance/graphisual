/**
 * The rule library: what every event stream must obey, checked on the random suite.
 * Each rule returns a description of the first violation, or null.
 * Rules are shared: an algorithm lists the ones that apply to it.
 */
import type { AlgorithmInput } from "../../types";
import type { AlgorithmEvent, DecideEvent } from "../events";
import { applyEvent, emptyFrame, type Frame } from "../frame";
import { narrate, narrateParts } from "../narration";
import { changes, stepEnds } from "../steps";
import { createRun, keyMoments, runMarksAt, storageAt, type MomentKind } from "@/utils/visualization/runView";

export interface RuleContext {
  /** The algorithm that made the run. */
  algorithmId: string;
  pseudocode: string[];
  /** The graph the run was on. */
  input: AlgorithmInput;
}

export type Rule = (events: readonly AlgorithmEvent[], context: RuleContext) => string | null;

/** Every event points at a real, non-blank pseudocode line. */
export const pointsAtPseudocode: Rule = (events, { pseudocode }) => {
  const bad = events.find((e) => !Number.isInteger(e.line) || !pseudocode[e.line]?.trim());
  return bad ? `${bad.type} event points at line ${bad.line}, which does not exist` : null;
};

/** The distinct nodes `node` has an edge to, as the textbook's "for each neighbor v of u". */
const neighbours = ({ adjacencyList }: AlgorithmInput, node: number) => [...new Set((adjacencyList.get(node) ?? []).map((e) => e.to))];

/** Every order of `items`. */
function orderings<T>(items: readonly T[]): T[][] {
  if (items.length <= 1) return [[...items]];
  return items.flatMap((item, i) => orderings([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

/**
 * For each visit order so far, the nodes that can be visited next, over every order a textbook search
 * from the start can visit the graph's nodes in, whatever order each node lists its neighbours in:
 * - breadth first: take the front of the queue; put each neighbour not yet seen at the back, in any order;
 * - depth first, as recursion: visit a node, then each neighbour not yet visited, in any order,
 *   going back up once a node has none left.
 * Written from those definitions alone, sharing nothing with the adapters. Kept per graph and start.
 */
const searchCache = new WeakMap<AlgorithmInput["adjacencyList"], Map<string, Map<string, Set<number>>>>();
function nextInSomeSearch(input: AlgorithmInput, breadth: boolean): Map<string, Set<number>> {
  const byStart = searchCache.get(input.adjacencyList) ?? new Map<string, Map<string, Set<number>>>();
  searchCache.set(input.adjacencyList, byStart);
  const key = `${breadth ? "bfs" : "dfs"} ${input.startNodeId}`;
  const known = byStart.get(key);
  if (known) return known;
  const next = new Map<string, Set<number>>();
  const record = (order: readonly number[], node: number) => {
    const prefix = order.join(",");
    next.set(prefix, (next.get(prefix) ?? new Set()).add(node));
  };
  const breadthFirst = (queue: number[], seen: Set<number>, order: number[]) => {
    if (queue.length === 0) return;
    const [node, ...rest] = queue;
    record(order, node);
    const fresh = neighbours(input, node).filter((v) => !seen.has(v));
    const now = new Set([...seen, ...fresh]);
    for (const ordered of orderings(fresh)) breadthFirst([...rest, ...ordered], now, [...order, node]);
  };
  const depthFirst = (branch: number[], order: number[]) => {
    const visited = new Set(order);
    const path = [...branch];
    while (path.length > 0 && neighbours(input, path[path.length - 1]).every((v) => visited.has(v))) path.pop();
    if (path.length === 0) return;
    for (const v of neighbours(input, path[path.length - 1]).filter((n) => !visited.has(n))) {
      record(order, v);
      depthFirst([...path, v], [...order, v]);
    }
  };
  const start = input.startNodeId;
  if (breadth) breadthFirst([start], new Set([start]), []);
  else {
    record([], start);
    depthFirst([start], [start]);
  }
  byStart.set(key, next);
  return next;
}

/**
 * Cycle detection: whether picking `to`, already seen, from the node being worked on closes a cycle
 * with the search's tree. Written from the definition of a cycle (see `hasCycle`) and the tree the
 * learner sees, not from the adapter's climb: some edge from the node to `to`, then a walk in the
 * tree from `to` back to the node, makes a closed walk that uses no edge twice. A tree link is the
 * edge the search went in along (one-way when one leads from the parent, as the decision's words
 * say); it can be walked down always, and back up only when it is two-way. Two-way edges between the
 * same two nodes count as one, so a two-way edge can't close a loop with a two-way link between the same nodes.
 */
function closesWithTree(input: AlgorithmInput, frame: Frame, to: number): boolean {
  const node = frame.current!;
  const twoWayLink = (child: number) => {
    const parent = frame.via.get(child);
    return parent !== undefined && !(input.adjacencyList.get(parent) ?? []).some((e) => e.to === child && e.type === "directed");
  };
  // Walk the tree from `to`: down any link, up a two-way one. `came` holds the step before each node reached.
  const came = new Map<number, number>([[to, to]]);
  const queue = [to];
  while (queue.length > 0) {
    const at = queue.shift()!;
    const ways = [...frame.via].filter(([, parent]) => parent === at).map(([child]) => child);
    if (twoWayLink(at)) ways.push(frame.via.get(at)!);
    for (const way of ways) {
      if (came.has(way)) continue;
      came.set(way, at);
      queue.push(way);
    }
  }
  if (!came.has(node)) return false;
  // A walk of one link between the two: the edge back must not be that same two-way connection.
  const child = node !== to && came.get(node) === to ? (frame.via.get(node) === to ? node : to) : null;
  return (input.adjacencyList.get(node) ?? []).some((e) => e.to === to && !(child !== null && e.type === "undirected" && twoWayLink(child)));
}

/**
 * The valid choices at a decision, read from what the learner sees just before it (see the adapters):
 * - Dijkstra's and Prim's: every waiting node at the least value;
 * - A*: every waiting node at the least f, its value (g) plus its guess (h);
 * - BFS and DFS: only the front of the queue or the top of the stack, as the learner sees it (BFS and
 *   DFS are strict), and only when some textbook search from the start visits it next, after the
 *   nodes visited so far in this order (`nextInSomeSearch`: any order of each node's neighbours is a
 *   valid search), so the order shown is itself a textbook one;
 * - cycle detection: every neighbour of the node being worked on that is unvisited, and every one
 *   already seen that closes a cycle with the search's tree (`closesWithTree`). Each such edge is
 *   still to check: checking it would have gone into the node or ended the run. To start again:
 *   every unvisited node.
 * - topological sort: every node on the ready list (any of them can go next).
 * - Kruskal's: every edge not yet looked at, at the least weight of those, whose ends are in two
 *   different groups (by its place in the run's list of edges).
 */
function validChoices(algorithmId: string, { kind }: DecideEvent, frame: Frame, input: AlgorithmInput): number[] {
  const { adjacencyList } = input;
  switch (algorithmId) {
    case "dijkstra":
    case "prims": {
      const least = Math.min(...frame.queue.map((item) => item.value ?? Infinity));
      return frame.queue.filter((item) => item.value === least).map((item) => item.id);
    }
    case "astar": {
      const f = (item: { id: number; value?: number }) => (item.value ?? Infinity) + (frame.guesses.get(item.id) ?? 0);
      const least = Math.min(...frame.queue.map(f));
      return frame.queue.filter((item) => f(item) === least).map((item) => item.id);
    }
    case "topological-sort":
      return frame.queue.map((item) => item.id);
    case "kruskal": {
      const left = frame.edgeList.flatMap((e, i) => (frame.edgeState.has(i) ? [] : [{ ...e, i }]));
      const least = Math.min(...left.map((e) => e.weight));
      return left.filter((e) => e.weight === least && frame.groups.get(e.from) !== frame.groups.get(e.to)).map((e) => e.i);
    }
    case "bfs":
    case "bfs-pathfinding":
    case "dfs":
    case "dfs-pathfinding": {
      const breadth = algorithmId.startsWith("bfs");
      const shown = frame.queue[breadth ? 0 : frame.queue.length - 1]?.id;
      const textbook = nextInSomeSearch(input, breadth).get(frame.settled.join(",")) ?? new Set<number>();
      return shown !== undefined && textbook.has(shown) ? [shown] : [];
    }
    case "cycle-detection": {
      const unvisited = (adjacencyList.size > 0 ? [...adjacencyList.keys()] : []).filter((id) => !frame.settled.includes(id));
      if (kind === "restart") return unvisited;
      // Any neighbour not yet visited (a textbook depth-first search takes them in any order), or one already seen that closes a cycle.
      return neighbours(input, frame.current ?? NaN).filter((to) => !frame.settled.includes(to) || closesWithTree(input, frame, to));
    }
    default:
      return [];
  }
}

/**
 * Each decision offers exactly the valid choices (see `validChoices`), each once, and the change
 * right after it takes the node it chose (or, in cycle detection, finds the loop on the edge to it; in
 * Kruskal's, adds the edge it chose). So a learner's pick is accepted exactly when it is valid.
 */
export const decisionsAreHonest: Rule = (events, { algorithmId, input }) => {
  let frame = emptyFrame;
  for (let i = 0; i < events.length; frame = applyEvent(frame, events[i]), i++) {
    const e = events[i];
    if (e.type !== "decide") continue;
    const next = events.slice(i + 1).find(changes);
    const takes = next?.type === "settle" || next?.type === "start" ? next.node
      : next?.type === "classify" ? next.to : next?.type === "union" ? next.edge : undefined;
    if (takes !== e.node) {
      return `decision ${i} picks ${e.node}, but the change after it does not take ${e.node}`;
    }
    const valid = validChoices(algorithmId, e, frame, input);
    const offered = new Set(e.options);
    if (!offered.has(e.node) || offered.size !== e.options.length || offered.size !== valid.length || valid.some((id) => !offered.has(id))) {
      return `decision ${i} offers ${e.options.join(", ")}, but the valid choices are ${valid.join(", ")}`;
    }
  }
  return null;
};

/** Iteration groups never go backwards, so steps can be cut by group. */
export const groupsOnlyIncrease: Rule = (events) => {
  const i = events.findIndex((e, k) => k > 0 && e.group < events[k - 1].group);
  return i >= 0 ? `event ${i} is in group ${events[i].group} after group ${events[i - 1].group}` : null;
};

/** A relaxation starts from the node's current value and only ever lowers it. */
export const relaxOnlyLowers: Rule = (events) => {
  const value = new Map<number, number>();
  for (const e of events) {
    if ((e.type === "enqueue" || e.type === "start") && e.value !== undefined) value.set(e.node, e.value);
    if (e.type === "count") for (const { node, value: v } of e.counts) value.set(node, v);
    if (e.type !== "relax") continue;
    const current = value.get(e.to) ?? Infinity;
    if (e.old !== current) return `relax of ${e.to} claims it had ${e.old}, but it had ${current}`;
    if (!(e.next < e.old)) return `relax of ${e.to} goes from ${e.old} to ${e.next}, which is not lower`;
    value.set(e.to, e.next);
  }
  return null;
};

/** Each node settles at most once, and settled values never decrease. */
export const settlesOnceInOrder: Rule = (events) => {
  const seen = new Set<number>();
  let last = -Infinity;
  for (const e of events) {
    if (e.type !== "settle") continue;
    if (seen.has(e.node)) return `node ${e.node} settles twice`;
    seen.add(e.node);
    const v = e.value ?? -Infinity;
    if (v < last) return `node ${e.node} settles at ${v} after a node settled at ${last}`;
    last = v;
  }
  return null;
};

/** BFS visits each node once, in non-decreasing depth (edges from the start along the tree it builds). */
export const bfsDepthNeverDecreases: Rule = (events) => {
  const depth = new Map<number, number>();
  let last = 0;
  for (const e of events) {
    if (e.type !== "settle") continue;
    if (depth.has(e.node)) return `node ${e.node} is visited twice`;
    const parent = e.via === undefined ? -1 : depth.get(e.via);
    if (parent === undefined) return `node ${e.node} is reached from ${e.via}, which was never visited`;
    const d = parent + 1;
    if (d < last) return `node ${e.node} is visited at depth ${d} after a node at depth ${last}`;
    depth.set(e.node, d);
    last = d;
  }
  return null;
};

/**
 * DFS discovery and finish times nest (the parenthesis theorem), on the times the search reports:
 * its clock ticks once per visit and once per finish, from 1. A node is discovered from the node
 * discovered most recently among those not yet finished, and finishes (returning to the node it was
 * discovered from) only after everything discovered below it has finished, so every node discovered
 * inside its interval [d, f] finished inside it too. Unless the search stops early, at its target or
 * at a cycle, every node it discovers finishes.
 */
export const dfsTimesNest: Rule = (events) => {
  const branch: number[] = [];
  const d = new Map<number, number>();
  const f = new Map<number, number>();
  let clock = 0;
  for (const e of events) {
    const top = branch[branch.length - 1];
    if (e.type === "settle") {
      if (d.has(e.node)) return `node ${e.node} is discovered twice`;
      if (e.time !== ++clock) return `node ${e.node} is discovered at time ${e.time}, but the clock reads ${clock}`;
      d.set(e.node, e.time);
      if (e.via === undefined && top !== undefined) return `node ${e.node} starts a new search while ${top} is unfinished`;
      if (e.via !== undefined && e.via !== top) return `node ${e.node} is discovered from ${e.via}, but the deepest unfinished node is ${top}`;
      branch.push(e.node);
    } else if (e.type === "finish") {
      if (e.time !== ++clock) return `node ${e.node} finishes at time ${e.time}, but the clock reads ${clock}`;
      if (top !== e.node) return `node ${e.node} finishes while ${top}, discovered after it, is unfinished`;
      const start = d.get(e.node)!;
      for (const [inside, time] of d) {
        if (time > start && !((f.get(inside) ?? Infinity) < e.time)) return `node ${inside}, discovered inside ${e.node}'s interval ${start}/${e.time}, finishes outside it`;
      }
      f.set(e.node, e.time);
      branch.pop();
      if (e.parent !== branch[branch.length - 1]) return `node ${e.node} returns to ${e.parent}, not to ${branch[branch.length - 1]}`;
    } else if (e.type === "answer") {
      const early = (e.kind === "route" && e.path !== null) || (e.kind === "cycle" && e.cycle !== null);
      if (!early && top !== undefined) return `the search ends with ${top} unfinished`;
    }
  }
  return null;
};

/**
 * A depth-first search's edge classes agree with its reported times (read from the run's last
 * frame, as the canvas reads them). With d/f each node's discovery and finish times:
 * - tree u → v (v reached from u) and forward: d[u] < d[v] < f[v] < f[u]
 * - back: d[v] ≤ d[u] < f[u] ≤ f[v]
 * - cross: f[v] < d[u]
 * Every classified edge is a real edge between visited nodes. Nodes a search that stopped early never
 * finished close in nesting order, deepest first, after the last reported time. A search that ran to
 * the end has classified every edge out of every node it visited (an undirected edge from either side).
 */
export const edgeClassesMatchTimes: Rule = (events, { input }) => {
  let frame = emptyFrame;
  for (const e of events) frame = applyEvent(frame, e);
  const { times, via, edgeClass, answer } = frame;
  const last = Math.max(0, ...[...times.values()].map((t) => t.f ?? t.d));
  const f = new Map([...times].map(([id, t]) => [id, t.f]));
  [...times].filter(([, t]) => t.f === undefined).sort(([, a], [, b]) => b.d - a.d).forEach(([id], i) => f.set(id, last + i + 1));
  const real = (from: number, to: number) => (input.adjacencyList.get(from) ?? []).some((e) => e.to === to);

  const classes = [...edgeClass].map(([key, kind]) => {
    const [from, to] = key.split("-").map(Number);
    return { from, to, kind };
  });
  for (const [to, from] of via) classes.push({ from, to, kind: "tree" });
  for (const { from: u, to: v, kind } of classes) {
    const edge = `${kind} edge ${u} → ${v}`;
    if (!real(u, v)) return `${edge} is not an edge of the graph`;
    const du = times.get(u)?.d;
    const dv = times.get(v)?.d;
    if (du === undefined || dv === undefined) return `${edge} has an end with no discovery time`;
    const fu = f.get(u)!;
    const fv = f.get(v)!;
    const fits = kind === "tree" ? via.get(v) === u && du < dv && fv < fu
      : kind === "forward" ? du < dv && fv < fu
      : kind === "back" ? dv <= du && fu <= fv
      : fv < du;
    if (!fits) return `${edge} does not fit the times ${u}: ${du}/${fu}, ${v}: ${dv}/${fv}`;
  }

  const complete = answer?.kind === "order" || (answer?.kind === "route" && answer.path === null) || (answer?.kind === "cycle" && answer.cycle === null);
  if (!complete) return null;
  const has = (from: number, to: number) => edgeClass.has(`${from}-${to}`) || via.get(to) === from;
  for (const u of times.keys()) {
    for (const { to: v, type } of input.adjacencyList.get(u) ?? []) {
      if (!has(u, v) && !(type === "undirected" && has(v, u))) return `edge ${u} → ${v} is never classified`;
    }
  }
  return null;
};

/**
 * Once a depth-first search is done with a node, it stays done: the node was visited first, and it
 * never waits, is visited or is returned to again. So the canvas never shows a node as both done
 * and waiting or being worked on.
 */
export const doneStaysDone: Rule = (events) => {
  const visited = new Set<number>();
  const done = new Set<number>();
  for (const e of events) {
    if (e.type === "settle") {
      if (done.has(e.node)) return `node ${e.node} is visited after it is done`;
      visited.add(e.node);
    } else if (e.type === "enqueue" && done.has(e.node)) {
      return `node ${e.node} waits again after it is done`;
    } else if (e.type === "relax" && e.queue && done.has(e.to)) {
      return `node ${e.to} waits again after it is done`;
    } else if (e.type === "finish") {
      if (!visited.has(e.node)) return `node ${e.node} is done before it is visited`;
      if (done.has(e.node)) return `node ${e.node} is done twice`;
      done.add(e.node);
      if (e.parent !== undefined && done.has(e.parent)) return `node ${e.node} returns to ${e.parent}, which is already done`;
    }
  }
  return null;
};

/** Prim's adds a node only through an edge that crosses out of the tree and is the lightest such edge. */
export const addsLightestCrossingEdge: Rule = (events, { input }) => {
  const tree = new Set<number>();
  for (const e of events) {
    if (e.type !== "settle") continue;
    if (tree.has(e.node)) return `node ${e.node} joins the tree twice`;
    if (e.via === undefined) {
      if (tree.size > 0) return `node ${e.node} joins without an edge`;
    } else {
      let lightest = Infinity;
      for (const from of tree) {
        for (const edge of input.adjacencyList.get(from) ?? []) {
          if (!tree.has(edge.to)) lightest = Math.min(lightest, edge.weight);
        }
      }
      const real = tree.has(e.via) && (input.adjacencyList.get(e.via) ?? []).some((edge) => edge.to === e.node && edge.weight === e.value);
      if (!real) return `node ${e.node} joins through ${e.via} at ${e.value}, which is not an edge out of the tree`;
      if (e.value !== lightest) return `node ${e.node} joins at ${e.value}, but the lightest edge out of the tree weighs ${lightest}`;
    }
    tree.add(e.node);
  }
  return null;
};

/**
 * What a learner can see of a run's state: what is final, done, known, waiting, answered, and
 * which edge closed a cycle; A*'s guesses; Kruskal's list of edges, what became of each and its groups. Not which
 * edge was looked at last, nor edges merely checked (a check that classifies an edge belongs to the
 * step that makes it).
 */
const stateOf = (f: Frame) => JSON.stringify([
  f.settled, f.finished, [...f.dist], [...f.prev], f.queue, f.answer !== null, f.loop, [...f.guesses], f.edgeList, [...f.edgeState], [...f.groups],
]);

/**
 * Each step is one change: exactly one of its events changes the state. Exceptions: a Start step
 * may change nothing (a search with no values begins by just naming its start), as may Kruskal's
 * first step on a graph with no edges (its list of edges is empty), and an iteration
 * that changes nothing at all (a Bellman-Ford round with no improvement) is one step on its own.
 */
export const oneChangePerStep: Rule = (events) => {
  let frame = emptyFrame;
  let from = 0;
  for (const end of stepEnds(events)) {
    const step = events.slice(from, end);
    let changed = 0;
    for (const event of step) {
      const next = applyEvent(frame, event);
      if (stateOf(next) !== stateOf(frame)) changed += 1;
      frame = next;
    }
    const group = step[0].group;
    const wholeIteration = step.every((e) => e.group === group) && events[from - 1]?.group !== group && events[end]?.group !== group;
    const allowedNone = step[0].type === "start" || step[0].type === "edges" || wholeIteration;
    if (changed > 1 || (changed === 0 && !allowedNone)) {
      return `the step of events ${from}..${end - 1} (${step.map((e) => e.type).join(", ")}) makes ${changed} changes`;
    }
    from = end;
  }
  return null;
};

/**
 * The parent links the canvas draws (best-so-far and final) form a tree at every step: each node
 * shows at most one way in, the start none, each runs along a real edge in the direction the search
 * travelled, and following them back never loops. A run that reports a negative cycle is exempt: there,
 * best-so-far links can go round the cycle.
 */
export const parentLinksFormTree: Rule = (events, { algorithmId, input }) => {
  if (events.some((e) => e.type === "answer" && e.kind === "route" && e.negativeCycle)) return null;
  const run = createRun(algorithmId, [...events], []);
  for (let index = 0; index < run.ends.length; index++) {
    const parent = new Map<number, number>();
    for (const { from, to, kind } of runMarksAt(run, index).edges) {
      if (kind !== "tree" && kind !== "branch" && kind !== "tentative") continue;
      if (parent.has(to)) return `step ${index + 1} shows two ways into ${to}`;
      if (to === input.startNodeId) return `step ${index + 1} shows a way into the start`;
      if (!(input.adjacencyList.get(from) ?? []).some((e) => e.to === to)) return `step ${index + 1} links ${from} to ${to}, which is not an edge`;
      parent.set(to, from);
    }
    for (const node of parent.keys()) {
      const seen = new Set<number>();
      for (let at: number | undefined = node; at !== undefined; at = parent.get(at)) {
        if (seen.has(at)) return `step ${index + 1}: the links back from ${node} go round in a loop`;
        seen.add(at);
      }
    }
  }
  return null;
};

/**
 * The key moments the scrubber marks (see `keyMoments`) are exactly the ones the events hold, no
 * more and no fewer: each Bellman-Ford round's first step (not the extra pass that checks for a
 * negative cycle, nor the answer); the step of the run's first relaxation along a negative edge
 * (Bellman-Ford); every step that takes the destination after the start; the step of cycle
 * detection's loop (the edge marked as closing it); the step Kruskal's first skips an edge that would
 * close a loop; and the answer, on the last step.
 */
export const keyMomentsMatchEvents: Rule = (events, { algorithmId }) => {
  const run = createRun(algorithmId, [...events], []);
  const stepAt = (i: number) => stepEnds(events).findIndex((end) => end > i);
  const expected = new Set<string>();
  const mark = (index: number, kind: MomentKind) => expected.add(`${index} ${kind}`);
  let from = 0;
  run.ends.forEach((end, index) => {
    const step = events.slice(from, end);
    if (
      algorithmId === "bellman-ford" && index > 0 && step[0].group !== events[from - 1].group
      && !step.some((e) => e.type === "answer" || (e.type === "skip" && e.check))
    ) mark(index, "round");
    if (step.some((e) => e.type === "settle" && e.target && e.via !== undefined)) mark(index, "found");
    if (step.some((e) => e.type === "answer")) mark(index, "answer");
    from = end;
  });
  const negative = events.findIndex((e) => e.type === "relax" && e.weight < 0);
  if (algorithmId === "bellman-ford" && negative >= 0) mark(stepAt(negative), "negative");
  const loop = events.findIndex((e) => e.type === "classify" && e.loop);
  if (loop >= 0 && algorithmId === "cycle-detection") mark(stepAt(loop), "loop");
  const skipped = events.findIndex((e) => e.type === "closes");
  if (skipped >= 0 && algorithmId === "kruskal") mark(stepAt(skipped), "loop");

  const marked = keyMoments(run).map((m) => `${m.index} ${m.kind}`);
  if (new Set(marked).size !== marked.length) return "a moment is marked twice";
  const extra = marked.find((m) => !expected.has(m));
  if (extra) return `step ${extra} is marked, but its events hold no such moment`;
  const missing = [...expected].find((m) => !marked.includes(m));
  if (missing) return `step ${missing} is not marked`;
  if (!marked.includes(`${run.ends.length - 1} answer`)) return "the answer is not marked on the last step";
  return null;
};

/**
 * The storage views (adjacency list and matrix) light, at every step, the row of the node the step
 * works from and the entry of the edge it uses, read from the step's change: a relaxation, or a node
 * discovered along an edge, lights the edge's start and the edge; a node reached along an edge lights
 * that node and the edge; a depth-first search backing up out of a node lights the node it returns to
 * and the edge it came down; cycle detection's loop lights the node in progress and the edge that
 * closes it; Kruskal's adding or skipping an edge lights the edge and the row of its end first by
 * name, which holds it. Any other step lights the node last taken or returned to and no edge, and the answer
 * lights nothing. Each lit edge is a real edge of the graph, lit both ways round when it is two-way.
 */
export const storageLightsTheStep: Rule = (events, { algorithmId, input }) => {
  const run = createRun(algorithmId, [...events], [], input);
  const real = (from: number, to: number) => (input.adjacencyList.get(from) ?? []).some((e) => e.to === to);
  const twoWay = (from: number, to: number) => from !== to && (input.adjacencyList.get(from) ?? []).some((e) => e.to === to && e.type === "undirected");
  let working: number | null = null;
  let answered = false;
  let from = 0;
  for (let index = 0; index < run.ends.length; index++) {
    const step = events.slice(from, run.ends[index]);
    from = run.ends[index];
    for (const e of step) {
      if (e.type === "settle") working = e.node;
      else if (e.type === "finish") working = e.parent ?? null;
      else if (e.type === "answer") answered = true;
    }
    const change = step.find(changes);
    let row = working;
    let edge: { from: number; to: number } | null = null;
    if (change?.type === "relax" || change?.type === "union" || change?.type === "closes" || (change?.type === "classify" && change.loop)) {
      [row, edge] = [change.from, { from: change.from, to: change.to }];
    }
    else if (change?.type === "enqueue" && change.from !== undefined) [row, edge] = [change.from, { from: change.from, to: change.node }];
    else if (change?.type === "settle" && change.via !== undefined) edge = { from: change.via, to: change.node };
    else if (change?.type === "finish" && change.parent !== undefined) edge = { from: change.parent, to: change.node };
    if (answered) [row, edge] = [null, null];
    if (edge && !real(edge.from, edge.to)) return `step ${index + 1} uses ${edge.from} → ${edge.to}, which is not an edge`;
    const cells = edge ? [edge, ...(twoWay(edge.from, edge.to) ? [{ from: edge.to, to: edge.from }] : [])] : [];
    const lit = storageAt(run, index);
    if (lit.row !== row) return `step ${index + 1} lights row ${lit.row}, but it works from ${row}`;
    const key = (list: Array<{ from: number; to: number }>) => list.map((c) => `${c.from}-${c.to}`).sort().join(" ");
    if (key(lit.cells) !== key(cells)) return `step ${index + 1} lights ${key(lit.cells) || "no entry"}, but it uses ${key(cells) || "no edge"}`;
  }
  return null;
};

/**
 * Kahn's algorithm, checked against the graph itself: it starts from each node's true count of edges
 * pointing into it; at every decision the ready list is exactly the nodes not yet placed that no edge
 * from an unplaced node points into, in any order (so every tie is offered); the node taken is placed
 * once; each of its edges then lowers its end's count by one, to the number of edges from unplaced
 * nodes still pointing in, and a node joins the ready list exactly when that reaches 0.
 */
export const kahnReadyIsExact: Rule = (events, { input }) => {
  const placed = new Set<number>();
  const ids = [...input.adjacencyList.keys()];
  const pointingIn = (node: number) =>
    ids.filter((from) => !placed.has(from)).reduce((n, from) => n + input.adjacencyList.get(from)!.filter((e) => e.to === node).length, 0);
  const ready = new Set<number>();
  for (const e of events) {
    if (e.type === "count") {
      const wrong = e.counts.find(({ node, value }) => value !== pointingIn(node));
      if (wrong) return `node ${wrong.node} starts at ${wrong.value}, but ${pointingIn(wrong.node)} edges point into it`;
      if (e.counts.length !== ids.length) return `${e.counts.length} nodes are counted, but the graph has ${ids.length}`;
    } else if (e.type === "enqueue") {
      if (pointingIn(e.node) !== 0) return `node ${e.node} is ready while ${pointingIn(e.node)} edges point into it`;
      ready.add(e.node);
    } else if (e.type === "decide") {
      const free = ids.filter((id) => !placed.has(id) && pointingIn(id) === 0);
      if (free.length !== e.options.length || free.some((id) => !e.options.includes(id))) {
        return `the ready list offers ${e.options.join(", ")}, but the free nodes are ${free.join(", ")}`;
      }
    } else if (e.type === "settle") {
      if (placed.has(e.node)) return `node ${e.node} is placed twice`;
      if (!ready.has(e.node)) return `node ${e.node} is placed without being ready`;
      ready.delete(e.node);
      placed.add(e.node);
    } else if (e.type === "relax") {
      if (!placed.has(e.from)) return `${e.from} → ${e.to} stops counting before ${e.from} is placed`;
      if (e.old - e.next !== 1) return `${e.from} → ${e.to} lowers ${e.to} by ${e.old - e.next}, not 1`;
      if (e.next < pointingIn(e.to)) return `${e.to} drops to ${e.next}, but ${pointingIn(e.to)} edges from unplaced nodes still point into it`;
      if ((e.queue === true) !== (e.next === 0)) return `${e.to} reaches ${e.next}, but ${e.queue ? "joins" : "does not join"} the ready list`;
      if (e.next === 0) ready.add(e.to);
    }
  }
  // Each placed node's edges lower their ends' counts to what still points in.
  let frame = emptyFrame;
  for (const e of events) frame = applyEvent(frame, e);
  const off = ids.find((id) => (frame.dist.get(id) ?? 0) !== pointingIn(id));
  if (off !== undefined) return `node ${off} ends at ${frame.dist.get(off)}, but ${pointingIn(off)} edges still point into it`;
  return null;
};

/**
 * Kruskal's, checked against the graph itself. Its list holds every edge of the graph once (a two-way
 * edge sits in both its ends' lists), in non-decreasing weight, and it looks at each once, in
 * non-decreasing weight. With the true groups at that moment (the pieces the edges added so far make,
 * found afresh from them): an added edge joins two different groups, the ones it names, and a skipped
 * edge has both ends in one group, joined by the path it names along edges added so far; the groups
 * the State tab shows (the frame's) are the true ones at every change. The answer holds the edges
 * added, their total, the number of pieces they leave, and the nodes no edge added touches. The graph
 * dashes exactly the edge a step skips, and nothing on any other step (D86).
 */
export const kruskalGroupsAreTrue: Rule = (events, { algorithmId, input }) => {
  const ids = [...new Set([...input.nodes.map((n) => n.id), ...input.adjacencyList.keys()])];
  const key = (a: number, b: number, w: number) => `${Math.min(a, b)}-${Math.max(a, b)}-${w}`;
  const tally = (keys: string[]) => keys.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());
  const stored = tally([...input.adjacencyList.values()].flat().map((e) => key(e.from, e.to, e.weight)));
  const listed = events.find((e) => e.type === "edges");
  if (listed?.type !== "edges") return "the run lists no edges";
  const list = listed.edges;
  const listedTwice = tally(list.flatMap((e) => (e.from === e.to ? [key(e.from, e.to, e.weight)] : [key(e.from, e.to, e.weight), key(e.from, e.to, e.weight)])));
  if (JSON.stringify([...stored].sort()) !== JSON.stringify([...listedTwice].sort())) return "the list does not hold every edge of the graph once";
  if (list.some((e, i) => i > 0 && e.weight < list[i - 1].weight)) return "the list is not cheapest first";

  const added: Array<{ from: number; to: number }> = [];
  const links = (id: number) => added.flatMap((e) => (e.from === id ? [e.to] : e.to === id ? [e.from] : []));
  const pieceOf = (id: number) => {
    const seen = new Set([id]);
    const pending = [id];
    while (pending.length > 0) {
      for (const next of links(pending.pop()!)) {
        if (seen.has(next)) continue;
        seen.add(next);
        pending.push(next);
      }
    }
    return seen;
  };
  const same = (a: Iterable<number>, b: Iterable<number>) => JSON.stringify([...a].sort((x, y) => x - y)) === JSON.stringify([...b].sort((x, y) => x - y));
  const looked = new Set<number>();
  let last = -Infinity;
  let frame = emptyFrame;
  for (const e of events) {
    if (e.type === "union" || e.type === "closes") {
      const edge = list[e.edge];
      if (!edge || edge.from !== e.from || edge.to !== e.to || edge.weight !== e.weight) return `event names edge ${e.edge} as ${e.from}–${e.to}, which is not the list's`;
      if (looked.has(e.edge)) return `edge ${e.edge} is looked at twice`;
      looked.add(e.edge);
      if (e.weight < last) return `edge ${e.edge} at ${e.weight} comes after an edge at ${last}`;
      last = e.weight;
      const piece = pieceOf(e.from);
      if (e.type === "union") {
        if (piece.has(e.to)) return `edge ${e.from}–${e.to} is added, but its ends are in one group`;
        if (!same(piece, e.groups[0]) || !same(pieceOf(e.to), e.groups[1])) return `edge ${e.from}–${e.to} names the wrong groups`;
        added.push({ from: e.from, to: e.to });
      } else {
        if (!piece.has(e.to)) return `edge ${e.from}–${e.to} is skipped, but its ends are in two groups`;
        const { path } = e;
        const walks = path.length === 1 ? e.from === e.to
          : path[0] === e.from && path[path.length - 1] === e.to && new Set(path).size === path.length
            && path.slice(1).every((to, i) => links(path[i]).includes(to));
        if (!walks) return `edge ${e.from}–${e.to} is skipped along ${path.join("–")}, which is not a path of the tree`;
      }
    }
    frame = applyEvent(frame, e);
    if (e.type === "union" || e.type === "closes" || e.type === "groups") {
      const wrong = ids.find((id) => !same(pieceOf(id), ids.filter((other) => frame.groups.get(other) === frame.groups.get(id))));
      if (wrong !== undefined) return `after edge ${e.type === "groups" ? "none" : e.edge}, the groups shown put ${wrong} with the wrong nodes`;
    }
    if (e.type === "answer") {
      if (e.kind !== "forest") return "the answer is not a forest";
      if (looked.size !== list.length) return `${list.length - looked.size} edges are never looked at`;
      if (JSON.stringify(e.edges.map(({ from, to }) => [from, to])) !== JSON.stringify(added.map(({ from, to }) => [from, to]))) {
        return "the answer's edges are not the ones added";
      }
      if (e.total !== e.edges.reduce((sum, x) => sum + x.weight, 0)) return `the answer's total ${e.total} is not its edges' sum`;
      const pieces = new Set(ids.map((id) => Math.min(...pieceOf(id)))).size;
      if (e.pieces !== pieces) return `the answer says ${e.pieces} pieces, but the edges added leave ${pieces}`;
      if (!same(e.alone, ids.filter((id) => links(id).length === 0))) return `the answer says ${e.alone.join(", ")} are on their own, which is not so`;
    }
  }
  const run = createRun(algorithmId, [...events], [], input);
  for (let index = 0, from = 0; index < run.ends.length; from = run.ends[index++]) {
    const change = events.slice(from, run.ends[index]).find(changes);
    const dashed = runMarksAt(run, index).edges.filter((m) => m.kind === "skip").map((m) => `${m.from}–${m.to}`).join(", ");
    const skipped = change?.type === "closes" ? `${change.from}–${change.to}` : "";
    if (dashed !== skipped) return `step ${index + 1} dashes ${dashed || "no edge"}, but it skips ${skipped || "none"}`;
  }
  return null;
};

/** The cheapest way from `from` to every node it reaches, along `edges` read forwards, by plain relaxation. */
function cheapest(adjacencyList: AlgorithmInput["adjacencyList"], from: number, backwards = false): Map<number, number> {
  const dist = new Map([[from, 0]]);
  for (let changed = true; changed;) {
    changed = false;
    for (const edges of adjacencyList.values()) {
      for (const e of edges) {
        const [a, b] = backwards ? [e.to, e.from] : [e.from, e.to];
        const via = dist.get(a);
        if (via !== undefined && via + e.weight < (dist.get(b) ?? Infinity)) {
          dist.set(b, via + e.weight);
          changed = true;
        }
      }
    }
  }
  return dist;
}

/**
 * A*, checked against the graph itself. It first guesses every node's remaining cost to the target,
 * once: a whole number from 0 up, 0 at the target, and never more than k times the node's
 * straight-line distance to the target, k being the least weight-per-length of any edge between two
 * nodes apart (0 when an edge weighs 0, which the guess event then names; every guess 0 when a node
 * has no position). The guesses are consistent (along every edge u → v, h(u) ≤ w + h(v)) and so
 * never overshoot: no guess is more than the node's true cheapest cost to the target. It settles each
 * node once, in non-decreasing f = g + h, with g the node's true cheapest cost from the start.
 */
export const aStarIsTruthful: Rule = (events, { input }) => {
  const { adjacencyList, nodes, startNodeId, endNodeId } = input;
  const guess = events.find((e) => e.type === "guess");
  if (guess?.type !== "guess") return "the run makes no guesses";
  if (guess.target !== endNodeId) return `the guesses aim at ${guess.target}, not the target ${endNodeId}`;
  const h = new Map(guess.guesses.map(({ node, value }) => [node, value]));
  if (h.size !== nodes.length || nodes.some((n) => !h.has(n.id))) return "not every node has a guess";
  const bad = [...h].find(([, v]) => !Number.isInteger(v) || v < 0);
  if (bad) return `node ${bad[0]} has the guess ${bad[1]}, not a whole number from 0`;
  if (h.get(endNodeId!) !== 0) return `the target's guess is ${h.get(endNodeId!)}, not 0`;

  const edges = [...adjacencyList.values()].flat();
  const at = new Map(nodes.map((n) => [n.id, n]));
  const placed = nodes.every((n) => n.x !== undefined && n.y !== undefined);
  const apart = (a: number, b: number) => Math.hypot(at.get(a)!.x! - at.get(b)!.x!, at.get(a)!.y! - at.get(b)!.y!);
  const zero = edges.find((e) => e.weight === 0 && e.from !== e.to);
  if ((zero !== undefined) !== (guess.zero !== undefined)) return `the guesses ${guess.zero ? "name" : "miss"} a zero-weight edge`;
  if (guess.zero && !edges.some((e) => e.from === guess.zero!.from && e.to === guess.zero!.to && e.weight === 0)) return "the zero-weight edge named is not one";
  const k = !placed || zero ? 0 : Math.min(...edges.filter((e) => apart(e.from, e.to) > 0).map((e) => e.weight / apart(e.from, e.to)));
  for (const [node, value] of h) {
    const most = k === Infinity || !placed ? 0 : k * apart(node, endNodeId!);
    if (value > most + 1e-9) return `node ${node}'s guess ${value} is more than k times its distance to the target, ${most}`;
  }
  for (const { from, to, weight } of edges) {
    if (h.get(from)! > weight + h.get(to)!) return `the guesses are not consistent along ${from} → ${to}: ${h.get(from)} > ${weight} + ${h.get(to)}`;
  }
  const left = cheapest(adjacencyList, endNodeId!, true);
  for (const [node, value] of h) {
    if (value > (left.get(node) ?? Infinity)) return `node ${node}'s guess ${value} overshoots its cheapest cost to the target, ${left.get(node)}`;
  }

  const g = cheapest(adjacencyList, startNodeId);
  const seen = new Set<number>();
  let last = -Infinity;
  for (const e of events) {
    if (e.type !== "settle") continue;
    if (seen.has(e.node)) return `node ${e.node} settles twice`;
    seen.add(e.node);
    if (e.value !== g.get(e.node)) return `node ${e.node} settles with g ${e.value}, but its cheapest cost from the start is ${g.get(e.node)}`;
    const f = e.value! + h.get(e.node)!;
    if (f < last) return `node ${e.node} settles at f ${f} after a node at f ${last}`;
    last = f;
  }
  return null;
};

/** The nodes, edges ("A → B", "A – B", each pair of a route) and sums ("2 + 8 = 10") a message names. */
function namedIn(message: string): string[] {
  const nodes = message.match(/\{n:\d+\}/g) ?? [];
  const edges = [...message.matchAll(/(?=(\{n:\d+\} [→–] \{n:\d+\}))/g)].map((m) => m[1]);
  const sums = message.match(/(?:−?\d+|∞) [+−] \d+ = (?:−?\d+|∞)/g) ?? [];
  return [...new Set([...nodes, ...edges, ...sums])];
}

/**
 * Each step in parts (headline, detail and its lines of checked edges) names every node, edge and
 * sum its sentence names, so a notebook showing the parts says all the sentence says.
 */
export const partsNameTheSentence: Rule = (events, { algorithmId }) => {
  const sentences = narrate(events, algorithmId);
  const parts = narrateParts(events, algorithmId);
  if (parts.length !== sentences.length) return `${parts.length} steps in parts for ${sentences.length} sentences`;
  for (const [i, sentence] of sentences.entries()) {
    const { headline, detail, checks } = parts[i];
    if (!headline) return `step ${i + 1} has no headline`;
    const said = [headline, detail, ...checks.flatMap(({ road, sum, result }) => [road, sum, result])].join(" | ");
    const missing = namedIn(sentence).find((named) => !said.includes(named));
    if (missing) return `step ${i + 1}: "${sentence}" names ${missing}, but its parts do not: ${said}`;
  }
  return null;
};

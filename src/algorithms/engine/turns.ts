/**
 * Turns: running an algorithm yourself ("Run it"). The run plays on its own and waits for the
 * learner only where they could go wrong (`asks`); a pick that is not valid is named for the
 * misconception it most likely comes from (`misconception`), read from what the learner saw at that
 * decision (`frameAt` at the decision). Every valid pick is accepted: validity is the run's own
 * (`steer`), so a misconception is only ever looked for once a pick has been rejected.
 *
 * Kruskal's learner picks an edge, not a node: its decisions' options are places in the run's list of
 * edges (`Frame.edgeList`), and its words name the edge (`choiceName`).
 *
 * Words follow the narration's voice (present tense, plain words, no full stops), node ids marked
 * with `nid`.
 */
import { nid } from "../traceHelpers";
import type { EdgeInfo } from "../types";
import type { Rejection } from "./choices";
import type { AlgorithmEvent, DecideEvent } from "./events";
import { frameAt, type Frame } from "./frame";

/** The graph a run was made on: each node's edges, as the algorithm was given them. */
export type RunGraph = ReadonlyMap<number, readonly EdgeInfo[]>;

/**
 * Whether the run waits for the learner at the decision `events[at]`: whenever it has more than one
 * valid option, and otherwise whenever there is something to get wrong. For the algorithms with a
 * frontier that is more than one node waiting in it; for cycle detection more than one of the
 * node's edges still to follow (not counting a way back along the edge it came in on), or an edge
 * that closes the loop; for Kruskal's, every edge it adds (any other edge is there to get wrong).
 * Everything else plays on its own.
 */
export function asks(algorithmId: string, events: readonly AlgorithmEvent[], at: number, graph: RunGraph): boolean {
  const decision = events[at] as DecideEvent;
  if (decision.options.length > 1 || decision.kind === "edge") return true;
  if (decision.kind === "restart") return false;
  const frame = frameAt(events, at);
  if (algorithmId !== "cycle-detection") return frame.queue.length > 1;
  const [only] = decision.options;
  if (frame.settled.includes(only)) return true;
  const node = frame.current as number;
  const cameFrom = frame.via.get(node);
  return toFollow(events, at, node, graph).filter((to) => to !== cameFrom).length > 1;
}

/** Cycle detection: the nodes at the end of `node`'s edges it has not checked yet when it decides at `at`. */
function toFollow(events: readonly AlgorithmEvent[], at: number, node: number, graph: RunGraph): number[] {
  let visit = at;
  while (visit > 0 && !(events[visit].type === "settle" && (events[visit] as { node: number }).node === node)) visit--;
  const left = new Map<number, number>();
  for (const { to } of graph.get(node) ?? []) left.set(to, (left.get(to) ?? 0) + 1);
  for (let i = visit; i < at; i++) {
    const e = events[i];
    if ((e.type === "classify" || e.type === "skip") && e.from === node) left.set(e.to, (left.get(e.to) ?? 0) - 1);
  }
  return [...left].flatMap(([to, n]) => (n > 0 ? [to] : []));
}

/* ------------------------------------------------------------ catalogue */

/**
 * The misconceptions a wrong pick is named for, per algorithm. `other` is the fallback: what the
 * algorithm takes, said plainly, when no entry fits.
 */
export const CATALOGUE = {
  dijkstra: ["final", "unreached", "neighbour", "edge-weight", "label-order", "farther", "other"],
  astar: ["final", "unreached", "habit", "greedy", "neighbour", "label-order", "higher", "other"],
  prims: ["in-tree", "unreached", "neighbour", "label-order", "dearer", "other"],
  bfs: ["visited", "unseen", "joined-with", "deeper", "other-parent", "other"],
  dfs: ["visited", "unseen", "pushed-with", "wide", "other"],
  "cycle-detection": ["self", "wrong-way", "not-neighbour", "came-in", "followed", "finished", "searched", "other"],
  "topological-sort": ["placed", "next-door", "label-order", "pointed-at", "other"],
  kruskal: ["in-tree", "loop", "habit", "label-order", "dearer", "other"],
} as const;

type Family = keyof typeof CATALOGUE;
export type MisconceptionKind = (typeof CATALOGUE)[Family][number];

/** The catalogue an algorithm uses (the pathfinding searches share their traversal's). */
export const familyOf = (algorithmId: string): Family | null => {
  switch (algorithmId) {
    case "dijkstra":
    case "astar":
    case "prims":
    case "cycle-detection":
    case "topological-sort":
    case "kruskal":
      return algorithmId;
    case "bfs":
    case "bfs-pathfinding":
      return "bfs";
    case "dfs":
    case "dfs-pathfinding":
      return "dfs";
    default:
      return null;
  }
};

export interface Misconception {
  kind: MisconceptionKind;
  /** One or two sentences, kind and specific, node ids marked with `nid`. */
  text: string;
}

/** Whether the learner picks an edge rather than a node (Kruskal's). */
export const picksEdges = (algorithmId: string) => algorithmId === "kruskal";

/** An edge as Kruskal's names it: "A – B". */
const edgeName = ({ from, to }: { from: number; to: number }) => `${nid(from)} – ${nid(to)}`;

/** A pick in words: the node, or for Kruskal's the edge at that place in its list (read from `frame`). */
export function choiceName(algorithmId: string, frame: Frame, choice: number): string {
  if (!picksEdges(algorithmId)) return nid(choice);
  const edge = frame.edgeList[choice];
  return edge ? edgeName(edge) : String(choice);
}

/** Who takes the next node, mid-sentence. */
const NAME: Record<Family, string> = {
  dijkstra: "Dijkstra", astar: "A*", prims: "Prim's", bfs: "BFS", dfs: "DFS", "cycle-detection": "the search", "topological-sort": "the sort",
  kruskal: "Kruskal's",
};

/** What each algorithm takes, for the fallback. */
const RULE: Record<Family, string> = {
  dijkstra: "Dijkstra always takes the waiting node closest to the start",
  astar: "A* always takes the waiting node with the lowest f, its g plus its guess h",
  prims: "Prim's always adds the node joined to the tree by the cheapest edge",
  bfs: "BFS always takes the node at the front of the queue",
  dfs: "DFS always takes the node on top of the stack",
  "cycle-detection": "the search follows an edge to a node not yet visited, or back to one still in progress, or to a done one whose two-way edges lead back up to one",
  "topological-sort": "the sort takes a node only once nothing points into it",
  kruskal: "Kruskal's always adds the cheapest edge left whose ends are in two different groups",
};

const num = (value: number | undefined) =>
  value === undefined || value === Infinity ? "∞" : value < 0 ? `−${-value}` : String(value);

/** The question the run asks at a decision. */
export function question(algorithmId: string, decision: DecideEvent, frame: Frame): string {
  const family = familyOf(algorithmId);
  if (decision.kind === "restart") return "Where does a new search start?";
  switch (family) {
    case "dijkstra":
      return "Which node does Dijkstra take next?";
    case "astar":
      return "Which node does A* take next?";
    case "prims":
      return "Which node does Prim's add to the tree next?";
    case "bfs":
      return "Which node does BFS take from the queue next?";
    case "dfs":
      return "Which node does DFS take from the stack next?";
    case "topological-sort":
      return "Which node goes next in the order?";
    case "kruskal":
      return "Which edge does Kruskal's add to the tree next?";
    default:
      return frame.current === null ? "Where does the search go next?" : `Where does the search go from ${nid(frame.current)} next?`;
  }
}

/**
 * The sentence the notebook shows at a learner's turn in place of the step's own, or null to keep the
 * step's own (the step before the decision, read from `frame`, the frame at the decision). Topological
 * sort's own would say which node just became ready, naming a valid pick, so its turn says only where
 * the run stands: the learner finds a node nothing points into from the counts (D81).
 */
export function turnSentence(algorithmId: string, frame: Frame): string | null {
  if (familyOf(algorithmId) !== "topological-sort") return null;
  const last = frame.settled[frame.settled.length - 1];
  return last === undefined
    ? "Each node's count of edges pointing into it is on the graph"
    : `${nid(last)} is in the order, and the counts on the graph are up to date`;
}

/** The words for a valid pick: a plain yes, and, when others were valid too, that the run follows this one. */
export function accepted(decision: DecideEvent, pick: number, frame: Frame, algorithmId: string): string {
  const name = (choice: number) => choiceName(algorithmId, frame, choice);
  const others = decision.options.filter((o) => o !== pick);
  const closes = algorithmId === "cycle-detection" && decision.kind === "next" && frame.settled.includes(pick);
  const yes = closes ? `Yes, ${name(pick)} closes the loop` : `Yes, ${name(pick)}`;
  if (others.length === 0) return yes;
  const also = others.length === 1 ? `${name(others[0])} works too` : `${others.slice(0, -1).map(name).join(", ")} and ${name(others[others.length - 1])} work too`;
  return `${yes} — ${also}, and the run follows your pick`;
}

/** Each algorithm's rule, put as a clue. */
const CLUE: Record<Family, string> = {
  dijkstra: "the closest waiting node wins — closest to the start, counting the whole route",
  astar: "the waiting node with the lowest f wins — f is the cost so far, g, plus the guess of what is left, h",
  prims: "the cheapest edge leaving the tree wins — from whichever tree node it leaves",
  bfs: "first in, first out — the node at the front of the queue goes next",
  dfs: "last in, first out — the node on top of the stack goes next",
  "cycle-detection": "the search goes on to a node not yet visited, or back to one still in progress, which closes a loop — but never straight back along the edge it came in on",
  // Its Run it shows no ready list (D81): the counts on the graph tell.
  "topological-sort": "a node can go next once nothing points into it any more — look for a count of 0",
  kruskal: "the cheapest edge left goes in next, wherever it is on the graph — unless its ends are already in one group",
};

/**
 * Cycle detection's clue where a finished node closes the loop: on a graph that mixes one-way and
 * two-way edges, a finished node leads back up the two-way edges it and its ancestors came in on.
 */
const CLUE_THROUGH_FINISHED =
  "the search goes on to a node not yet visited, or back to one still in progress, which closes a loop — a finished node closes one too when its two-way edges lead back to a node in progress";

/**
 * The first hint, after two wrong tries: the algorithm's rule, as a clue (D49), read from the frame
 * the learner sees at `decision`, so it never rules out a valid pick.
 */
export function clue(algorithmId: string, decision: DecideEvent, frame: Frame): string {
  if (decision.kind === "restart") return "A hint: a new search starts at a node no search has reached yet";
  const family = familyOf(algorithmId) ?? "dijkstra";
  if (family === "cycle-detection" && decision.options.some((o) => frame.finished.includes(o))) return `A hint: ${CLUE_THROUGH_FINISHED}`;
  return `A hint: ${CLUE[family]}`;
}

/** The second hint, after three wrong tries: the valid picks, by name (Kruskal's edges read from `frame`). */
export function hint(algorithmId: string, decision: DecideEvent, frame: Frame): string {
  const { options } = decision;
  const name = (choice: number) => choiceName(algorithmId, frame, choice);
  const names = options.length === 1 ? name(options[0]) : `${options.slice(0, -1).map(name).join(", ")} or ${name(options[options.length - 1])}`;
  const who = NAME[familyOf(algorithmId) ?? "dijkstra"];
  return `A hint: ${who} can take ${names} here`;
}

/**
 * Why `rejection`'s pick is not valid, named for the misconception it most likely comes from. Read
 * from the frame the learner saw at that decision, the graph, and (to tell node names apart in
 * label order) `label`. `withClue`: the clue (`clue`) shows under it, so it leaves to the clue what
 * the clue says.
 */
export function misconception(
  algorithmId: string, events: readonly AlgorithmEvent[], rejection: Rejection, graph: RunGraph,
  label: (id: number) => string = String, withClue = false,
): Misconception {
  const family = familyOf(algorithmId);
  const frame = frameAt(events, rejection.event);
  const found = family ? CLASSIFY[family]({ frame, pick: rejection.choice, decision: rejection.decide, graph, label, events, at: rejection.event, withClue }) : null;
  return found ?? { kind: "other", text: `Not ${choiceName(algorithmId, frame, rejection.choice)} — ${RULE[family ?? "dijkstra"]}` };
}

interface Seen {
  frame: Frame;
  pick: number;
  decision: DecideEvent;
  graph: RunGraph;
  label: (id: number) => string;
  events: readonly AlgorithmEvent[];
  at: number;
  /** The clue shows under the message. */
  withClue: boolean;
}

type Classify = (seen: Seen) => Misconception | null;

const leadsTo = (graph: RunGraph, from: number, to: number) => (graph.get(from) ?? []).some((e) => e.to === to);
const waiting = (frame: Frame) => frame.queue.map((item) => item.id);
/** The waiting node that comes first by name. */
const firstByName = (ids: number[], label: (id: number) => string) =>
  [...ids].sort((a, b) => label(a).localeCompare(label(b), undefined, { numeric: true }) || a - b)[0];

/** Dijkstra's and Prim's: the shared start (already final, not yet reached) and the neighbour of the node just taken. */
function priority(tree: boolean): Classify {
  return ({ frame, pick, decision, graph, label }) => {
    const P = nid(pick);
    const [first] = decision.options;
    const O = nid(first);
    const best = frame.dist.get(first);
    if (frame.settled.includes(pick)) {
      return tree
        ? { kind: "in-tree", text: `${P} is already in the tree — Prim's only adds a node from outside it` }
        : { kind: "final", text: `${P} is already final, so its distance can't get any shorter — Dijkstra never takes a node twice` };
    }
    const queue = waiting(frame);
    if (!queue.includes(pick)) {
      return tree
        ? { kind: "unreached", text: `No edge joins ${P} to the tree yet — Prim's only adds a node one edge away from the tree` }
        : { kind: "unreached", text: `Nothing has reached ${P} yet, so its distance is still ∞ — Dijkstra only takes a node waiting in the queue` };
    }
    const value = frame.dist.get(pick);
    const current = frame.current;

    if (current !== null && leadsTo(graph, current, pick)) {
      const away = decision.options.find((o) => !leadsTo(graph, current, o));
      if (away !== undefined) {
        return tree
          ? { kind: "neighbour", text: `${P} hangs off ${nid(current)}, the node just added, but Prim's weighs every edge leaving the tree — ${nid(away)} joins for ${num(best)}` }
          : { kind: "neighbour", text: `${P} is next to ${nid(current)}, but ${nid(away)} is closer to the start overall — Dijkstra always takes the closest node in the whole queue` };
      }
    }
    if (!tree) {
      // The last edge into a waiting node, from the final node it hangs off.
      const lastEdge = (id: number) => {
        const via = frame.prev.get(id);
        return via === undefined ? undefined : (frame.dist.get(id) as number) - (frame.dist.get(via) as number);
      };
      const edge = lastEdge(pick);
      const optionEdge = lastEdge(first);
      if (edge !== undefined && optionEdge !== undefined && edge < optionEdge && queue.every((id) => (lastEdge(id) ?? Infinity) >= edge)) {
        return { kind: "edge-weight", text: `${P} is just one short edge away, but Dijkstra counts the whole route from the start — ${O} is at ${num(best)}, ${P} at ${num(value)}` };
      }
    }
    if (queue.length > 1 && firstByName(queue, label) === pick) {
      return tree
        ? { kind: "label-order", text: `${P} comes first by name, but Prim's goes by cost — ${O} joins for ${num(best)}, ${P} for ${num(value)}` }
        : { kind: "label-order", text: `${P} comes first by name, but Dijkstra goes by distance — ${O} is at ${num(best)}, ${P} at ${num(value)}` };
    }
    return tree
      ? { kind: "dearer", text: `${P} joins for ${num(value)}, but ${O} joins for ${num(best)} — Prim's always adds the cheapest edge leaving the tree` }
      : { kind: "farther", text: `${P} is at ${num(value)}, but ${O} is closer at ${num(best)} — Dijkstra always takes the closest node in the queue` };
  };
}

/**
 * A*: a node already settled; one not reached yet; one with the lowest g, though the guess puts
 * another ahead (Dijkstra's habit); one whose guess is lower than every other waiting node's, though
 * its g puts another ahead (the greedy pick: closest-looking to the target); a neighbour of the node
 * just taken, while a node elsewhere has a lower f; the node first by name; or any other with a higher
 * f. Each says both f's.
 */
const aStar: Classify = ({ frame, pick, decision, graph, label }) => {
  const P = nid(pick);
  if (frame.settled.includes(pick)) return { kind: "final", text: `${P} is already settled, so its g can't get any lower — A* never takes a node twice` };
  const queue = waiting(frame);
  if (!queue.includes(pick)) {
    return { kind: "unreached", text: `Nothing has reached ${P} yet, so its g is still ∞ — A* only takes a node waiting in the queue` };
  }
  const g = (id: number) => frame.dist.get(id) as number;
  const h = (id: number) => frame.guesses.get(id) ?? 0;
  const f = (id: number) => `${num(g(id))} + ${num(h(id))} = ${num(g(id) + h(id))}`;
  const [first] = decision.options;
  const O = nid(first);
  const both = `${O} has f = ${f(first)}, ${P} has f = ${f(pick)}`;
  if (queue.every((id) => g(pick) <= g(id))) {
    return { kind: "habit", text: `${P} has the lowest g, but A* adds the guess of what is left — ${both}` };
  }
  // Only a guess lower than every other waiting node's looks closest: on a tie (every guess 0, say) nothing does.
  if (queue.every((id) => id === pick || h(pick) < h(id))) {
    return { kind: "greedy", text: `${P} looks closest to the target, with the lowest guess, but A* adds the cost so far — ${both}` };
  }
  const current = frame.current;
  if (current !== null && leadsTo(graph, current, pick) && decision.options.some((o) => !leadsTo(graph, current, o))) {
    return { kind: "neighbour", text: `${P} is next to ${nid(current)}, but A* weighs every node in the queue — ${both}` };
  }
  if (queue.length > 1 && firstByName(queue, label) === pick) {
    return { kind: "label-order", text: `${P} comes first by name, but A* goes by f — ${both}` };
  }
  return { kind: "higher", text: `${P} has f = ${f(pick)}, but ${O} has f = ${f(first)} — A* always takes the waiting node with the lowest f` };
};

/** How many edges from the start a waiting or visited node is, along the links that found it. */
function depth(frame: Frame, id: number): number {
  let n = 0;
  for (let at = frame.prev.get(id); at !== undefined; at = frame.prev.get(at)) n++;
  return n;
}

const bfs: Classify = ({ frame, pick, decision, withClue }) => {
  const P = nid(pick);
  const O = nid(decision.options[0]);
  if (frame.settled.includes(pick)) return { kind: "visited", text: `${P} was already visited — BFS takes each node once` };
  const queue = waiting(frame);
  if (!queue.includes(pick)) return { kind: "unseen", text: `Nothing has found ${P} yet — BFS only takes a node waiting in the queue` };
  const front = queue[0];
  // One that joined the queue with the front, from the same node: the queue still serves the front first.
  if (frame.prev.get(pick) === frame.prev.get(front)) {
    // The clue, when it shows under this, starts with "first in, first out", so this leaves it to the clue.
    return { kind: "joined-with", text: `${P} came from ${nid(frame.prev.get(pick) as number)} too, but ${O} joined the queue before it and is at the front${withClue ? "" : " — first in, first out"}` };
  }
  if (depth(frame, pick) > depth(frame, front)) {
    return { kind: "deeper", text: `${P} is a level further out than ${O} — BFS finishes every node at one distance before going deeper` };
  }
  if (depth(frame, pick) === depth(frame, front)) {
    return { kind: "other-parent", text: `${P} is just as far out, but ${O} joined the queue first — a queue serves nodes in the order they arrived` };
  }
  return null;
};

/** Whether `node` last joined the stack before event `at` by moving up from further down (`EnqueueEvent.moved`). */
function movedUp(events: readonly AlgorithmEvent[], at: number, node: number): boolean {
  for (let k = at - 1; k >= 0; k--) {
    const event = events[k];
    if (event.type === "enqueue" && event.node === node) return event.moved === true;
  }
  return false;
}

const dfs: Classify = ({ frame, pick, decision, events, at, withClue }) => {
  const P = nid(pick);
  const O = nid(decision.options[0]);
  if (frame.settled.includes(pick)) return { kind: "visited", text: `${P} was already visited — DFS takes each node once` };
  const stack = waiting(frame);
  if (!stack.includes(pick)) return { kind: "unseen", text: `Nothing has pushed ${P} yet — DFS only takes a node waiting on the stack` };
  const from = frame.prev.get(pick);
  if (from === undefined) return null;
  // One pushed with the top, by the same node: the stack still gives the top first. The top may have
  // been waiting already, and that node moved it up after pushing the pick. The clue, when it shows
  // under this, starts with "last in, first out", so this leaves it to the clue.
  const top = stack[stack.length - 1];
  if (from === frame.prev.get(top)) {
    const rule = withClue ? "" : " — last in, first out";
    return movedUp(events, at, top)
      ? { kind: "pushed-with", text: `${P} came from ${nid(from)} too, but ${O} moved to the top after it${rule}` }
      : { kind: "pushed-with", text: `${P} came from ${nid(from)} too, but ${O} went on the stack after it and is on top${rule}` };
  }
  return { kind: "wide", text: `${P} waits from ${nid(from)}, further up, but DFS goes deep first — it takes ${O}, the newest node on the stack` };
};

const cycleDetection: Classify = ({ frame, pick, decision, graph }) => {
  const P = nid(pick);
  if (decision.kind === "restart") {
    return { kind: "searched", text: `${P} was already searched — a new search starts at a node no search has reached yet` };
  }
  const node = frame.current;
  if (node === null) return null;
  const U = nid(node);
  if (pick === node) return { kind: "self", text: `That's ${U} itself — pick the node at the other end of one of ${U}'s edges` };
  if (!leadsTo(graph, node, pick)) {
    return leadsTo(graph, pick, node)
      ? { kind: "wrong-way", text: `The edge between ${U} and ${P} points into ${U} — the search follows a one-way edge only its way` }
      : { kind: "not-neighbour", text: `${U} has no edge to ${P} — the search only follows ${U}'s own edges` };
  }
  if (frame.via.get(node) === pick) {
    return { kind: "came-in", text: `${U} came in from ${P} along this edge — going straight back along it isn't a loop` };
  }
  if (frame.finished.includes(pick)) {
    return frame.via.get(pick) === node
      ? { kind: "followed", text: `The search already went from ${U} into ${P} and finished it — nothing new is there` }
      : { kind: "finished", text: `${P} is already finished and nothing from it leads back to a node still in progress, so it can't close a loop` };
  }
  return null;
};

/**
 * Topological sort: a node already in the order, or one that something still points into: a node the
 * one just placed points at (its edge no longer counts, but another still does), the node first by
 * name, or any other. No message names a node that could go next (D81): the edge it names comes from
 * a node that can't, and with none such it names no edge.
 */
const topologicalSort: Classify = ({ frame, pick, decision, graph, label, withClue }) => {
  const P = nid(pick);
  if (frame.settled.includes(pick)) return { kind: "placed", text: `${P} is already in the order — each node goes in once` };
  const placed = new Set(frame.settled);
  const pointing = [...graph].filter(([from, edges]) => !placed.has(from) && edges.some((e) => e.to === pick)).map(([from]) => from);
  if (pointing.length === 0) return null;
  // An edge from a node that could go next would name the pick before the hints do (D81): another such edge is named, or none.
  const into = pointing.find((id) => !decision.options.includes(id));
  const n = frame.dist.get(pick) ?? 0;
  const still = into !== undefined ? `${nid(into)} → ${P} still points into it` : `${n === 1 ? "an edge still points" : `${n} edges still point`} into it`;
  const current = frame.current;
  if (current !== null && leadsTo(graph, current, pick)) {
    return { kind: "next-door", text: `${P} comes after ${nid(current)}, but ${still} — a node goes next only once nothing points into it` };
  }
  const left = [...graph.keys()].filter((id) => !placed.has(id));
  if (left.length > 1 && firstByName(left, label) === pick) {
    return { kind: "label-order", text: `${P} comes first by name, but ${still} — the order follows the arrows, not the names` };
  }
  return {
    kind: "pointed-at",
    // Not which node has none: that would name the pick before the hints do (D81). The clue, when it
    // shows under this, ends the same way, so this leaves it to the clue.
    text: `${P} still has ${n} ${n === 1 ? "edge" : "edges"} pointing into it${into !== undefined ? `, like ${nid(into)} → ${P}` : ""}${withClue ? "" : " — look for a count of 0"}`,
  };
};

/**
 * Kruskal's: an edge already in the tree; one whose ends are already in one group (it would close a
 * loop, whether it was skipped already or is still to come); one that hangs off the tree the last
 * edge added grew, while a cheaper edge lies elsewhere (growing one tree, as Prim's does); the edge
 * left that comes first by name; or any other dearer edge.
 */
const kruskal: Classify = ({ frame, pick, decision, events, at, label }) => {
  const edge = frame.edgeList[pick];
  if (!edge) return null;
  const E = edgeName(edge);
  const [A, B] = [nid(edge.from), nid(edge.to)];
  if (frame.edgeState.get(pick) === "added") return { kind: "in-tree", text: `${E} is already in the tree — each edge goes in once` };
  const group = (id: number) => frame.groups.get(id);
  if (group(edge.from) === group(edge.to)) {
    if (edge.from === edge.to) return { kind: "loop", text: `${E} would close a loop — both its ends are ${A}` };
    const path = treePath(frame, edge.from, edge.to);
    return { kind: "loop", text: `${E} would close a loop — ${A} and ${B} are already in one group, joined by ${path.map(nid).join(" – ")}` };
  }
  const best = frame.edgeList[decision.options[0]];
  const O = edgeName(best);
  const cheaper = `${O} costs ${num(best.weight)}, ${E} costs ${num(edge.weight)}`;
  // The tree the last edge added grew: the group its ends are in now.
  const last = events.slice(0, at).filter((e) => e.type === "union").pop();
  if (last?.type === "union") {
    const grown = group(last.from);
    const touches = ({ from, to }: { from: number; to: number }) => group(from) === grown || group(to) === grown;
    if (touches(edge) && !touches(best)) {
      return { kind: "habit", text: `${E} hangs off the tree ${edgeName(last)} just joined, but Kruskal's looks at the whole graph, not one tree — ${cheaper}` };
    }
  }
  const left = frame.edgeList.flatMap((e, i) => (!frame.edgeState.has(i) && group(e.from) !== group(e.to) ? [i] : []));
  const byName = (i: number) => `${label(frame.edgeList[i].from)} ${label(frame.edgeList[i].to)}`;
  const firstByName = [...left].sort((a, b) => byName(a).localeCompare(byName(b), undefined, { numeric: true }) || a - b)[0];
  if (left.length > 1 && firstByName === pick) {
    return { kind: "label-order", text: `${E} comes first by name, but Kruskal's goes by weight — ${cheaper}` };
  }
  return { kind: "dearer", text: `${E} costs ${num(edge.weight)}, but ${O} costs ${num(best.weight)} — Kruskal's always adds the cheapest edge that joins two groups` };
};

/** The path from `from` to `to` along the edges Kruskal's has added (`frame`), both ends included. */
function treePath(frame: Frame, from: number, to: number): number[] {
  const added = frame.edgeList.filter((_, i) => frame.edgeState.get(i) === "added");
  const back = new Map<number, number>([[from, from]]);
  const queue = [from];
  while (queue.length > 0 && !back.has(to)) {
    const at = queue.shift()!;
    for (const e of added) {
      const next = e.from === at ? e.to : e.to === at ? e.from : null;
      if (next === null || back.has(next)) continue;
      back.set(next, at);
      queue.push(next);
    }
  }
  const path = [to];
  while (path[0] !== from) path.unshift(back.get(path[0])!);
  return path;
}

const CLASSIFY: Record<Family, Classify> = {
  dijkstra: priority(false),
  astar: aStar,
  prims: priority(true),
  bfs,
  dfs,
  "cycle-detection": cycleDetection,
  "topological-sort": topologicalSort,
  kruskal,
};

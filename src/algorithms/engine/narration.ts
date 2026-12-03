/**
 * Narration: the words for each step, built from event templates.
 *
 * One voice throughout: present tense, plain words, one sentence per step and no full stops
 * (the app's convention for hints). Node ids are marked with `nid` so the trace panel and
 * the landing pages can show each node's label.
 *
 * A step is one change (see `steps.ts`), said with the checks that belong to it: by default each
 * event's sentence in order, joined with semicolons. Voices share their sentences wherever the
 * algorithms agree.
 */
import { nid } from "../traceHelpers";
import type {
  AlgorithmEvent, ClassifyEvent, EnqueueEvent, FinishEvent, RelaxEvent, RouteAnswer, SettleEvent, SkipEvent,
} from "./events";
import { changes, stepEnds } from "./steps";

const num = (value: number | undefined) =>
  value === undefined || value === Infinity ? "∞" : value < 0 ? `−${-value}` : String(value);

/** `a + w = s`, written `a − w = s` when the weight is negative. */
const sum = (base: number, weight: number, total: number) =>
  `${num(base)} ${weight < 0 ? "−" : "+"} ${Math.abs(weight)} = ${num(total)}`;

/** "A", "A and B", "A, B and C" */
const joinAnd = (parts: string[]) =>
  parts.length <= 1 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;

/**
 * How many, for parallel edges: "two", then digits. Never "both" or "all 3": a step, or a whole
 * run, need not check every edge of the pair (D31).
 */
const count = (n: number) => (n === 2 ? "two" : String(n));

const route = (path: number[]) => path.map(nid).join(" → ");
const arrow = (from: number, to: number) => `${nid(from)} → ${nid(to)}`;
const names = (ids: number[]) => joinAnd(ids.map(nid));

interface Voice {
  /** The words for one event, a change or a check ("" when another event of the step says it). */
  event: (event: AlgorithmEvent) => string;
  /** The sentence for a whole step, when it is not just its events' words in order. */
  step?: (events: readonly AlgorithmEvent[]) => string;
}

/* ---------------------------------------------------------- shared sentences */

const startWithDistance = (node: number, value: number | undefined) =>
  `Start at ${nid(node)} with distance ${num(value)}; every other node is unreached (∞) for now`;

const sameStartAndEnd = (node: number) => `${nid(node)} is both the start and the destination, so the search stops right away`;

/** A depth-first search is done with a node and goes back up the branch. */
const finishSentence = ({ node, parent }: FinishEvent) =>
  `${nid(node)} has no edges left to follow, so it is done${parent === undefined ? "" : `; go back to ${nid(parent)}`}`;

/** A route answer, or why there is none (`ended` says what ran out). */
function routeSentence(event: RouteAnswer, ended: string): string {
  const { start, target, path, cost } = event;
  if (!path) return `${ended} and ${nid(target)} was never reached, so there is no route from ${nid(start)} to ${nid(target)}`;
  if (cost === undefined) {
    if (path.length === 1) return `The route is just ${nid(start)}`;
    const edges = path.length - 1;
    return `Walk back from ${nid(target)} along the parents to read the route: ${route(path)}, ${edges} ${edges === 1 ? "edge" : "edges"}`;
  }
  if (path.length === 1) return `The route is just ${nid(start)}, total distance 0`;
  return `Walk back from ${nid(target)} to read the route: ${route(path)}, total distance ${num(cost)}`;
}

/* ----------------------------------------------------- distances (Dijkstra's) */

function relaxSentence(event: RelaxEvent): string {
  const { from, to, weight, old, next, queue } = event;
  const check = `${arrow(from, to)} costs ${num(weight)}: ${sum(next - weight, weight, next)} beats ${num(old)}`;
  if (old === Infinity) return `${check}, so ${nid(to)} ${queue ? "joins the queue at" : "gets"} ${num(next)}`;
  return `${check}, so ${nid(to)}'s distance drops to ${num(next)}`;
}

function skipSentence(event: SkipEvent): string {
  const { from, to, weight = 0, reason, value, current } = event;
  if (reason === "settled") return `${arrow(from, to)}: ${nid(to)}'s distance is already final, so skip it`;
  const offer = value === undefined ? "going this way" : sum(value - weight, weight, value);
  return `${arrow(from, to)} costs ${num(weight)}: ${offer} is no better than ${num(current)}, so ${nid(to)} keeps ${num(current)}`;
}

function closestSentence(event: SettleEvent): string {
  const { node, value, ties = [], target, via } = event;
  if (target && via === undefined) return sameStartAndEnd(node);
  const choice = ties.length > 1
    ? `${names(ties)} tie for closest at ${num(value)}, so take ${nid(node)} and make its distance final`
    : `${nid(node)} is the closest node in the queue, at ${num(value)}, so its distance is final`;
  return target ? `${choice}; it is the destination, so the search stops` : choice;
}

const dijkstra: Voice = {
  event(event) {
    switch (event.type) {
      case "enqueue":
        if (event.group === 0) return startWithDistance(event.node, event.value);
        return `${nid(event.node)} joins the queue${event.value === undefined ? "" : ` at ${num(event.value)}`}`;
      case "relax": return relaxSentence(event);
      case "skip": return skipSentence(event);
      case "settle": return closestSentence(event);
      case "answer": return event.kind === "route" ? routeSentence(event, "The queue is empty") : "";
      default: return "";
    }
  },
};

/* ------------------------------------------------------------------- A* */

/**
 * A*'s voice reads each node's guess (h) from the run's `guess` event, so it is made for each run. Its
 * words follow Dijkstra's, with g for the distance so far and f = g + h for the order it takes nodes in.
 */
function aStar(events: readonly AlgorithmEvent[]): Voice {
  const guess = events.find((e) => e.type === "guess");
  const h = new Map(guess?.type === "guess" ? guess.guesses.map(({ node, value }) => [node, value]) : []);
  const f = (node: number, g: number) => `${sum(g, h.get(node) ?? 0, g + (h.get(node) ?? 0))}`;
  return {
    event(event) {
      switch (event.type) {
        case "guess": {
          const how = `Guess each node's remaining cost to ${nid(event.target)} (its h) from its straight-line distance, scaled down so no guess overshoots`;
          if (event.zero) {
            const { from, to, directed } = event.zero;
            const edge = directed ? arrow(from, to) : `${nid(from)} – ${nid(to)}`;
            return `${how}; ${edge} weighs 0, so the scale is 0, every guess is 0 and A* runs just like Dijkstra's`;
          }
          if (event.guesses.every(({ value }) => value === 0)) return `${how}; here every guess comes out 0, so A* runs just like Dijkstra's`;
          return how;
        }
        case "enqueue":
          return `Start at ${nid(event.node)} with g 0, so f = ${f(event.node, 0)}; every other node is unreached (∞) for now`;
        case "relax": {
          const { from, to, weight, old, next } = event;
          const check = `${arrow(from, to)} costs ${num(weight)}: ${sum(next - weight, weight, next)} beats ${num(old)}`;
          return old === Infinity
            ? `${check}, so ${nid(to)} joins the queue with g ${num(next)}, f = ${f(to, next)}`
            : `${check}, so ${nid(to)}'s g drops to ${num(next)}, f = ${f(to, next)}`;
        }
        case "skip": {
          const { from, to, weight = 0, reason, value, current } = event;
          if (reason === "settled") return `${arrow(from, to)}: ${nid(to)}'s g is already final, so skip it`;
          return `${arrow(from, to)} costs ${num(weight)}: ${sum((value ?? 0) - weight, weight, value ?? 0)} is no better than ${num(current)}, so ${nid(to)} keeps g ${num(current)}`;
        }
        case "settle": {
          const { node, value = 0, ties = [], target, via } = event;
          if (target && via === undefined) return sameStartAndEnd(node);
          const lowest = ties.length > 1
            ? `${names(ties)} tie for lowest f at ${num(value + (h.get(node) ?? 0))}, so take ${nid(node)}`
            : `${nid(node)} has the lowest f in the queue, ${f(node, value)}`;
          if (target) return `${lowest}; it is the destination, so the search stops`;
          return ties.length > 1 ? `${lowest} and make its g final` : `${lowest}, so take it; its g is final`;
        }
        case "answer": {
          if (event.kind !== "route") return "";
          const said = routeSentence(event, "The queue is empty");
          if (!event.fewer) return said;
          const { settled, dijkstra, atLeast } = event.fewer;
          return `${said}; A* settled ${settled} nodes, Dijkstra would settle ${atLeast ? "at least " : ""}${dijkstra}`;
        }
        default: return "";
      }
    },
  };
}

/* ------------------------------------------------------------- Bellman-Ford */

/**
 * The negative loop a Bellman-Ford run found, named: "B → C → B goes round at a total of −1, so
 * distances can keep dropping". One two-way edge walked there and back is said as that, as the graph's
 * facts do not count it as a cycle: "A – B weighs −3 both ways, so going back and forth keeps lowering
 * the cost". The app's refusal says it too.
 */
export function negativeLoop({ loop, twoWay }: NonNullable<RouteAnswer["negativeCycle"]>): string {
  if (twoWay) return `${nid(loop[0].from)} – ${nid(loop[0].to)} weighs ${num(loop[0].weight)} both ways, so going back and forth keeps lowering the cost`;
  const total = loop.reduce((t, e) => t + e.weight, 0);
  return `${route([...loop.map((e) => e.from), loop[0].from])} goes round at a total of ${num(total)}, so distances can keep dropping`;
}

/** Why Bellman-Ford stops at a negative loop: not that the destination has no shortest route (it may), but that no distance can be trusted. */
export const untrusted = "Bellman-Ford stops because its answers can't be trusted";

function negativeCycleSentence(event: RouteAnswer): string {
  const found = event.negativeCycle!;
  const { from, to, weight, value, current } = found;
  return `${arrow(from, to)} costs ${num(weight)}: ${sum(value - weight, weight, value)} still beats ${num(current)} after every round, as ${negativeLoop(found)}; ${untrusted}`;
}

/**
 * Skipped checks, said briefly (a round checks every edge, so a step can hold many):
 * "A → B and B → C are no better", "B → D starts from unreached B". Parallel edges are named once:
 * "two A → B edges and B → C are no better". More than three of a kind are counted instead of
 * named: "14 edges are no better".
 */
function briefSkips(skips: readonly SkipEvent[]): string {
  const still = skips.some((e) => e.check) ? "still " : "";
  const parts: string[] = [];
  for (const reason of new Set(skips.map((e) => e.reason))) {
    const these = skips.filter((e) => e.reason === reason);
    // How many edges join each pair, so parallel edges are named once.
    const pairs = new Map<string, number>();
    for (const e of these) pairs.set(arrow(e.from, e.to), (pairs.get(arrow(e.from, e.to)) ?? 0) + 1);
    const named = these.length > 3
      ? `${these.length} edges`
      : joinAnd([...pairs].map(([pair, n]) => (n === 1 ? pair : `${count(n)} ${pair} edges`)));
    const one = these.length === 1;
    const from = pairs.size === 1 ? `unreached ${nid(these[0].from)}` : "unreached nodes";
    parts.push(reason === "unreached"
      ? `${named} ${one ? "starts" : "start"} from ${from}`
      : `${named} ${one ? "is" : "are"} ${still}no better`);
  }
  return parts.join(", ");
}

/**
 * Skipped edges parallel to the one that improves, said right after it: "another A → B edge is no
 * better", "two more A → B edges are no better". Never "the other": an earlier step of the round
 * can hold more edges of the pair.
 */
function otherTwins(twins: readonly SkipEvent[]): string {
  if (twins.length === 0) return "";
  const still = twins.some((e) => e.check) ? "still " : "";
  const pair = arrow(twins[0].from, twins[0].to);
  return twins.length === 1
    ? `another ${pair} edge is ${still}no better`
    : `${count(twins.length)} more ${pair} edges are ${still}no better`;
}

const pairOf = ({ from, to }: { from: number; to: number }) => `${from}-${to}`;
const skipsIn = (events: readonly AlgorithmEvent[]) => events.filter((e): e is SkipEvent => e.type === "skip");

/**
 * Group 0 is the start, 1, 2, ... are the rounds, then the extra pass that looks for a negative cycle.
 * Each improvement is a step, labelled with its round; a round that improves nothing is one step.
 */
const bellmanFord: Voice = {
  event(event) {
    switch (event.type) {
      case "start": return startWithDistance(event.node, event.value);
      case "relax": return relaxSentence(event);
      case "answer":
        if (event.kind !== "route") return "";
        if (event.negativeCycle) return negativeCycleSentence(event);
        if (event.path?.length === 1) return `${nid(event.start)} is both the start and the destination, so the route is just ${nid(event.start)}, total distance 0`;
        return routeSentence(event, "Every round is done");
      default: return "";
    }
  },
  step(events) {
    const at = events.findIndex(changes);
    const change = events[at];
    if (!change) {
      const [first] = events;
      return first.type === "skip" && first.check
        ? "One more pass checks every edge again and nothing improves, so there is no negative cycle"
        : `Round ${first.group}: checking every edge improves nothing, so every distance is final and there is no negative cycle`;
    }
    // A pair is named once per step: edges parallel to the one that changes are "more" of the pair,
    // said right after it, and a pair skipped on both sides of the change is said where it is first skipped.
    const improving = change.type === "relax" ? pairOf(change)
      : change.type === "answer" && change.kind === "route" && change.negativeCycle ? pairOf(change.negativeCycle) : null;
    const before = skipsIn(events.slice(0, at));
    const after = skipsIn(events.slice(at + 1));
    const early = new Set(before.map(pairOf));
    const twins = [...before, ...after].filter((e) => pairOf(e) === improving);
    const first = [...before, ...after.filter((e) => early.has(pairOf(e)))].filter((e) => pairOf(e) !== improving);
    const rest = after.filter((e) => !early.has(pairOf(e)) && pairOf(e) !== improving);
    const said = [briefSkips(first), bellmanFord.event(change), otherTwins(twins), briefSkips(rest)].filter(Boolean).join("; ");
    if (change.type === "relax") return `Round ${change.group}: ${said}`;
    if (change.type === "answer" && change.kind === "route" && change.negativeCycle) return `One more pass: ${said}`;
    return said;
  },
};

/* ------------------------------------------------- queue and stack searches */

interface Frontier {
  /** "queue" or "stack" */
  name: string;
  /** Where a node waiting in it is. */
  inside: string;
  /** Where the next node is taken from. */
  front: string;
  /** What the start does at the beginning. */
  begins: string;
  /** What happens to a newly found node. */
  joins: string;
  /**
   * What happens to the node taken out: a breadth-first search marks nodes visited as they join the
   * queue, so it takes the node out to look at its edges; a depth-first search visits it now.
   */
  takes: (who: string) => string;
  /** What happens to a node found again while it waits (depth first only). */
  moves?: string;
  /** Pathfinding: name each new node's parent. */
  parents: boolean;
}

const queue = (parents: boolean): Frontier => ({
  name: "queue",
  inside: "in the queue",
  front: "at the front of the queue",
  begins: "it joins the queue",
  joins: "it joins the queue",
  takes: (who) => `take ${who} out`,
  parents,
});

const stack = (parents: boolean): Frontier => ({
  name: "stack",
  inside: "on the stack",
  front: "on top of the stack",
  begins: "it goes on the stack",
  joins: "push it onto the stack",
  takes: (who) => `visit ${who}`,
  moves: "move it to the top of the stack",
  parents,
});

const alreadyVisited = ({ from, to }: { from: number; to: number }) => `${arrow(from, to)}: ${nid(to)} is already visited, so skip it`;

function frontierVoice(frontier: Frontier): Voice {
  const visitSentence = ({ node, target, via, ties = [] }: SettleEvent) => {
    if (target && via === undefined) return sameStartAndEnd(node);
    // A node taken from among those that came from the same node, though another was next: any of them can be.
    if (via !== undefined && ties.length > 1 && ties[0] !== node) {
      const choice = `${names(ties)} came from ${nid(via)}, so ${ties.length === 2 ? "either" : "any of them"} can be ${frontier.front}`;
      return target
        ? `${choice}; take ${nid(node)}, and it is the destination, so the search stops`
        : `${choice}; ${frontier.takes(nid(node))}`;
    }
    if (target) return `${nid(node)} is ${frontier.front} and it is the destination, so the search stops`;
    return `${nid(node)} is ${frontier.front}, so ${frontier.takes("it")}`;
  };
  const foundSentence = ({ node, from, moved }: EnqueueEvent) => {
    if (from === undefined) return `Start at ${nid(node)}: ${frontier.begins}, and every other node is unvisited for now`;
    const parent = frontier.parents ? ` with ${nid(from)} as its parent` : "";
    if (moved) return `${arrow(from, node)}: ${nid(node)} is ${frontier.inside} but not visited yet, so ${frontier.moves}${parent}`;
    return `${arrow(from, node)}: ${nid(node)} is new, so ${frontier.joins}${parent}`;
  };
  return {
    event(event) {
      switch (event.type) {
        case "enqueue": return foundSentence(event);
        case "settle": return visitSentence(event);
        case "skip":
          return event.reason === "queued"
            ? `${arrow(event.from, event.to)}: ${nid(event.to)} is already ${frontier.inside}, so skip it`
            : alreadyVisited(event);
        // An edge to a visited node is classified as it is checked; a forward edge is said by the visit it leads to.
        case "classify": return event.kind === "forward" ? "" : alreadyVisited(event);
        case "finish": return finishSentence(event);
        case "answer": {
          const ended = `The ${frontier.name} is empty`;
          if (event.kind === "route") return routeSentence(event, ended);
          if (event.kind !== "order") return "";
          const unreached = event.unreached.length > 0 ? `; ${names(event.unreached)} cannot be reached from ${nid(event.start)}` : "";
          return `${ended}, so every node reachable from ${nid(event.start)} is visited, in the order ${event.order.map(nid).join(", ")}${unreached}`;
        }
        default: return "";
      }
    },
  };
}

/* --------------------------------------------------------- cycle detection */

/** The edge to a node already seen. The edge into an unvisited node is said by that node's visit. */
function classifySentence({ from, to, kind, loop, through }: ClassifyEvent): string {
  if (kind === "tree") return "";
  if (loop && through) {
    const back = [to, ...through].map(nid).join(" – ");
    const edges = through.length === 1 ? "an undirected edge, and walking back along it" : "undirected edges, and walking back along them";
    return `${arrow(from, to)}: ${nid(to)} is already done, but it was reached along ${edges}, ${back}, `
      + `leads to ${nid(through[through.length - 1])}, which is still in progress, so there is a cycle`;
  }
  if (loop) return `${arrow(from, to)} leads back to ${nid(to)}, which is still in progress, so there is a cycle`;
  return `${arrow(from, to)}: ${nid(to)} is already done, so skip it`;
}

const cycleDetection: Voice = {
  event(event) {
    switch (event.type) {
      case "start":
        return event.group === 0
          ? `Start at ${nid(event.node)}; every node is unvisited, and an edge back to a node still in progress means a cycle`
          : `Every node reached so far is done; ${nid(event.node)} is still unvisited, so start again from ${nid(event.node)}`;
      case "settle":
        return event.via === undefined
          ? `Visit ${nid(event.node)}, which is now in progress`
          : `${arrow(event.via, event.node)} leads to unvisited ${nid(event.node)}, so visit it; it is now in progress`;
      case "classify": return classifySentence(event);
      case "skip": return `${arrow(event.from, event.to)}: this is the edge ${nid(event.from)} came in on, so skip it`;
      case "finish": return finishSentence(event);
      case "answer":
        if (event.kind !== "cycle") return "";
        return event.cycle
          ? `Follow the edges round to read the cycle: ${route([...event.cycle, event.cycle[0]])}`
          : "Every node is done and no edge led back to a node in progress, so the graph has no cycle";
      default: return "";
    }
  },
};

/* ------------------------------------------------------------------ Prim's */

function cheapestSentence({ node, value, ties = [], via }: SettleEvent): string {
  if (via === undefined) return `${nid(node)} is the cheapest node in the queue, at ${num(value)}, so it joins the tree first`;
  const joins = `it joins the tree through ${nid(via)}`;
  return ties.length > 1
    ? `${names(ties)} tie for cheapest at ${num(value)}, so take ${nid(node)}; ${joins}`
    : `${nid(node)} is the cheapest node in the queue, at ${num(value)}, so ${joins}`;
}

const prims: Voice = {
  event(event) {
    switch (event.type) {
      case "enqueue":
        return `Start the tree at ${nid(event.node)}, at cost ${num(event.value)}; every other node is unreached (∞) for now`;
      case "settle": return cheapestSentence(event);
      case "relax": {
        const { from, to, weight, old, next } = event;
        const check = `${arrow(from, to)} costs ${num(weight)}, which beats ${num(old)}`;
        return old === Infinity ? `${check}, so ${nid(to)} joins the queue at ${num(next)}` : `${check}, so ${nid(to)}'s cost drops to ${num(next)}`;
      }
      case "skip":
        return event.reason === "settled"
          ? `${arrow(event.from, event.to)}: ${nid(event.to)} is already in the tree, so skip it`
          : `${arrow(event.from, event.to)} costs ${num(event.weight)}, which does not beat ${num(event.current)}, so ${nid(event.to)} keeps ${num(event.current)}`;
      case "answer": {
        if (event.kind !== "tree") return "";
        const unreached = event.unreached.length > 0
          ? `; ${names(event.unreached)} cannot be reached from ${nid(event.start)}, so the tree leaves ${event.unreached.length === 1 ? "it" : "them"} out`
          : "";
        if (event.edges.length === 0) return `The queue is empty, so the tree is just ${nid(event.start)}, total weight 0${unreached}`;
        // A long tree is counted, not named, as Kruskal's is (the graph shows it, the State tab lists it).
        const edges = event.edges.length > MOST_EDGES_NAMED
          ? `${event.edges.length} edges`
          : joinAnd(event.edges.map(({ from, to }) => `${nid(from)} – ${nid(to)}`));
        return `The queue is empty, so the tree is done: ${edges}, total weight ${num(event.total)}${unreached}`;
      }
      default: return "";
    }
  },
};

/* -------------------------------------------------------- topological sort */

/** How many edges, plainly: "1 edge", "2 edges". */
const edgeCount = (n: number) => `${n} ${n === 1 ? "edge" : "edges"}`;

function takeSentence({ node, ties = [] }: SettleEvent): string {
  if (ties.length <= 1) return `${nid(node)} is the only node ready, so take it and add it to the order`;
  const all = ties.length === 2 ? `${names(ties)} are both ready, so either` : `${names(ties)} are all ready, so any of them`;
  return `${all} can go next; take ${nid(node)} and add it to the order`;
}

const topologicalSort: Voice = {
  event(event) {
    switch (event.type) {
      case "count": return "Count the edges pointing into each node; a node with none left is ready to go in the order";
      case "enqueue": return `Nothing points into ${nid(event.node)}, so it is ready`;
      case "settle": return takeSentence(event);
      case "relax": {
        const { from, to, next } = event;
        const gone = `${arrow(from, to)} no longer counts`;
        return next === 0
          ? `${gone}, so nothing points into ${nid(to)} any more and it is ready`
          : `${gone}, so ${nid(to)} has ${edgeCount(next)} left pointing into it`;
      }
      case "answer": {
        if (event.kind !== "sort") return "";
        const { order, stuck } = event;
        if (stuck.length > 0) {
          const one = stuck.length === 1;
          return `The ready list is empty, but ${names(stuck)} still ${one ? "has" : "have"} edges pointing into ${one ? "it" : "them"}, so the graph has a cycle and there is no topological order`;
        }
        return `The ready list is empty and every node is in the order: ${order.map(nid).join(", ")}; every edge points forwards along it`;
      }
      default: return "";
    }
  },
};

/* ---------------------------------------------------------------- Kruskal's */

/** An edge as Kruskal's names it, the way the facts write a two-way edge: "A – B". */
const edgeName = ({ from, to }: { from: number; to: number }) => `${nid(from)} – ${nid(to)}`;

/** A group of nodes: "{A, B, D}"; a big one by its size, so a sentence stays short (the State tab lists it). */
const groupName = (ids: readonly number[]) => (ids.length > MOST_IN_GROUP ? `a group of ${ids.length}` : `{${ids.map(nid).join(", ")}}`);

/** Kruskal's sentences name at most this many tied edges, and Kruskal's and Prim's at most this many edges of the answer's tree; past that, they count them. */
const MOST_NAMED = 3;
const MOST_EDGES_NAMED = 5;
/** Kruskal's sentences name the nodes of a group of at most this many, and of a path through at most one more. */
const MOST_IN_GROUP = 4;

/** Kruskal's voice names tied edges by their place in the run's list, so it is made for each run. */
function kruskal(events: readonly AlgorithmEvent[]): Voice {
  const list = events.find((e) => e.type === "edges")?.edges ?? [];
  return {
    event(event) {
      switch (event.type) {
        case "edges":
          return event.edges.length === 0
            ? "This graph has no edges to sort"
            : "Sort the edges by weight, cheapest first; edges that cost the same go in name order";
        case "groups": return "Put each node in a group of its own; an edge joins the tree only when its ends are in two different groups";
        case "union": {
          const { tied = [], weight, groups: [a, b] } = event;
          const joins = `${groupName(a)} and ${groupName(b)}`;
          if (tied.length <= 1) return `${edgeName(event)} is next, at ${num(weight)}, and joins two groups, ${joins}, so add it to the tree`;
          // More than a few tied edges are counted, not named, so the sentence stays short (the State tab lists them).
          const all = tied.length > MOST_NAMED ? `${tied.length} edges` : joinAnd(tied.map((i) => edgeName(list[i])));
          const choice = tied.length === 2 ? `${all} both cost ${num(weight)} and each joins two groups, so either`
            : `${all} all cost ${num(weight)} and each joins two groups, so any of them`;
          return `${choice} can go next; add ${edgeName(event)}, which joins ${joins}`;
        }
        case "closes": {
          const { from, to, weight, path } = event;
          // A parallel edge's ends are joined by another edge between them; a long path is counted (the graph lights it).
          const joined = path.length === 2 ? `another ${edgeName(event)} edge`
            : path.length > MOST_IN_GROUP + 1 ? `a path of ${path.length - 1} tree edges` : path.map(nid).join(" – ");
          const why = from === to ? `both its ends are ${nid(from)}` : `${nid(from)} and ${nid(to)} are already in one group, joined by ${joined}`;
          return `${edgeName(event)} is next, at ${num(weight)}, but ${why}, so it would close a loop; skip it`;
        }
        case "answer": {
          if (event.kind !== "forest") return "";
          const { edges, total, pieces, alone } = event;
          // A long tree is counted, not named, so the sentence stays short (the graph shows it, the State tab lists it).
          const named = edges.length > MOST_EDGES_NAMED ? `${edges.length} edges` : joinAnd(edges.map(edgeName));
          if (pieces <= 1) {
            const tree = edges.length > 0 ? named : alone.length > 0 ? `just ${nid(alone[0])}` : "empty";
            return `Every edge has been looked at, so the tree is done: ${tree}, total weight ${num(total)}`;
          }
          // Each node no edge touches is a tree of its own.
          const lone = alone.length === 0 ? "" : alone.length === 1 ? `${nid(alone[0])} on its own` : `${names(alone)} each on their own`;
          const trees = edges.length === 0 ? lone : `${named}${lone && `, and ${lone}`}`;
          return `Every edge has been looked at; the graph is in ${pieces} pieces, so this is a forest of ${pieces} trees: ${trees}, total weight ${num(total)}`;
        }
        default: return "";
      }
    },
  };
}

/** Each algorithm's voice, by adapter id; a function makes a run's own voice. */
const voices: Record<string, Voice | ((events: readonly AlgorithmEvent[]) => Voice)> = {
  dijkstra,
  astar: aStar,
  "bellman-ford": bellmanFord,
  bfs: frontierVoice(queue(false)),
  "bfs-pathfinding": frontierVoice(queue(true)),
  dfs: frontierVoice(stack(false)),
  "dfs-pathfinding": frontierVoice(stack(true)),
  "cycle-detection": cycleDetection,
  prims,
  "topological-sort": topologicalSort,
  kruskal,
};

/** The pair an event's sentence starts with, for edges it names. */
function namedPair(event: AlgorithmEvent): string | null {
  if (event.type === "skip" || event.type === "relax" || event.type === "classify") return arrow(event.from, event.to);
  if (event.type === "enqueue" && event.from !== undefined) return arrow(event.from, event.node);
  return null;
}

/**
 * A sentence about one edge, said for several at once: "two A → B edges cost 9: 0 + 9 = 9 is no
 * better than 6" (the sum is no better, so that verb stays), "… cost 9, which do not beat 6".
 */
const plural = (text: string) => text
  .replace(/\bcosts\b/, "cost")
  .replace(/\bdoes not beat\b/, "do not beat")
  .replace(/\bskip it\b/, "skip them");

/**
 * A step's events said in order, joined with semicolons. Parallel edges are not named as if they
 * were one edge: the same check repeated is said once for all of them, with a plain count ("3 B → A
 * edges: A is already in the tree, so skip them"). A later sentence about the same pair names
 * "another" edge or "two more" edges (a step need not hold every edge of the pair, so it is never
 * "the other").
 */
function sayEvents(voice: Voice, step: readonly AlgorithmEvent[]): string {
  const said: Array<{ pair: string | null; text: string; count: number }> = [];
  for (const event of step) {
    const text = voice.event(event);
    if (!text) continue;
    const pair = namedPair(event);
    const same = pair === null ? undefined : said.find((s) => s.pair === pair && s.text === text);
    if (same) same.count += 1;
    else said.push({ pair, text, count: 1 });
  }
  return said.map(({ pair, text, count: n }, i) => {
    if (pair === null) return text;
    const named = said.findIndex((s) => s.pair === pair) < i;
    if (n === 1) return named ? text.replace(pair, `another ${pair} edge`) : text;
    return plural(text.replace(pair, `${count(n)}${named ? " more" : ""} ${pair} edges`));
  }).join("; ");
}

/** One message per step of the run (see `stepEnds`), in the voice of the algorithm with this id. */
export function narrate(events: readonly AlgorithmEvent[], algorithm: string): string[] {
  const found = voices[algorithm];
  if (!found) throw new Error(`No narration for algorithm "${algorithm}"`);
  const voice = typeof found === "function" ? found(events) : found;
  let start = 0;
  return stepEnds(events).map((end) => {
    const step = events.slice(start, end);
    start = end;
    const said = voice.step?.(step) ?? sayEvents(voice, step);
    // A step can open with a merged sentence ("two B → A edges: …"); every message starts with a capital.
    return said.charAt(0).toUpperCase() + said.slice(1);
  });
}

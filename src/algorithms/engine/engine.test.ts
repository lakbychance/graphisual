/**
 * The event engine's checks (see the harness's TESTING.md): oracle, rule, scrub and steering checks
 * on the seeded random suite, and the golden narration file per algorithm. The golden files also
 * record the message the app shows when it will not play a run, the runs the landing pages'
 * experiments make claims about (built from the pages' own graphs), and a few steered runs.
 */
import { describe, it, expect } from "vitest";
import dijkstraAdapter from "../adapters/dijkstra";
import aStarAdapter from "../adapters/astar";
import bellmanFordAdapter from "../adapters/bellmanFord";
import bfsAdapter from "../adapters/bfs";
import dfsAdapter from "../adapters/dfs";
import bfsPathfindingAdapter from "../adapters/bfs-pathfinding";
import dfsPathfindingAdapter from "../adapters/dfs-pathfinding";
import cycleDetectionAdapter from "../adapters/cycleDetection";
import primsAdapter from "../adapters/prims";
import topologicalSortAdapter from "../adapters/topologicalSort";
import kruskalAdapter from "../adapters/kruskal";
import type { AlgorithmAdapter, AlgorithmInput, EdgeInfo } from "../types";
import * as landing from "@/landing/live/configs";
import { COMPACT, pageGraph, WEIGHTED_EDGES } from "@/landing/live/shared";
import type { LabGraph, LiveConfig } from "@/landing/live/types";
import { generateAStarGraph, generateCycleWithDeadEnd, generateWeighted, type GeneratedGraph } from "@/utils/graph/graphGenerator";
import { linkPoints } from "@/utils/graph/graphLink";
import { buildRun, nodeInfo } from "@/utils/visualization/buildRun";
import { FRESH_ALGORITHMS, freshGraph } from "@/utils/visualization/freshGraph";
import { turnFrom } from "@/utils/visualization/runIt";
import { createRun, runMarksAt, storageAt, traceAt } from "@/utils/visualization/runView";
import {
  accepted, applyEvent, asks, CATALOGUE, changes, choiceName, clue, edgeQuestion, edgeQuestions, edgeReply, emptyFrame, familyOf, frameAt, GAP, hint,
  misconception, MOST, narrate, narrateParts, picksEdges, question, stepEnds, steer, turnSentence, type AlgorithmEvent, type AnswerEvent, type ChoicePolicy, type DecideEvent, type Frame,
} from ".";
import { nid } from "../traceHelpers";
import { graphFacts, unmetNeed } from "../facts";
import {
  asDag, asUndirected, largeGraph, random, randomGraphs, withNegativeWeights, withoutZeroWeights, withPositions, type RandomGraph,
} from "./__tests__/randomGraphs";
import {
  bruteForceDistances, hasCycle, hasReachableNegativeCycle, hopCounts, isTopologicalOrder, kruskalWeight, primForest, reachable,
} from "./__tests__/oracles";
import {
  addsLightestCrossingEdge, aStarIsTruthful, bfsDepthNeverDecreases, decisionsAreHonest, dfsTimesNest, doneStaysDone, edgeClassesMatchTimes, groupsOnlyIncrease, oneChangePerStep,
  kahnReadyIsExact, keyMomentsMatchEvents, kruskalGroupsAreTrue, pointsAtPseudocode, parentLinksFormTree, partsNameTheSentence, relaxOnlyLowers, settlesOnceInOrder, storageLightsTheStep, type Rule,
} from "./__tests__/rules";

const suite = [...randomGraphs(200), largeGraph()];
/** Prim's refuses directed edges, so it runs on the suite made undirected. */
const undirectedSuite = suite.map(asUndirected);
/** Bellman-Ford also runs where some weights are negative. */
const signedSuite = [...suite, ...suite.map(withNegativeWeights)];
/** Topological sort refuses any graph but a DAG, so it runs on the suite made one. */
const dagSuite = suite.map(asDag);
/**
 * A* reads the layout, so it runs on the suite with every node placed; and again with no edge at 0,
 * as one zero-weight edge makes every guess 0 (it then runs like Dijkstra's).
 */
const aStarSuite = [...suite.map(withPositions), ...suite.map(withPositions).map(withoutZeroWeights)];
/** Kruskal's refuses directed edges too; negative weights are fine, so it runs on those as well. */
const kruskalSuite = [...undirectedSuite, ...undirectedSuite.map(withNegativeWeights)];

/** Algorithms on the event engine, with the graphs they run on and the rules their event streams obey. */
const ported: Array<{ adapter: AlgorithmAdapter; graphs: RandomGraph[]; rules: Record<string, Rule> }> = [
  { adapter: dijkstraAdapter, graphs: suite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, relaxOnlyLowers, settlesOnceInOrder } },
  { adapter: aStarAdapter, graphs: aStarSuite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, relaxOnlyLowers, aStarIsTruthful } },
  { adapter: bellmanFordAdapter, graphs: signedSuite, rules: { pointsAtPseudocode, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, relaxOnlyLowers } },
  { adapter: bfsAdapter, graphs: suite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, bfsDepthNeverDecreases } },
  { adapter: bfsPathfindingAdapter, graphs: suite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, bfsDepthNeverDecreases } },
  { adapter: dfsAdapter, graphs: suite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, dfsTimesNest, edgeClassesMatchTimes, doneStaysDone } },
  { adapter: dfsPathfindingAdapter, graphs: suite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, dfsTimesNest, edgeClassesMatchTimes, doneStaysDone } },
  { adapter: cycleDetectionAdapter, graphs: suite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, dfsTimesNest, edgeClassesMatchTimes, doneStaysDone } },
  { adapter: primsAdapter, graphs: undirectedSuite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, relaxOnlyLowers, addsLightestCrossingEdge } },
  { adapter: topologicalSortAdapter, graphs: dagSuite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, relaxOnlyLowers, settlesOnceInOrder, kahnReadyIsExact } },
  { adapter: kruskalAdapter, graphs: kruskalSuite, rules: { pointsAtPseudocode, decisionsAreHonest, keyMomentsMatchEvents, groupsOnlyIncrease, oneChangePerStep, parentLinksFormTree, storageLightsTheStep, partsNameTheSentence, kruskalGroupsAreTrue } },
];

const eventsOf = (adapter: AlgorithmAdapter, input: AlgorithmInput) => adapter.events(input);

function answerOf<K extends AnswerEvent["kind"]>(events: AlgorithmEvent[], kind: K) {
  return events.find((e): e is Extract<AnswerEvent, { kind: K }> => e.type === "answer" && e.kind === kind);
}

const settledIn = (events: AlgorithmEvent[]) => events.flatMap((e) => (e.type === "settle" ? [e.node] : []));

/** Checks the route runs from start to end along real edges; returns its weight (cheapest edge per hop). */
function expectRealRoute(at: string, input: AlgorithmInput, path: number[]): number {
  expect([path[0], path[path.length - 1]], `${at}: route ends`).toEqual([input.startNodeId, input.endNodeId]);
  expect(new Set(path).size, `${at}: route repeats no node`).toBe(path.length);
  let total = 0;
  for (let i = 1; i < path.length; i++) {
    const weights = (input.adjacencyList.get(path[i - 1]) ?? []).filter((e) => e.to === path[i]).map((e) => e.weight);
    expect(weights.length, `${at}: edge ${path[i - 1]}→${path[i]} exists`).toBeGreaterThan(0);
    total += Math.min(...weights);
  }
  return total;
}

/**
 * Each algorithm's oracle: checks a run's events against a simple reference on the same graph.
 * `at` names the run in failure messages. The oracle checks run them on the default runs, the
 * steering checks on steered ones.
 */
type Oracle = (at: string, input: AlgorithmInput, events: AlgorithmEvent[]) => void;

/**
 * The nodes in name order (D66): by label, or by number for a node without one, read as people read
 * them: runs of digits compare as numbers and come before letters ("2" before "10" before "A", "B2"
 * before "B10"); two nodes with one name keep their numbers' order.
 */
function byName(input: AlgorithmInput): number[] {
  const parts = (name: string) => name.match(/\d+|\D+/g) ?? [];
  const compare = (a: string, b: string) => {
    const [x, y] = [parts(a), parts(b)];
    for (let i = 0; i < Math.min(x.length, y.length); i++) {
      const [p, q] = [x[i], y[i]];
      const [pd, qd] = [/^\d/.test(p), /^\d/.test(q)];
      if (pd && qd && Number(p) !== Number(q)) return Number(p) - Number(q);
      if (pd !== qd) return pd ? -1 : 1;
      if (!pd && p !== q) return p < q ? -1 : 1;
    }
    return x.length - y.length;
  };
  const name = (n: { id: number; label?: string }) => n.label || String(n.id);
  return [...input.nodes].sort((a, b) => compare(name(a), name(b)) || a.id - b.id).map((n) => n.id);
}

/** BFS and DFS visit exactly the nodes reachable from the start, each once. */
const traversalOracle: Oracle = (at, input, events) => {
  const visited = settledIn(events);
  const expected = reachable(input, input.startNodeId);
  expect(new Set(visited), `${at}: visited`).toEqual(expected);
  expect(visited.length, `${at}: each once`).toBe(expected.size);
  const answer = answerOf(events, "order");
  expect(answer?.order, `${at}: answer order`).toEqual(visited);
  expect(answer?.unreached, `${at}: unreached`).toEqual(byName(input).filter((id) => !expected.has(id)));
};

const oracles: Record<string, Oracle> = {
  dijkstra(at, input, events) {
    const best = bruteForceDistances(input);
    const end = input.endNodeId!;
    const answer = answerOf(events, "route");
    for (const e of events) {
      if (e.type === "settle") expect(e.value, `${at}: distance of ${e.node}`).toBe(best.get(e.node));
    }
    if (!best.has(end)) {
      expect(answer?.path, `${at}: no route exists`).toBeNull();
      return;
    }
    expect(answer?.cost, `${at}: route cost`).toBe(best.get(end));
    expect(expectRealRoute(at, input, answer?.path ?? []), `${at}: route weight`).toBe(best.get(end));
  },

  /**
   * A*'s route costs what the cheapest route does, along real edges; every node it settled had
   * f = g + h no more than that cost; and when it says Dijkstra's would settle more nodes, Dijkstra's
   * does (at least that many when its ties decide), and when it says nothing, Dijkstra's settles no more.
   */
  astar(at, input, events) {
    const best = bruteForceDistances(input);
    const end = input.endNodeId!;
    const answer = answerOf(events, "route");
    if (!best.has(end)) {
      expect(answer?.path, `${at}: no route exists`).toBeNull();
      return;
    }
    const cost = best.get(end)!;
    expect(answer?.cost, `${at}: route cost`).toBe(cost);
    expect(expectRealRoute(at, input, answer?.path ?? []), `${at}: route weight`).toBe(cost);
    const guess = events.find((e) => e.type === "guess");
    const h = new Map(guess?.type === "guess" ? guess.guesses.map(({ node, value }) => [node, value]) : []);
    const settled = events.filter((e) => e.type === "settle");
    for (const e of settled) expect(e.value! + h.get(e.node)!, `${at}: f of ${e.node}`).toBeLessThanOrEqual(cost);
    const closer = [...best].filter(([id, d]) => id !== end && d < cost).length + 1;
    const dijkstra = settledIn(dijkstraAdapter.events(input)).length;
    if (answer?.fewer) {
      expect(answer.fewer.settled, `${at}: A* settled`).toBe(settled.length);
      expect(answer.fewer.dijkstra, `${at}: Dijkstra's settles`).toBe(closer);
      expect(answer.fewer.settled, `${at}: fewer`).toBeLessThan(closer);
      if (answer.fewer.atLeast) expect(dijkstra, `${at}: Dijkstra's settles at least`).toBeGreaterThanOrEqual(closer);
      else expect(dijkstra, `${at}: Dijkstra's settles exactly`).toBe(closer);
    } else {
      expect(settled.length, `${at}: no fewer than Dijkstra's`).toBeGreaterThanOrEqual(closer);
    }
  },

  /**
   * Bellman-Ford, the start being the destination too: it stops exactly when a negative cycle can be
   * reached from the start, and its refusal names a loop that is real (edges of those weights, each
   * starting where the one before ends, back round to the first), weighs less than 0 and can be
   * reached; one two-way edge walked there and back is said as that. Otherwise the app refuses
   * exactly when there is no route, and the route is a cheapest one.
   */
  "bellman-ford"(at, input, events) {
    const answer = answerOf(events, "route");
    const end = input.endNodeId!;
    const refusal = bellmanFordAdapter.refusal?.(events, input);
    const negativeCycle = hasReachableNegativeCycle(input);
    expect(answer?.negativeCycle !== undefined, `${at}: negative cycle`).toBe(negativeCycle);
    if (negativeCycle) {
      const { loop, twoWay } = answer!.negativeCycle!;
      expect(answer?.path, `${at}: no route given`).toBeNull();
      loop.forEach(({ from, to, weight }, i) => {
        expect(loop[(i + 1) % loop.length].from, `${at}: the loop joins up at ${to}`).toBe(to);
        const real = (input.adjacencyList.get(from) ?? []).some((e) => e.to === to && e.weight === weight);
        expect(real, `${at}: loop edge ${from}→${to} weighs ${weight}`).toBe(true);
      });
      expect(loop.reduce((total, e) => total + e.weight, 0), `${at}: the loop is negative`).toBeLessThan(0);
      expect(reachable(input, input.startNodeId).has(loop[0].from), `${at}: the loop can be reached`).toBe(true);
      const [a, b] = loop;
      const oneEdge = loop.length === 2 && a.weight === b.weight
        && (input.adjacencyList.get(a.from) ?? []).some((e) => e.to === a.to && e.weight === a.weight && e.type === "undirected");
      expect(twoWay === true, `${at}: one two-way edge there and back`).toBe(oneEdge);
      // The refusal names the loop's nodes in order (once for a two-way edge), and only them.
      const named = [...(refusal ?? "").matchAll(/\{n:(\d+)\}/g)].map((m) => Number(m[1]));
      expect(named, `${at}: the refusal names the loop`).toEqual(oneEdge ? [a.from, a.to] : [...loop.map((e) => e.from), loop[0].from]);
      // The canvas lights the loop the refusal names, and only it: its nodes, and the edge from each to the next.
      const ring = oneEdge ? [a.from, a.to, a.from] : named;
      expect(bellmanFordAdapter.refusalEvidence?.(events), `${at}: the named loop is lit`).toEqual({
        nodes: ring.slice(0, -1),
        edges: ring.slice(0, -1).map((from, i) => ({ from, to: ring[i + 1] })),
      });
      return;
    }
    expect(bellmanFordAdapter.refusalEvidence?.(events), `${at}: nothing lit without a negative loop`).toBeUndefined();
    const best = bruteForceDistances(input);
    expect(refusal === undefined, `${at}: refuses exactly when there is no route`).toBe(best.has(end));
    if (!best.has(end)) {
      expect(answer?.path, `${at}: no route exists`).toBeNull();
      return;
    }
    expect(answer?.cost, `${at}: route cost`).toBe(best.get(end));
    expect(expectRealRoute(at, input, answer?.path ?? []), `${at}: route weight`).toBe(best.get(end));
  },

  bfs: traversalOracle,
  dfs: traversalOracle,

  "bfs-pathfinding"(at, input, events) {
    const answer = answerOf(events, "route");
    const hops = hopCounts(input).get(input.endNodeId!);
    if (hops === undefined) {
      expect(answer?.path, `${at}: no route exists`).toBeNull();
      return;
    }
    const path = answer?.path ?? [];
    expectRealRoute(at, input, path);
    expect(path.length - 1, `${at}: edges on the route`).toBe(hops);
  },

  "dfs-pathfinding"(at, input, events) {
    const answer = answerOf(events, "route");
    if (!reachable(input, input.startNodeId).has(input.endNodeId!)) {
      expect(answer?.path, `${at}: no route exists`).toBeNull();
      return;
    }
    expect(answer?.path, `${at}: a route exists`).not.toBeNull();
    expectRealRoute(at, input, answer?.path ?? []);
  },

  "cycle-detection"(at, input, events) {
    const cycle = answerOf(events, "cycle")?.cycle ?? null;
    expect(cycle !== null, `${at}: cycle found`).toBe(hasCycle(input));
    if (!cycle) return;
    // A real cycle (see `hasCycle`): distinct nodes, each joined to the next by an edge that may be
    // walked that way, and two nodes joined by more than the one undirected edge.
    expect(new Set(cycle).size, `${at}: no node twice in ${cycle.join(", ")}`).toBe(cycle.length);
    const ways = (from: number, to: number) => (input.adjacencyList.get(from) ?? []).filter((e) => e.to === to);
    cycle.forEach((from, i) => {
      const to = cycle[(i + 1) % cycle.length];
      expect(ways(from, to).length > 0, `${at}: edge ${from}→${to} exists`).toBe(true);
    });
    if (cycle.length === 2) {
      const [a, b] = cycle;
      expect([...ways(a, b), ...ways(b, a)].some((e) => e.type === "directed"), `${at}: ${a} and ${b} joined by a directed edge`).toBe(true);
    }
  },

  prims(at, input, events) {
    const answer = answerOf(events, "tree");
    const part = reachable(input, input.startNodeId);
    expect(answer?.total, `${at}: tree weight`).toBe(kruskalWeight(input));
    expect(answer?.edges.length, `${at}: tree edges`).toBe(part.size - 1);
    for (const { from, to, weight } of answer?.edges ?? []) {
      const real = (input.adjacencyList.get(from) ?? []).some((e) => e.to === to && e.weight === weight);
      expect(real, `${at}: edge ${from}–${to} weighs ${weight}`).toBe(true);
    }
    expect(answer?.unreached, `${at}: left out`).toEqual(byName(input).filter((id) => !part.has(id)));
    // A long tree is counted in the answer's sentence, as Kruskal's is: the count and the total it says are the tree's.
    const counted = narrate(events, "prims").at(-1)?.match(/the tree is done: (\d+) edges, total weight (−?\d+)/);
    expect(counted != null, `${at}: a tree of ${part.size - 1} edges is counted`).toBe(part.size - 1 > 5);
    if (counted) {
      expect(Number(counted[1]), `${at}: edges counted`).toBe(part.size - 1);
      expect(Number(counted[2].replace("−", "-")), `${at}: total said`).toBe(kruskalWeight(input));
    }
  },

  "topological-sort"(at, input, events) {
    const answer = answerOf(events, "sort");
    expect(answer?.stuck, `${at}: nothing left out of a DAG`).toEqual([]);
    expect(isTopologicalOrder(input, answer?.order ?? []), `${at}: ${answer?.order.join(", ")} is a topological order`).toBe(true);
    expect(answer?.order, `${at}: the order is the nodes as placed`).toEqual(settledIn(events));
  },

  kruskal(at, input, events) {
    const answer = answerOf(events, "forest");
    const { weight, pieces } = primForest(input);
    expect(answer?.total, `${at}: forest weight`).toBe(weight);
    expect(answer?.pieces, `${at}: pieces`).toBe(pieces);
    const ids = new Set([...input.nodes.map((n) => n.id), ...input.adjacencyList.keys()]);
    // Real edges, and no loop: each joins two trees of the forest so far, so it spans each piece with one fewer edge than its nodes.
    const leader = new Map([...ids].map((id) => [id, id]));
    const find = (id: number): number => (leader.get(id) === id ? id : find(leader.get(id)!));
    for (const { from, to, weight: w } of answer?.edges ?? []) {
      const real = (input.adjacencyList.get(from) ?? []).some((e) => e.to === to && e.weight === w);
      expect(real, `${at}: edge ${from}–${to} weighs ${w}`).toBe(true);
      expect(find(from) !== find(to), `${at}: ${from}–${to} closes no loop`).toBe(true);
      leader.set(find(from), find(to));
    }
    expect(answer?.edges.length, `${at}: one tree per piece`).toBe(ids.size - pieces);
  },
};

/** Runs an adapter's oracle on its default run of every graph. */
function oracleCheck(adapter: AlgorithmAdapter, graphs: RandomGraph[]) {
  for (const { seed, input } of graphs) oracles[adapter.metadata.id](`seed ${seed}`, input, eventsOf(adapter, input));
}

describe("oracle check", () => {
  it("Dijkstra's distances and route match brute-force shortest paths", () => oracleCheck(dijkstraAdapter, suite));

  it("A*'s route matches brute-force shortest paths, every node it settles has f no more than the route's cost, and its count against Dijkstra's is true", () =>
    oracleCheck(aStarAdapter, aStarSuite));

  it("Bellman-Ford's route matches brute-force shortest paths, even from a start that is the destination, and it refuses at a negative cycle exactly when one is reachable, naming a real reachable loop below 0", () =>
    oracleCheck(bellmanFordAdapter, signedSuite));

  for (const adapter of [bfsAdapter, dfsAdapter]) {
    it(`${adapter.metadata.name} visits exactly the nodes reachable from the start, each once`, () => oracleCheck(adapter, suite));
  }

  it("BFS pathfinding's route has the fewest possible edges", () => oracleCheck(bfsPathfindingAdapter, suite));

  it("DFS pathfinding finds a real route exactly when one exists", () => oracleCheck(dfsPathfindingAdapter, suite));

  it("Cycle detection finds a real cycle exactly when one exists, directed, undirected or mixed", () => oracleCheck(cycleDetectionAdapter, suite));

  it("Prim's tree weighs the same as Kruskal's minimum spanning tree of the start's part of the graph", () =>
    oracleCheck(primsAdapter, undirectedSuite));

  it("Topological sort puts every node of a DAG in an order where every edge points forwards", () => oracleCheck(topologicalSortAdapter, dagSuite));

  it("Kruskal's forest weighs the same as Prim's minimum spanning forest, spans each piece and closes no loop", () => oracleCheck(kruskalAdapter, kruskalSuite));
});

/* ---------------------------------------------------------- steered runs */

/**
 * The steering checks' time limit per test. They run in a few seconds, but share the machine with
 * whatever else is running (a browser, the build): the longer limit guards against flakes under
 * load, not against slowness.
 */
const STEERING = { timeout: 20_000 };

/** The node a run took at each of its decisions, in order. */
const picksOf = (events: readonly AlgorithmEvent[]) => events.flatMap((e) => (e.type === "decide" ? [e.node] : []));

/** A policy that makes the picks given, then picks at random among the valid options. */
function pickThenRandom(picks: readonly number[], rand: () => number): ChoicePolicy {
  let at = 0;
  return ({ options }) => {
    const pick = at < picks.length ? picks[at] : options[Math.floor(rand() * options.length)];
    at += 1;
    return pick;
  };
}

/** Every pick a learner can make at a decision, made on `frame`: a node of the graph, or in Kruskal's an edge of its list (by its place). */
const choicesOf = (algorithmId: string, input: AlgorithmInput, frame: Frame) =>
  picksEdges(algorithmId) ? frame.edgeList.map((_, i) => i) : input.nodes.map((n) => n.id);

/** Bellman-Ford makes no choices: it checks the edges in one fixed order every round. */
const steerable = ported.filter(({ adapter }) => adapter.metadata.id !== "bellman-ford");

describe("steering check", STEERING, () => {
  for (const { adapter, graphs, rules } of steerable) {
    const { id, name } = adapter.metadata;
    const context = (input: AlgorithmInput) => ({ algorithmId: id, pseudocode: adapter.pseudocode, input });

    it(`${name}: taking any other valid option at any decision, then random valid ones, still matches the oracle and obeys every rule`, () => {
      for (const { seed, input } of graphs) {
        const rand = random(seed);
        const base = eventsOf(adapter, input);
        const picks = picksOf(base);
        base.filter((e): e is DecideEvent => e.type === "decide").forEach((decision, k) => {
          for (const option of decision.options.filter((o) => o !== decision.node)) {
            const at = `seed ${seed}, ${option} at decision ${k}`;
            const events = adapter.events(input, pickThenRandom([...picks.slice(0, k), option], rand));
            expect(picksOf(events)[k], `${at}: followed`).toBe(option);
            oracles[id](at, input, events);
            for (const [rule, check] of Object.entries(rules)) expect(check(events, context(input)), `${at}: ${rule}`).toBeNull();
          }
        });
      }
    });

    it(`${name}: a pick that is not a valid option is rejected with the decision it was made at, and the run goes on as if it had not been made`, () => {
      for (const { seed, input } of graphs) {
        const run = (choose: ChoicePolicy) => adapter.events(input, choose);
        const valid = run(pickThenRandom([], random(seed)));
        const picks = picksOf(valid);
        expect(steer(run, picks), `seed ${seed}: valid picks`).toEqual({ events: valid, followed: picks.length, rejected: null });
        valid.forEach((decision, event) => {
          if (decision.type !== "decide") return;
          const k = picksOf(valid.slice(0, event)).length;
          // A node of the graph that is not an option, or else no node at all.
          const wrong = input.nodes.map((n) => n.id).find((n) => !decision.options.includes(n)) ?? -1;
          const steered = steer(run, [...picks.slice(0, k), wrong, ...picks.slice(k + 1)]);
          // The run as if the wrong pick had not been made: the same up to the decision, which takes its first option.
          const expected = steer(run, picks.slice(0, k)).events;
          expect(expected[event], `seed ${seed}: decision ${k}`).toMatchObject({ type: "decide", options: decision.options, node: decision.options[0] });
          expect(steered, `seed ${seed}: ${wrong} at decision ${k}`).toEqual({
            events: expected,
            followed: k,
            rejected: { choice: wrong, decision: k, event, decide: expected[event] },
          });
        });
      }
    });

    it(`${name}: every pick that is not valid, at every decision, is named for a misconception from its catalogue (never the fallback), and the run waits for the learner at every decision with more than one valid option or a way on that closes the loop`, () => {
      const family = familyOf(id)!;
      for (const { seed, input } of graphs) {
        const run = (choose: ChoicePolicy) => adapter.events(input, choose);
        const base = run(pickThenRandom([], random(seed)));
        const picks = picksOf(base);
        base.forEach((decision, event) => {
          if (decision.type !== "decide") return;
          const k = picksOf(base.slice(0, event)).length;
          // A choice of several, or a way on that closes cycle detection's loop, is always the learner's to make.
          const closesLoop = id === "cycle-detection" && decision.kind === "next" && decision.options.some((o) => frameAt(base, event).settled.includes(o));
          if (decision.options.length > 1 || closesLoop) expect(asks(id, base, event, input.adjacencyList), `seed ${seed}: decision ${k} asked`).toBe(true);
          const seen = frameAt(base, event);
          for (const wrong of choicesOf(id, input, seen).filter((n) => !decision.options.includes(n))) {
            const { events, rejected } = steer(run, [...picks.slice(0, k), wrong]);
            const at = `seed ${seed}: ${wrong} at decision ${k}`;
            expect(rejected, at).not.toBeNull();
            const named = misconception(id, events, rejected!, input.adjacencyList);
            expect(CATALOGUE[family] as readonly string[], at).toContain(named.kind);
            expect(named.kind, at).not.toBe("other");
            expect(named.text, `${at}: names the pick`).toContain(choiceName(id, seen, wrong));
          }
        });
      }
    });

  }

  it("Cycle detection: steering reaches exactly the runs that some order of the edge lists and of the restarts gives, and each finds a cycle exactly when one exists", () => {
    let checked = 0;
    for (const graph of suite) {
      const inputs = orderings(graph.input);
      if (!inputs) continue;
      checked += 1;
      const ordered = new Set(inputs.map((input, i) => {
        const events = cycleDetectionAdapter.events(input);
        oracles["cycle-detection"](`seed ${graph.seed}, order ${i}`, input, events);
        return changesOf(events);
      }));
      const steered = everySteeredRun((choose) => cycleDetectionAdapter.events(graph.input, choose));
      expect(steered, `seed ${graph.seed}`).toEqual(ordered);
    }
    expect(checked, "graphs small enough to try every order").toBeGreaterThan(50);
  });
});

/**
 * A small graph with lettered nodes (A is id 1, B id 2, ...): edges "A-B:4" (undirected) or "A>B:4"
 * (directed), weight 1 when left out, in the order given.
 */
function named(spec: string, start: string, end?: string) {
  const id = (name: string) => name.charCodeAt(0) - 64;
  const adjacencyList = new Map<number, EdgeInfo[]>();
  const add = (name: string) => {
    if (!adjacencyList.has(id(name))) adjacencyList.set(id(name), []);
  };
  for (const edge of spec.split(/\s+/).filter(Boolean)) {
    const [, from, kind, to, w] = /^(\w)([->])(\w)(?::(\d+))?$/.exec(edge)!;
    add(from);
    add(to);
    const weight = Number(w ?? 1);
    const type = kind === "-" ? "undirected" : "directed";
    adjacencyList.get(id(from))!.push({ from: id(from), to: id(to), weight, type });
    if (type === "undirected") adjacencyList.get(id(to))!.push({ from: id(to), to: id(from), weight, type });
  }
  for (const name of [start, end]) if (name) add(name);
  const input: AlgorithmInput = {
    adjacencyList, nodes: [...adjacencyList.keys()].map((n) => ({ id: n })), startNodeId: id(start), endNodeId: end ? id(end) : undefined,
  };
  return { input, id, label: (n: number) => String.fromCharCode(64 + n) };
}

/** Steers `adapter` on the lettered graph through `picks` (one per decision, forced ones included; the last one wrong) and names the wrong one. */
function missed(adapter: AlgorithmAdapter, graph: ReturnType<typeof named>, picks: string) {
  const { events, rejected } = steer((choose) => adapter.events(graph.input, choose), picks.split(" ").map(graph.id));
  expect(rejected?.decision, `${picks}: rejected at the last pick`).toBe(picks.split(" ").length - 1);
  return misconception(adapter.metadata.id, events, rejected!, graph.input.adjacencyList, graph.label);
}

/**
 * Steers Kruskal's on the lettered graph through `picks`, edges named "A-B" (one per decision, forced
 * ones included; the last one wrong), and names the wrong one.
 */
function missedEdge(graph: ReturnType<typeof named>, picks: string) {
  const run = (choose: ChoicePolicy) => kruskalAdapter.events(graph.input, choose);
  const { edgeList } = frameAt(run(firstOptionOf), 1);
  const place = (name: string) => {
    const [a, b] = name.split("-").map(graph.id);
    return edgeList.findIndex((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
  };
  const { events, rejected } = steer(run, picks.split(" ").map(place));
  expect(rejected?.decision, `${picks}: rejected at the last pick`).toBe(picks.split(" ").length - 1);
  return misconception("kruskal", events, rejected!, graph.input.adjacencyList, graph.label);
}

const firstOptionOf: ChoicePolicy = ({ options }) => options[0];

/** The lettered graph with its nodes placed, as "A0,100 B0,200 …" (for A*, whose guesses read the layout). */
function placed(graph: ReturnType<typeof named>, spots: string) {
  const at = new Map(spots.split(" ").map((s) => {
    const [, name, x, y] = /^(\w)(-?\d+),(-?\d+)$/.exec(s)!;
    return [graph.id(name), { x: Number(x), y: Number(y) }] as const;
  }));
  return { ...graph, input: { ...graph.input, nodes: graph.input.nodes.map((n) => ({ ...n, ...at.get(n.id) })) } };
}

/** The graph A* opens with (`generateAStarGraph`), lettered A to G (ids 1 to 7), placed as the app places it. */
function aStarGraph() {
  const { nodes, edges } = generateAStarGraph();
  const adjacencyList = new Map<number, EdgeInfo[]>([...edges].map(([id, list]) => [id, list.map((e): EdgeInfo => ({ from: e.from, to: e.to, weight: e.weight, type: "undirected" }))]));
  const input: AlgorithmInput = { adjacencyList, nodes: nodeInfo(nodes), startNodeId: 1, endNodeId: 7 };
  return { input, id: (name: string) => name.charCodeAt(0) - 64, label: (n: number) => String.fromCharCode(64 + n) };
}

describe("steering check: the misconception catalogue", STEERING, () => {
  const route = named("A-B:4 A-C:2 C-B:1 B-D:5 C-E:9 D-E:2 D-F:3 E-F:6", "A", "F");

  it("Dijkstra's: an already-final node, an unreached one, a neighbour of the node just taken, the shortest last edge, and label order", () => {
    expect(missed(dijkstraAdapter, route, "A C A").kind).toBe("final");
    expect(missed(dijkstraAdapter, route, "A D").kind).toBe("unreached");
    expect(missed(dijkstraAdapter, route, "A B")).toEqual({
      kind: "label-order", text: `${nid(2)} comes first by name, but Dijkstra goes by distance — ${nid(3)} is at 2, ${nid(2)} at 4`,
    });
    expect(missed(dijkstraAdapter, named("A-B:1 A-C:2 B-D:5", "A", "D"), "A B D")).toEqual({
      kind: "neighbour", text: `${nid(4)} is next to ${nid(2)}, but ${nid(3)} is closer to the start overall — Dijkstra always takes the closest node in the whole queue`,
    });
    // A is the start; B at 10, C at 12, D at 14, E at 15; F hangs off C by an edge of 4 (16 in all).
    expect(missed(dijkstraAdapter, named("A-C:12 C-F:4 A-B:10 A-D:14 A-E:15", "A", "F"), "A B C D F").kind).toBe("edge-weight");
    expect(missed(dijkstraAdapter, route, "A C B E").kind).toBe("farther");
  });

  it("A*: a node already settled, an unreached one, the lowest g (Dijkstra's habit), the lowest guess (greedy), a neighbour of the node just taken, label order, and a higher f", () => {
    const graph = aStarGraph();
    const [B, D, F] = [2, 4, 6].map(nid);
    expect(missed(aStarAdapter, graph, "A A").kind).toBe("final");
    expect(missed(aStarAdapter, graph, "A G").kind).toBe("unreached");
    // After A: B and C are nearest the start (g 3) but lead away from G; D and E tie at f 8.
    expect(missed(aStarAdapter, graph, "A B")).toEqual({
      kind: "habit", text: `${B} has the lowest g, but A* adds the guess of what is left — ${D} has f = 4 + 4 = 8, ${B} has f = 3 + 8 = 11`,
    });
    // After D: F looks closest to G (h 2), but its g of 8 puts E (f 8) ahead.
    expect(missed(aStarAdapter, graph, "A D F")).toEqual({
      kind: "greedy", text: `${F} looks closest to the target, with the lowest guess, but A* adds the cost so far — ${nid(5)} has f = 4 + 4 = 8, ${F} has f = 8 + 2 = 10`,
    });
    const nextDoor = placed(named("A-B:2 A-C:3 B-D:3 B-E:3 C-E:3 D-E:5", "A", "E"), "A0,0 B200,0 C100,200 D400,200 E100,100");
    expect(missed(aStarAdapter, nextDoor, "A B D").kind).toBe("neighbour");
    const byName = placed(named("A-B:3 A-E:4 B-C:3 B-D:3 B-E:2 C-D:2 D-E:2", "A", "E"), "A100,0 B200,200 C300,100 D100,200 E0,200");
    expect(missed(aStarAdapter, byName, "A B C").kind).toBe("label-order");
    const higher = placed(named("A-B:3 A-C:4 A-E:4 B-C:4 C-E:3 D-E:4", "A", "E"), "A0,100 B0,200 C200,100 D0,0 E200,0");
    expect(missed(aStarAdapter, higher, "A C")).toEqual({
      kind: "higher", text: `${nid(3)} has f = 4 + 1 = 5, but ${nid(5)} has f = 4 + 0 = 4 — A* always takes the waiting node with the lowest f`,
    });
  });

  it("A*: with every guess 0 (a zero-weight edge), a pick with a higher g is never said to look closest", () => {
    const zero = placed(named("A-B:2 B-C:0 A-D:3 D-C:2", "A", "C"), "A-200,0 B0,-100 C200,0 D0,100");
    expect(missed(aStarAdapter, zero, "A D")).toEqual({
      kind: "higher", text: `${nid(4)} has f = 3 + 0 = 3, but ${nid(2)} has f = 2 + 0 = 2 — A* always takes the waiting node with the lowest f`,
    });
  });

  it("A* on random graphs: a pick is said to look closest to the target only when its guess is lower than every other waiting node's, never on a tie", () => {
    let greedy = 0;
    let tied = 0;
    for (const { seed, input } of aStarSuite) {
      const run = (choose: ChoicePolicy) => aStarAdapter.events(input, choose);
      const events = run(firstOptionOf);
      events.forEach((event, at) => {
        if (event.type !== "decide") return;
        const frame = frameAt(events, at);
        const h = (id: number) => frame.guesses.get(id) ?? 0;
        const waiting = frame.queue.map((item) => item.id);
        const decision = events.slice(0, at).filter((e) => e.type === "decide").length;
        for (const pick of waiting.filter((id) => !event.options.includes(id))) {
          const { kind } = misconception("astar", events, { choice: pick, decision, event: at, decide: event }, input.adjacencyList);
          const lowest = waiting.every((id) => id === pick || h(pick) < h(id));
          if (h(pick) === h(event.options[0])) {
            tied += 1;
            expect(kind, `seed ${seed}: ${pick} at event ${at}, guess tied with ${event.options[0]}`).not.toBe("greedy");
          }
          if (kind !== "greedy") continue;
          greedy += 1;
          expect(lowest, `seed ${seed}: ${pick} at event ${at} is named greedy`).toBe(true);
        }
      });
    }
    expect(greedy, "greedy picks named").toBeGreaterThan(20);
    expect(tied, "wrong picks whose guess ties the right node's").toBeGreaterThan(50);
  });

  it("A*: a tie accepts either node, then the clue, then the hint naming both", () => {
    const graph = aStarGraph();
    const run = (choose: ChoicePolicy) => aStarAdapter.events(graph.input, choose);
    const events = run(firstOptionOf);
    const at = events.map((e, i) => (e.type === "decide" ? i : -1)).filter((i) => i >= 0)[1];
    const decision = events[at] as DecideEvent;
    const frame = frameAt(events, at);
    const [D, E] = [4, 5].map(nid);
    expect(decision.options).toEqual([4, 5]);
    expect(steer(run, [1, 5]).rejected, "E is accepted too").toBeNull();
    expect(accepted(decision, 5, frame, "astar")).toBe(`Yes, ${E} — ${D} works too, and the run follows your pick`);
    expect(clue("astar", decision, frame)).toBe("A hint: the waiting node with the lowest f wins — f is the cost so far, g, plus the guess of what is left, h");
    expect(hint("astar", decision, frame)).toBe(`A hint: A* can take ${D} or ${E} here`);
  });

  it("Prim's: a node already in the tree, a neighbour of the node just added, label order, and a dearer edge", () => {
    expect(missed(primsAdapter, named("A-B:1 A-C:2 B-D:5", "A"), "A B A").kind).toBe("in-tree");
    expect(missed(primsAdapter, named("A-B:1 A-C:2 B-D:5", "A"), "A B D").kind).toBe("neighbour");
    // B is nearer the start than D, but Prim's does not weigh routes: B is named for coming first by name.
    expect(missed(primsAdapter, named("A-B:9 A-C:2 C-D:8", "A"), "A C B")).toEqual({
      kind: "label-order", text: `${nid(2)} comes first by name, but Prim's goes by cost — ${nid(4)} joins for 8, ${nid(2)} for 9`,
    });
    expect(missed(primsAdapter, named("A-B:1 A-C:5 A-D:2", "A"), "A D").kind).toBe("dearer");
  });

  it("Kruskal's: an edge in the tree, one that would close a loop, one off the tree just grown, the edge first by name, and a dearer edge", () => {
    const [A, B, C] = [1, 2, 3].map(nid);
    expect(missedEdge(named("A-B:1 C-D:2 B-C:5", "A"), "A-B A-B").kind).toBe("in-tree");
    expect(missedEdge(named("A-B:1 B-C:2 A-C:3 C-D:4", "A"), "A-B B-C A-C")).toEqual({
      kind: "loop", text: `${A} – ${C} would close a loop — ${A} and ${C} are already in one group, joined by ${A} – ${B} – ${C}`,
    });
    expect(missedEdge(named("A-B:1 C-D:2 E-F:3 D-G:6", "A"), "A-B C-D D-G").kind).toBe("habit");
    expect(missedEdge(named("A-B:5 C-D:1", "A"), "A-B")).toEqual({
      kind: "label-order", text: `${A} – ${B} comes first by name, but Kruskal's goes by weight — ${C} – ${nid(4)} costs 1, ${A} – ${B} costs 5`,
    });
    expect(missedEdge(named("C-D:1 A-B:2 E-F:5", "A"), "E-F").kind).toBe("dearer");
  });

  it("Kruskal's: a tie accepts either edge, and the words for a pick name edges, never their places in the list", () => {
    const graph = named("A-B:2 C-D:2 B-C:3", "A");
    const run = (choose: ChoicePolicy) => kruskalAdapter.events(graph.input, choose);
    const events = run(firstOptionOf);
    const at = events.findIndex((e) => e.type === "decide");
    const decision = events[at] as DecideEvent;
    const frame = frameAt(events, at);
    const [A, B, C, D] = [1, 2, 3, 4].map(nid);
    expect(decision.options.map((i) => choiceName("kruskal", frame, i))).toEqual([`${A} – ${B}`, `${C} – ${D}`]);
    expect(steer(run, [decision.options[1]]).rejected, "the other tied edge is accepted").toBeNull();
    expect(accepted(decision, decision.options[1], frame, "kruskal")).toBe(`Yes, ${C} – ${D} — ${A} – ${B} works too, and the run follows your pick`);
    expect(hint("kruskal", decision, frame)).toBe(`A hint: Kruskal's can take ${A} – ${B} or ${C} – ${D} here`);
  });

  it("BFS: a visited node, an unseen one, a node a level deeper, and one as far out from another parent", () => {
    const tree = named("A-B A-C B-D C-E", "A");
    expect(missed(bfsAdapter, tree, "A A").kind).toBe("visited");
    expect(missed(bfsAdapter, tree, "A D").kind).toBe("unseen");
    expect(missed(bfsAdapter, tree, "A B D").kind).toBe("deeper");
    expect(missed(bfsAdapter, tree, "A B C E")).toEqual({
      kind: "other-parent", text: `${nid(5)} is just as far out, but ${nid(4)} joined the queue first — a queue serves nodes in the order they arrived`,
    });
  });

  it("BFS: a node that joined the queue with the front is turned down, naming the front; the clue and hint name only the front", () => {
    const tree = named("A-B A-C B-D C-E", "A");
    expect(missed(bfsAdapter, tree, "A C")).toEqual({
      kind: "joined-with", text: `${nid(3)} came from ${nid(1)} too, but ${nid(2)} joined the queue before it and is at the front — first in, first out`,
    });
    const run = (choose: ChoicePolicy) => bfsAdapter.events(tree.input, choose);
    const { events, rejected } = steer(run, [1, 3]);
    // With the clue under it, the message leaves "first in, first out" to the clue.
    expect(misconception("bfs", events, rejected!, tree.input.adjacencyList, tree.label, true).text)
      .toBe(`${nid(3)} came from ${nid(1)} too, but ${nid(2)} joined the queue before it and is at the front`);
    const frame = frameAt(events, rejected!.event);
    expect(clue("bfs", rejected!.decide, frame)).toBe("A hint: first in, first out — the node at the front of the queue goes next");
    expect(hint("bfs", rejected!.decide, frame)).toBe(`A hint: BFS can take ${nid(2)} here`);
  });

  it("DFS: a node waiting from further up instead of the top of the stack", () => {
    expect(missed(dfsAdapter, named("A-B A-C B-D B-E", "A"), "A B C")).toEqual({
      kind: "wide", text: `${nid(3)} waits from ${nid(1)}, further up, but DFS goes deep first — it takes ${nid(4)}, the newest node on the stack`,
    });
  });

  it("DFS: a node pushed with the top is turned down, naming the top; the clue and hint name only the top", () => {
    const tree = named("A-B A-C B-D B-E", "A");
    expect(missed(dfsAdapter, tree, "A C")).toEqual({
      kind: "pushed-with", text: `${nid(3)} came from ${nid(1)} too, but ${nid(2)} went on the stack after it and is on top — last in, first out`,
    });
    const run = (choose: ChoicePolicy) => dfsAdapter.events(tree.input, choose);
    const { events, rejected } = steer(run, [1, 3]);
    // With the clue under it, the message leaves "last in, first out" to the clue.
    expect(misconception("dfs", events, rejected!, tree.input.adjacencyList, tree.label, true).text)
      .toBe(`${nid(3)} came from ${nid(1)} too, but ${nid(2)} went on the stack after it and is on top`);
    const frame = frameAt(events, rejected!.event);
    expect(clue("dfs", rejected!.decide, frame)).toBe("A hint: last in, first out — the node on top of the stack goes next");
    expect(hint("dfs", rejected!.decide, frame)).toBe(`A hint: DFS can take ${nid(2)} here`);
  });

  it("DFS: when the node that pushed the pick then moved a waiting node up to the top, the message says it moved", () => {
    // B pushes C, then moves D (waiting from A) to the top: C and D both came from B.
    const graph = named("A-B A-D B-D B-C", "A");
    expect(missed(dfsAdapter, graph, "A B C")).toEqual({
      kind: "pushed-with", text: `${nid(3)} came from ${nid(2)} too, but ${nid(4)} moved to the top after it — last in, first out`,
    });
    const { events, rejected } = steer((choose) => dfsAdapter.events(graph.input, choose), [1, 2, 3]);
    expect(misconception("dfs", events, rejected!, graph.input.adjacencyList, graph.label, true).text)
      .toBe(`${nid(3)} came from ${nid(2)} too, but ${nid(4)} moved to the top after it`);
  });

  it("Cycle detection: the edge it came in on, a node it already finished, a finished node elsewhere, no edge, a one-way edge, itself, and a restart at a searched node", () => {
    const triangle = named("A-B B-C C-A", "A");
    expect(missed(cycleDetectionAdapter, triangle, "B C B").kind).toBe("came-in");
    const tail = named("A-D A-B B-C C-A", "A");
    expect(missed(cycleDetectionAdapter, tail, "D D").kind).toBe("followed");
    expect(missed(cycleDetectionAdapter, tail, "D B C D").kind).toBe("not-neighbour");
    const directed = named("A>B A>C C>D C>B", "A");
    expect(missed(cycleDetectionAdapter, directed, "B C B").kind).toBe("finished");
    expect(missed(cycleDetectionAdapter, directed, "B C A").kind).toBe("wrong-way");
    expect(missed(cycleDetectionAdapter, directed, "B C C").kind).toBe("self");
    const apart = named("A>B C>D D>C", "A");
    expect(missed(cycleDetectionAdapter, apart, "B A").kind).toBe("searched");
  });

  it("Cycle detection on a mixed graph: a finished node whose two-way edges lead back closes the loop, the clue allows it, and a finished node with no way back is named for that", () => {
    // A–B and B–C two-way, A→C one-way; C→D one-way, so D is finished with no way back; A→D too.
    const mixed = named("A-B B-C A>C C>D A>D", "A");
    const run = (choose: ChoicePolicy) => cycleDetectionAdapter.events(mixed.input, choose);
    const [A, C, D] = ["A", "C", "D"].map(mixed.id);
    const { events, rejected } = steer(run, "B C D C".split(" ").map(mixed.id));
    expect(rejected, "C is a valid pick").toBeNull();
    const at = events.map((e) => e.type).lastIndexOf("decide");
    const decision = events[at] as DecideEvent;
    const frame = frameAt(events, at);
    expect(frame.current).toBe(A);
    expect(decision.options).toEqual([C]);
    expect(frame.finished).toContain(C);
    expect(accepted(decision, C, frame, "cycle-detection")).toBe(`Yes, ${nid(C)} closes the loop`);
    expect(clue("cycle-detection", decision, frame)).toBe(
      "A hint: the search goes on to a node not yet visited, or back to one still in progress, which closes a loop — a finished node closes one too when its two-way edges lead back to a node in progress",
    );
    expect(missed(cycleDetectionAdapter, mixed, "B C D D")).toEqual({
      kind: "finished", text: `${nid(D)} is already finished and nothing from it leads back to a node still in progress, so it can't close a loop`,
    });
  });

  it("Cycle detection on random graphs: the clue never rules out a valid pick, and a finished pick is named for having no way back only when nothing from it leads back to a node in progress", () => {
    let finishedOptions = 0;
    let finishedNamed = 0;
    for (const { seed, input } of randomGraphs(3000)) {
      const graph = input.adjacencyList;
      const events = cycleDetectionAdapter.events(input, pickThenRandom([], random(seed)));
      events.forEach((event, at) => {
        if (event.type !== "decide" || event.kind !== "next") return;
        const frame = frameAt(events, at);
        const node = frame.current as number;
        const inProgress = (id: number) => frame.settled.includes(id) && !frame.finished.includes(id);
        const words = clue("cycle-detection", event, frame);
        for (const option of event.options) {
          const where = `seed ${seed}: ${option} from ${node} at event ${at}`;
          if (!frame.finished.includes(option)) {
            expect(!frame.settled.includes(option) || inProgress(option), `${where}: unvisited or in progress`).toBe(true);
            continue;
          }
          finishedOptions += 1;
          expect(leadsBack(graph, frame, node, option), `${where}: leads back`).toBe(true);
          expect(words, `${where}: the clue allows a finished node`).toContain("a finished node closes one too");
        }
        const decision = events.slice(0, at).filter((e) => e.type === "decide").length;
        for (const pick of input.nodes.map((n) => n.id).filter((n) => !event.options.includes(n))) {
          const named = misconception("cycle-detection", events, { choice: pick, decision, event: at, decide: event }, graph);
          if (named.kind !== "finished") continue;
          finishedNamed += 1;
          expect(leadsBack(graph, frame, node, pick), `seed ${seed}: ${pick} from ${node} at event ${at}: nothing leads back`).toBe(false);
        }
      });
    }
    expect(finishedOptions, "finished nodes that close a loop").toBeGreaterThan(10);
    expect(finishedNamed, "finished picks named").toBeGreaterThan(100);
  });
});

/**
 * Whether going from `node` to the finished node `pick` can close a loop: along one of `node`'s
 * edges to `pick`, then on through finished nodes to a node still in progress, without using that
 * edge again (two-way edges between the same two nodes count as one). From the node in progress,
 * the search's own path leads down to `node`.
 */
function leadsBack(graph: AlgorithmInput["adjacencyList"], frame: Frame, node: number, pick: number): boolean {
  const inProgress = (id: number) => frame.settled.includes(id) && !frame.finished.includes(id);
  return (graph.get(node) ?? []).filter((e) => e.to === pick).some((first) => {
    const same = (e: EdgeInfo) => first.type === "undirected" && e.type === "undirected" && e.from === pick && e.to === node;
    const seen = new Set([pick]);
    const pending = [pick];
    while (pending.length > 0) {
      const at = pending.pop()!;
      for (const e of graph.get(at) ?? []) {
        if (same(e)) continue;
        if (inProgress(e.to)) return true;
        if (frame.finished.includes(e.to) && !seen.has(e.to)) {
          seen.add(e.to);
          pending.push(e.to);
        }
      }
    }
    return false;
  });
}

/** Every order of a list. */
const permutations = <T,>(items: readonly T[]): T[][] => items.length <= 1
  ? [[...items]]
  : items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));

/** At most this many orders of one graph are tried. */
const ORDER_LIMIT = 3000;

/**
 * The same graph given every way it can be: each node's edges in every order, and the nodes in every
 * order (where cycle detection starts again). Null when there are more than ORDER_LIMIT.
 */
function orderings(input: AlgorithmInput): AlgorithmInput[] | null {
  const ids = [...input.adjacencyList.keys()];
  const factorial = (n: number): number => (n <= 1 ? 1 : n * factorial(n - 1));
  const count = ids.reduce((n, id) => n * factorial(input.adjacencyList.get(id)!.length), factorial(ids.length));
  if (count > ORDER_LIMIT) return null;
  let lists: Array<Array<[number, EdgeInfo[]]>> = [[]];
  for (const id of ids) lists = lists.flatMap((chosen) => permutations(input.adjacencyList.get(id)!).map((edges) => [...chosen, [id, edges] as [number, EdgeInfo[]]]));
  return permutations(ids).flatMap((keys) => lists.map((chosen) => {
    const byId = new Map(chosen);
    return { ...input, adjacencyList: new Map(keys.map((id) => [id, byId.get(id)!])) };
  }));
}

/** A run as the learner follows it: its changes, in order (the checks between them aside). */
const changesOf = (events: readonly AlgorithmEvent[]) => JSON.stringify(events.filter(changes));

/** The runs every sequence of valid picks gives, as events. */
function steeredRuns(run: (choose: ChoicePolicy) => AlgorithmEvent[]): AlgorithmEvent[][] {
  const runs: AlgorithmEvent[][] = [];
  const pending: number[][] = [[]];
  while (pending.length > 0) {
    const picks = pending.pop()!;
    const { events } = steer(run, picks);
    const next = events.filter((e): e is DecideEvent => e.type === "decide")[picks.length];
    if (next) for (const option of next.options) pending.push([...picks, option]);
    else runs.push(events);
  }
  return runs;
}

/** The runs every sequence of valid picks gives (see `changesOf`). */
const everySteeredRun = (run: (choose: ChoicePolicy) => AlgorithmEvent[]) => new Set(steeredRuns(run).map(changesOf));

/**
 * The lures a fresh graph promises (see `freshGraph.ts`): per algorithm, the misconceptions a wrong
 * pick is named for that make it tempting. Dijkstra's and Prim's neighbour also hangs off the node
 * just taken by its lightest edge to a waiting node; cycle detection's one-way edge leads back to the
 * node just come from; Kruskal's loop-closing edge costs no more than the edge to add.
 */
const LURE_KINDS: Record<string, string[]> = {
  dijkstra: ["neighbour"], astar: ["habit", "greedy"], prims: ["neighbour"], bfs: ["other-parent"], dfs: ["wide"],
  "cycle-detection": ["finished", "followed", "came-in", "wrong-way"],
  "topological-sort": ["next-door", "label-order"],
  kruskal: ["loop"],
};

/** Fresh graphs checked per algorithm; Prim's over a thousand (D54). */
const SEEDS = 100;
const PRIMS_SEEDS = 1000;

/* ------------------------------------------------ topological sort's turns */

describe("steering check: topological sort's turns (D81)", STEERING, () => {
  it("at every turn, the sentence shown and the clue name no valid pick and call no node ready", () => {
    let turns = 0;
    for (const { seed, input } of dagSuite) {
      const events = eventsOf(topologicalSortAdapter, input);
      events.forEach((event, at) => {
        if (event.type !== "decide" || !asks("topological-sort", events, at, input.adjacencyList)) return;
        const frame = frameAt(events, at);
        for (const words of [turnSentence("topological-sort", frame), clue("topological-sort", event, frame)]) {
          expect(words, `seed ${seed}`).not.toBeNull();
          expect(words, `seed ${seed}`).not.toMatch(/ready/);
          for (const option of event.options) expect(words, `seed ${seed}: names ${option}`).not.toContain(nid(option));
        }
        turns++;
      });
    }
    expect(turns).toBeGreaterThan(100);
  });

  it("at every turn, the graph and the State table mark no valid pick as this step's change", () => {
    let turns = 0;
    let markedInWatch = 0;
    for (const { seed, input } of dagSuite) {
      const run = createRun("topological-sort", eventsOf(topologicalSortAdapter, input), [...input.adjacencyList.keys()], input);
      for (let turn = turnFrom(run, 0); turn !== null; turn = turnFrom(run, turn.decision + 1)) {
        const { options } = run.events[turn.event] as DecideEvent;
        const marked = (turnMarks: boolean) => {
          const { nodes, edges } = runMarksAt(run, turn!.limit, { turn: turnMarks });
          return options.filter((o) => nodes.get(o)?.changed || nodes.get(o)?.old !== undefined || edges.some((e) => e.kind === "change" && (e.to === o || e.from === o)));
        };
        expect(marked(true), `seed ${seed}, decision ${turn.decision}`).toEqual([]);
        if (marked(false).length > 0) markedInWatch++;
        turns++;
      }
    }
    expect(turns).toBeGreaterThan(100);
    // Watch marks the change, which at a turn is often a valid pick.
    expect(markedInWatch).toBeGreaterThan(50);
  });

  it("at every turn, the storage views light no entry, where Watch's would often be the edge that made a valid pick ready", () => {
    let turns = 0;
    let litInWatch = 0;
    for (const { seed, input } of dagSuite) {
      const run = createRun("topological-sort", eventsOf(topologicalSortAdapter, input), [...input.adjacencyList.keys()], input);
      for (let turn = turnFrom(run, 0); turn !== null; turn = turnFrom(run, turn.decision + 1)) {
        const { options } = run.events[turn.event] as DecideEvent;
        expect(storageAt(run, turn.limit, { turn: true }).cells, `seed ${seed}, decision ${turn.decision}`).toEqual([]);
        if (storageAt(run, turn.limit).cells.some((c) => options.includes(c.to))) litInWatch++;
        turns++;
      }
    }
    expect(turns).toBeGreaterThan(100);
    expect(litInWatch).toBeGreaterThan(20);
  });

  it("at every turn, the message for any pick that is not valid names no valid pick, and leaves the clue's ending to the clue when it shows", () => {
    let messages = 0;
    for (const { seed, input } of dagSuite) {
      const run = (choose: ChoicePolicy) => topologicalSortAdapter.events(input, choose);
      const events = run(firstOptionOf);
      const taken = events.flatMap((e) => (e.type === "decide" ? [e.node] : []));
      let decision = 0;
      events.forEach((event, at) => {
        if (event.type !== "decide") return;
        const k = decision++;
        if (!asks("topological-sort", events, at, input.adjacencyList)) return;
        for (const wrong of [...input.adjacencyList.keys()].filter((id) => !event.options.includes(id))) {
          const steered = steer(run, [...taken.slice(0, k), wrong]);
          for (const withClue of [false, true]) {
            const { kind, text } = misconception("topological-sort", steered.events, steered.rejected!, input.adjacencyList, String, withClue);
            for (const option of event.options) expect(text, `seed ${seed}, decision ${k}, ${wrong}: names ${option}`).not.toContain(nid(option));
            // The clue ends "look for a count of 0": the message says it only when the clue isn't under it.
            if (kind === "pointed-at") expect(text.endsWith(" — look for a count of 0"), `seed ${seed}, decision ${k}, ${wrong}`).toBe(!withClue);
            else expect(text, `seed ${seed}, decision ${k}, ${wrong}`).not.toContain("count of 0");
            messages++;
          }
        }
      });
    }
    expect(messages).toBeGreaterThan(500);
  });
});

/* ------------------------------------------------ Bellman-Ford's Run it questions */

const shown = (value: number | undefined) => (value === undefined || value === Infinity ? "∞" : value < 0 ? `−${-value}` : String(value));

describe("steering check: Bellman-Ford's Run it questions", STEERING, () => {
  it(`asks only at decisive edge checks, at most ${MOST} and never two within ${GAP} steps; Yes is right exactly when the edge then lowers the distance, and every why matches what the learner sees`, () => {
    for (const { seed, input } of signedSuite) {
      const events = eventsOf(bellmanFordAdapter, input);
      const ends = stepEnds(events);
      const asked = edgeQuestions("bellman-ford", events);
      asked.forEach((q, i) => {
        const at = `seed ${seed}, question after step ${q.limit + 1}`;
        const e = events[q.event];
        // An edge check of a round, on the step before the one that shows it, after a step has gone by.
        expect(e.type === "relax" || (e.type === "skip" && e.reason === "not-shorter" && !e.check), `${at}: an edge check`).toBe(true);
        const check = e as Extract<AlgorithmEvent, { type: "relax" | "skip" }>;
        expect(q.limit, `${at}: waits before its answer`).toBe(ends.findIndex((end) => end > q.event) - 1);
        expect(q.limit, at).toBeGreaterThanOrEqual(1);
        // What the learner sees where it waits: the edge's two ends and its weight.
        const seen = frameAt(events, ends[q.limit]);
        const base = seen.dist.get(check.from)!;
        const had = seen.dist.get(check.to) ?? Infinity;
        const w = check.weight!;
        // Decisive: the end already has a distance, and the sum takes a comparison.
        expect(had, `${at}: the end has a distance`).not.toBe(Infinity);
        expect(w < 0 || had > base, `${at}: worth a sum`).toBe(true);
        expect(base + w === had && seen.prev.get(check.to) === check.from, `${at}: not the edge its distance came along`).toBe(false);
        // Never stale: the edge's start has a new distance since the edge was last checked, so no question repeats.
        const earlier = events.slice(0, q.event).map((x, k) => [x, k] as const).filter(([x]) =>
          (x.type === "relax" || x.type === "skip") && x.from === check.from && x.to === check.to && x.weight === w);
        if (earlier.length > 0) {
          const [, k] = earlier[earlier.length - 1];
          expect(frameAt(events, k).dist.get(check.from) ?? Infinity, `${at}: the start has moved since the last check`).not.toBe(base);
        }
        expect(asked.slice(0, i).some((p) => {
          const a = events[p.event] as typeof check;
          return a.from === check.from && a.to === check.to && frameAt(events, p.event).dist.get(a.from) === base && frameAt(events, p.event).dist.get(a.to) === had;
        }), `${at}: not asked before`).toBe(false);
        // Yes exactly when the run then lowers it, and a No is never followed on its own step by the end lowered another way.
        expect(q.yes, at).toBe(check.type === "relax");
        expect(q.yes, `${at}: the sum decides`).toBe(base + w < had);
        const answerStep = events.slice(ends[q.limit], ends[q.limit + 1]);
        expect(answerStep.filter(changes).every((c) => c === check || !(c.type === "relax" && c.to === check.to)), `${at}: no contradiction`).toBe(true);
        const why = `${shown(base)} ${w < 0 ? "−" : "+"} ${Math.abs(w)} = ${shown(base + w)}, which ${q.yes ? "beats" : "is no better than"} ${shown(had)}`;
        expect(edgeReply(q, events, q.yes), at).toEqual({ tone: "right", text: `Right, it ${q.yes ? "does" : "doesn't"} — ${why}` });
        expect(edgeReply(q, events, !q.yes), at).toEqual({ tone: "wrong", text: `It ${q.yes ? "does" : "doesn't"} — ${why}` });
        expect(edgeReply(q, events, null), at).toEqual({ tone: "skip", text: `It ${q.yes ? "does" : "doesn't"} — ${why}` });
        if (i > 0) expect(q.limit - asked[i - 1].limit, `${at}: apart`).toBeGreaterThanOrEqual(GAP);
      });
      expect(asked.length, `seed ${seed}: sparse`).toBeLessThanOrEqual(Math.min(MOST, Math.ceil((ends.length - 1) / GAP)));
    }
  });
});

describe("steering check: fresh graphs", STEERING, () => {
  for (const id of FRESH_ALGORITHMS) {
    it(`${id}: every fresh graph is valid input that the app plays, and every run of it a learner can make matches the oracle and waits for the learner at a tie (none in BFS and DFS, which are strict) and at a lure`, () => {
      const adapter = ported.find((p) => p.adapter.metadata.id === id)!.adapter;
      const family = familyOf(id)!;
      const loops = { none: 0, reachable: 0, behind: 0 };
      const seeds = id === "prims" ? PRIMS_SEEDS : SEEDS;
      for (let seed = 1; seed <= seeds; seed++) {
        const fresh = freshGraph(id, seed);
        expect(fresh, `seed ${seed}`).not.toBeNull();
        const { graph, from, to } = fresh!;
        const built = buildRun(id, graph.nodes, graph.edges, from, to ?? undefined, { stepMode: true });
        expect(built && "run" in built, `seed ${seed}: the app plays it`).toBe(true);
        const input = (built as { run: { input: AlgorithmInput } }).run.input;
        const ids = input.nodes.map((n) => n.id);
        const edges = [...input.adjacencyList.values()].flat();
        expect(ids.length >= 5 && ids.length <= 8, `seed ${seed}: ${ids.length} nodes`).toBe(true);
        // Weighted graphs keep to 2 and up: the canvas leaves a weight of 1 unwritten.
        const least = id === "dijkstra" || id === "astar" || id === "prims" || id === "kruskal" ? 2 : 0;
        expect(edges.every((e) => e.weight >= least), `seed ${seed}: weights`).toBe(true);
        if (id === "prims" || id === "kruskal") {
          expect(edges.every((e) => e.type === "undirected"), `seed ${seed}: undirected`).toBe(true);
          expect(reachable(input, from).size, `seed ${seed}: connected`).toBe(ids.length);
        }
        if (to !== null) expect(reachable(input, from).has(to), `seed ${seed}: destination reachable`).toBe(true);
        if (id === "cycle-detection") {
          const events = adapter.events(input);
          const kind = !hasCycle(input) ? "none" : events.some((e) => e.type === "decide" && e.kind === "restart") ? "behind" : "reachable";
          loops[kind] += 1;
        }

        const run = (choose: ChoicePolicy) => adapter.events(input, choose);
        /** Whether picking `wrong` at the decision `events[at]` is rejected and named for a lure. */
        const lures = (events: AlgorithmEvent[], at: number, wrong: number) => {
          const k = picksOf(events.slice(0, at)).length;
          const { events: steered, rejected } = steer(run, [...picksOf(events).slice(0, k), wrong]);
          if (!rejected) return false;
          const { kind } = misconception(id, steered, rejected, input.adjacencyList);
          if (!LURE_KINDS[family].includes(kind)) return false;
          if (picksEdges(id)) {
            const { edgeList } = frameAt(steered, rejected.event);
            return edgeList[wrong].weight <= edgeList[rejected.decide.options[0]].weight;
          }
          if (kind === "wrong-way") {
            const { current } = frameAt(steered, rejected.event);
            const cameIn = steered.slice(0, rejected.event).filter((e) => e.type === "settle" && e.node === current);
            return cameIn.length > 0 && (cameIn[cameIn.length - 1] as { via?: number }).via === wrong;
          }
          if (family !== "dijkstra" && family !== "prims") return true;
          const { current, queue } = frameAt(steered, rejected.event);
          const out = (input.adjacencyList.get(current!) ?? []).filter((e) => queue.some((item) => item.id === e.to));
          return out.some((e) => e.to === wrong && e.weight === Math.min(...out.map((o) => o.weight)));
        };
        steeredRuns(run).forEach((events, r) => {
          const at = `seed ${seed}, run ${r}`;
          oracles[id](at, input, events);
          const turns = events.flatMap((e, i) => (e.type === "decide" && asks(id, events, i, input.adjacencyList) ? [i] : []));
          if (family !== "bfs" && family !== "dfs") expect(turns.some((i) => (events[i] as DecideEvent).options.length > 1), `${at}: a tie`).toBe(true);
          const lured = turns.some((i) => choicesOf(id, input, frameAt(events, i)).some((wrong) => !(events[i] as DecideEvent).options.includes(wrong) && lures(events, i, wrong)));
          expect(lured, `${at}: a lure`).toBe(true);
        });
      }
      // Cycle detection mixes it up (D53): about one graph in three has no loop; a loop is sometimes in reach of the first search, sometimes behind a new one.
      if (id === "cycle-detection") {
        expect(loops.none / seeds, JSON.stringify(loops)).toBeGreaterThan(0.2);
        expect(loops.none / seeds, JSON.stringify(loops)).toBeLessThan(0.5);
        expect(Math.min(loops.reachable, loops.behind), JSON.stringify(loops)).toBeGreaterThan(5);
      }
    });
  }
});

/** BFS and DFS, with their pathfinding versions: the searches that are strict in Run it. */
const STRICT_SEARCHES = [bfsAdapter, bfsPathfindingAdapter, dfsAdapter, dfsPathfindingAdapter];
/** Fresh graphs checked per strict search. */
const STRICT_SEEDS = 200;

describe("steering check: BFS and DFS are strict", STEERING, () => {
  /**
   * At every decision, the one valid pick is the front of the queue (BFS) or the top of the stack
   * (DFS) as the State and Storage views draw it at the step shown then, and the run waits for the
   * learner exactly when more than one node is waiting.
   */
  const strict = (at: string, run: ReturnType<typeof createRun>) => {
    const graph = run.input!.adjacencyList;
    let decisions = 0;
    run.events.forEach((e, event) => {
      if (e.type !== "decide") return;
      decisions += 1;
      const shownStep = Math.max(0, run.ends.findIndex((end) => end > event) - 1);
      const shown = traceAt(run, shownStep)?.dataStructure;
      const where = `${at}: decision at event ${event}`;
      expect(shown?.type, where).toBe(run.algorithmId.startsWith("bfs") ? "queue" : "stack");
      const items = shown!.items.map((item) => item.id);
      const first = shown!.type === "queue" ? items[0] : items[items.length - 1];
      expect(e.options, `${where}: the one valid pick`).toEqual([first]);
      expect(asks(run.algorithmId, run.events, event, graph), `${where}: asked`).toBe(items.length > 1);
    });
    expect(decisions, `${at}: decisions`).toBeGreaterThan(0);
  };

  for (const adapter of STRICT_SEARCHES) {
    const { id, name } = adapter.metadata;
    it(`${name}: on the curated graphs and ${STRICT_SEEDS} fresh ones, every decision has one valid pick, the front of the queue or the top of the stack as shown, and the run asks whenever more than one node waits`, () => {
      const page = { bfs: landing.bfs, "bfs-pathfinding": landing.bfsPathfinding, dfs: landing.dfs, "dfs-pathfinding": landing.dfsPathfinding }[id]!;
      const pathfinding = id.endsWith("pathfinding");
      const curated: Array<[string, Lettered]> = [
        ["standard graph", lettered(STANDARD, 6, 0, pathfinding ? 5 : undefined, unweighted)],
        ["landing page's graph", ownGraph(page)],
        ["landing page's experiment, off", experiment(page, false)],
        ["landing page's experiment, on", experiment(page, true)],
      ];
      for (const [title, { input }] of curated) strict(title, createRun(id, adapter.events(input), input.nodes.map((n) => n.id), input));
      for (let seed = 1; seed <= STRICT_SEEDS; seed++) {
        const fresh = freshGraph(id, seed);
        expect(fresh, `seed ${seed}`).not.toBeNull();
        const { graph, from, to } = fresh!;
        const built = buildRun(id, graph.nodes, graph.edges, from, to ?? undefined, { stepMode: true });
        expect(built && "run" in built, `seed ${seed}: the app plays it`).toBe(true);
        strict(`fresh seed ${seed}`, (built as { run: ReturnType<typeof createRun> }).run);
      }
    });
  }
});

describe("rule checks", () => {
  for (const { adapter, graphs, rules } of ported) {
    for (const [name, rule] of Object.entries(rules)) {
      it(`${adapter.metadata.name}: ${name}`, () => {
        for (const { seed, input } of graphs) {
          const violation = rule(eventsOf(adapter, input), { algorithmId: adapter.metadata.id, pseudocode: adapter.pseudocode, input });
          expect(violation, `seed ${seed}`).toBeNull();
        }
      });
    }
  }
});

/**
 * The scrub check's time limit. It replays every step of every run on the random suite, a few seconds
 * of work that can pass vitest's 5 s default on a machine busy with a browser or the build: like
 * `STEERING`, the longer limit guards against flakes under load, not against slowness.
 */
const SCRUB = { timeout: 20_000 };

describe("scrub check", SCRUB, () => {
  it("frameAt from cached checkpoints equals replaying from step 0, for every step", () => {
    for (const { adapter, graphs } of ported) {
      for (const { seed, input } of graphs) {
        const events: AlgorithmEvent[] = eventsOf(adapter, input);
        const replayed: Frame[] = [emptyFrame];
        for (const event of events) replayed.push(applyEvent(replayed[replayed.length - 1], event));
        // Scrub backwards first, then forwards, so checkpoints are both built and reused.
        const order = replayed.map((_, i) => i);
        for (const i of [...order].reverse().concat(order)) {
          expect(frameAt(events, i), `${adapter.metadata.id} seed ${seed} step ${i}`).toStrictEqual(replayed[i]);
        }
      }
    }
  });
});

/* --------------------------------------------------------- the app's answer */

/**
 * The app plays a run one step at a time and shows the answer held by the last step's
 * frame, unless the adapter refuses the run. This ties both to the event answer the checks above verify.
 */
describe("oracle check: the answer the app shows", () => {
  for (const { adapter, graphs } of ported) {
    it(`${adapter.metadata.name}: the last step's frame holds the event answer, and the app refuses exactly when there is none`, () => {
      for (const { seed, input } of graphs) {
        const events = eventsOf(adapter, input);
        const answer = events.find((e): e is AnswerEvent => e.type === "answer")!;
        const ends = stepEnds(events);
        expect(frameAt(events, ends[ends.length - 1]).answer, `seed ${seed}: answer on the last step`).toBe(answer);
        const missing = (answer.kind === "route" && answer.path === null) || (answer.kind === "cycle" && answer.cycle === null);
        const refusal = adapter.refusal?.(events, input);
        expect(refusal !== undefined, `seed ${seed}: refusal ${refusal}`).toBe(missing);
      }
    });
  }
});

/* ------------------------------------------------------------ golden narration */

const LABELS = ["A", "B", "C", "D", "E", "F", "G"];

interface Lettered {
  input: AlgorithmInput;
  edgeList: string;
  /** How a node is named in the transcript (a letter by default). */
  label?: (id: number) => string;
  /** Where the nodes sit, when the run reads the layout (A*), as the transcript says it. */
  layout?: string;
}

/** The graph with its nodes at `spots`, in node order (A*'s guesses read the layout). */
function spotted({ input, edgeList }: Lettered, spots: Array<[number, number]>): Lettered {
  const nodes = input.nodes.map((n, i) => ({ ...n, x: spots[i][0], y: spots[i][1] }));
  const layout = nodes.map((n) => `${LABELS[n.id]} (${n.x}, ${n.y})`).join(", ");
  return { input: { ...input, nodes }, edgeList, layout };
}

/** A graph the app makes, as the app gives it to A*: placed as a link places it (`nodeInfo`), named by label or number. */
function appPlaced({ nodes, edges }: GeneratedGraph, start: number, end: number): Lettered {
  const adjacencyList = new Map<number, EdgeInfo[]>([...edges].map(([id, list]) => [id, list.map((e): EdgeInfo => ({ from: e.from, to: e.to, weight: e.weight, type: e.type === "directed" ? "directed" : "undirected" }))]));
  const label = (id: number) => nodes.find((n) => n.id === id)?.label || String(id);
  const listed = [...edges.values()].flat().filter((e) => e.type === "directed" || e.from < e.to);
  const edgeList = listed.map((e) => `${label(e.from)}${e.type === "directed" ? "→" : "–"}${label(e.to)} ${e.weight}`).join(", ");
  const info = nodeInfo(nodes);
  const layout = info.map((n) => `${label(n.id)} (${n.x}, ${n.y})`).join(", ");
  return { input: { adjacencyList, nodes: info, startNodeId: start, endNodeId: end }, edgeList, label, layout };
}

/**
 * A small graph with lettered nodes (ids are indexes into LABELS). Without `end` it has no destination.
 * An edge may name its own type, for a graph that mixes directed and undirected edges.
 */
function lettered(
  edges: Array<[number, number, number, EdgeInfo["type"]?]>, size: number, start: number, end?: number,
  { directed = false, weighted = true } = {},
): Lettered {
  const adjacencyList = new Map<number, EdgeInfo[]>(LABELS.slice(0, size).map((_, id) => [id, []]));
  for (const [from, to, weight, type = directed ? "directed" : "undirected"] of edges) {
    adjacencyList.get(from)!.push({ from, to, weight, type });
    // A two-way edge sits in both its ends' lists; a self-loop's one end holds it once.
    if (type === "undirected" && from !== to) adjacencyList.get(to)!.push({ from: to, to: from, weight, type });
  }
  const input: AlgorithmInput = {
    adjacencyList,
    nodes: LABELS.slice(0, size).map((_, id) => ({ id })),
    startNodeId: start,
    endNodeId: end,
  };
  const edgeList = edges
    .map(([from, to, weight, type = directed ? "directed" : "undirected"]) =>
      `${LABELS[from]}${type === "directed" ? "→" : "–"}${LABELS[to]}${weighted ? ` ${weight < 0 ? `−${-weight}` : weight}` : ""}`)
    .join(", ");
  return { input, edgeList };
}

/** A landing page's graph, lettered the same way (its node ids are already indexes into LABELS). */
function fromLanding({ nodes, edges, start, end }: LabGraph, weighted = true): Lettered {
  const directed = edges.every((e) => e.directed);
  if (!directed && edges.some((e) => e.directed)) throw new Error("A landing graph mixes directed and undirected edges");
  return lettered(edges.map((e) => [e.from, e.to, e.weight]), nodes.length, start, end, { directed, weighted });
}

/** The graph a landing page's experiment runs on, with its toggle on or off. */
const experiment = ({ limits }: LiveConfig, on: boolean) => fromLanding(limits.experiment.graph(on), limits.experiment.weighted(on));

/** A landing page's own graph (the one its stage runs). */
const ownGraph = (live: LiveConfig) => fromLanding(pageGraph(live, live.points ?? COMPACT), live.weighted);

/** A landing graph placed as the page gives it to A* (as a link places it), so the transcript has the page's guesses. */
const placedAsPage = (graph: LabGraph) => spotted(fromLanding(graph), linkPoints(graph.nodes).map(({ x, y }): [number, number] => [x, y]));

/**
 * A run's transcript. With `picks` the run is steered: it takes those nodes at its decisions, in
 * order (forced ones included), and the transcript names them.
 */
function transcript(
  adapter: AlgorithmAdapter, title: string, { input, edgeList, label = (id) => LABELS[id], layout }: Lettered, narrated = true, picks?: number[],
) {
  const plain = (message: string) => message.replace(/\{n:(\d+)\}/g, (_, id) => label(Number(id)));
  const events = picks ? steer((choose) => adapter.events(input, choose), picks).events : eventsOf(adapter, input);
  const ends = input.endNodeId === undefined ? "" : ` to ${label(input.endNodeId)}`;
  // Topological sort and Kruskal's work on the whole graph: the node tapped to start them changes nothing.
  const from = adapter.metadata.id === "topological-sort" || adapter.metadata.id === "kruskal" ? "" : `From ${label(input.startNodeId)}${ends}. `;
  const lines = [`## ${title}`, "", `${from}Edges: ${edgeList}`, ...(layout ? ["", `Nodes at ${layout}`] : [])];
  // Kruskal's picks are edges, by their place in its list.
  const list = events.find((e) => e.type === "edges")?.edges ?? [];
  const pickName = (pick: number) => (picksEdges(adapter.metadata.id) ? `${label(list[pick].from)} – ${label(list[pick].to)}` : label(pick));
  if (picks) lines.push("", `Steered: takes ${picks.map(pickName).join(", ")}, then goes on as usual`);
  if (narrated) {
    lines.push("");
    narrate(events, adapter.metadata.id).forEach((message, i) => lines.push(`${String(i + 1).padStart(2)}. ${plain(message)}`));
  }
  // A graph without a fact the algorithm needs is refused before it runs; otherwise the run may find nothing (see `buildRun`).
  const unmet = unmetNeed(adapter.metadata.name, adapter.needs ?? [], graphFacts(input));
  const refusal = unmet?.message ?? adapter.refusal?.(events, input);
  // A search that finds no cycle plays to its answer in Step mode; only Auto mode shows the message (see `buildRun`).
  const noCycle = !unmet && events.some((e) => e.type === "answer" && e.kind === "cycle" && e.cycle === null);
  if (refusal) lines.push("", noCycle ? `In Auto mode the app says: ${plain(refusal)} In Step mode the run plays to its answer` : `The app says: ${plain(refusal)}`);
  return lines.join("\n");
}

/**
 * Run it on the graph: the learner makes `picks` (one per decision, forced ones included; the last
 * one not valid), and what the run says back: the question, why not, then the clue and the hint.
 */
function wrongPickTranscript(adapter: AlgorithmAdapter, title: string, { input, edgeList, label = (id) => LABELS[id] }: Lettered, picks: number[]) {
  const plain = (message: string) => message.replace(/\{n:(\d+)\}/g, (_, id) => label(Number(id)));
  const id = adapter.metadata.id;
  const { events, rejected } = steer((choose) => adapter.events(input, choose), picks);
  expect(rejected?.decision, `${title}: rejected at the last pick`).toBe(picks.length - 1);
  const frame = frameAt(events, rejected!.event);
  const ends = input.endNodeId === undefined ? "" : ` to ${label(input.endNodeId)}`;
  return [
    `## ${title}, in Run it`, "", `From ${label(input.startNodeId)}${ends}. Edges: ${edgeList}`, "",
    `Picks ${picks.map(label).join(", ")}. ${plain(question(id, rejected!.decide, frame))}`,
    `- ${plain(misconception(id, events, rejected!, input.adjacencyList, label).text)}`,
    `- ${plain(clue(id, rejected!.decide, frame))}`,
    `- ${plain(hint(id, rejected!.decide, frame))}`,
  ].join("\n");
}

/**
 * A run's steps in parts (`narrateParts`): each headline, its detail indented under it, then a line
 * per edge checked, its sum and result in columns; "+" marks an edge that changed something, "·" one
 * that did not. The parts must name all their sentences name (`partsNameTheSentence`).
 */
function partsTranscript(adapter: AlgorithmAdapter, title: string, graph: Lettered) {
  const { input, label = (id) => LABELS[id] } = graph;
  const plain = (message: string) => message.replace(/\{n:(\d+)\}/g, (_, id) => label(Number(id)));
  const events = eventsOf(adapter, input);
  const context = { algorithmId: adapter.metadata.id, pseudocode: adapter.pseudocode, input };
  expect(partsNameTheSentence(events, context), title).toBeNull();
  const lines = [transcript(adapter, `${title}, in parts`, graph, false), ""];
  narrateParts(events, adapter.metadata.id).forEach(({ headline, detail, checks }, i) => {
    lines.push(`${String(i + 1).padStart(2)}. ${plain(headline)}`);
    if (detail) lines.push(`    ${plain(detail)}`);
    const rows = checks.map(({ road, sum, result, changed }) => [changed ? "+" : "·", plain(road), plain(sum), plain(result)]);
    const width = (col: number) => Math.max(0, ...rows.map((row) => row[col].length));
    // Columns: the edge, the sum (when any line has one) and the result.
    for (const [mark, road, sum, result] of rows) {
      const columns = [road.padEnd(width(1)), ...(width(2) > 0 ? [sum.padEnd(width(2))] : []), result];
      lines.push(`    ${mark} ${columns.join("   ")}`);
    }
  });
  return lines.join("\n");
}

/** Where Bellman-Ford's Run it stops to ask, and what Yes and No get back. */
function questionTranscript(title: string, { input, edgeList, label = (id) => LABELS[id] }: Lettered) {
  const plain = (message: string) => message.replace(/\{n:(\d+)\}/g, (_, id) => label(Number(id)));
  const events = eventsOf(bellmanFordAdapter, input);
  const asked = edgeQuestions("bellman-ford", events);
  const ends = input.endNodeId === undefined ? "" : ` to ${label(input.endNodeId)}`;
  const lines = [`## ${title}, in Run it`, "", `From ${label(input.startNodeId)}${ends}. Edges: ${edgeList}`, ""];
  lines.push(`Asks ${asked.length} ${asked.length === 1 ? "time" : "times"} in ${stepEnds(events).length} steps`);
  for (const q of asked) {
    lines.push("", `After step ${q.limit + 1}: ${plain(edgeQuestion(q, events))}`);
    lines.push(`- ${q.yes ? "Yes" : "No"}: ${plain(edgeReply(q, events, q.yes).text)}`, `- ${q.yes ? "No" : "Yes"}: ${plain(edgeReply(q, events, !q.yes).text)}`);
  }
  return lines.join("\n");
}

/** A golden file: a title, then transcripts separated by blank lines. */
const golden = (title: string, ...sections: string[]) => [`# ${title}`, "", ...sections.flatMap((s) => [s, ""])].join("\n");

/**
 * A graph the app generates when it opens an algorithm (nodes are numbered, as the app shows them).
 * The app reads the edges node by node in the order the graph's edge map lists them, and so does this.
 */
function generated({ nodes, edges }: GeneratedGraph, start: number, end?: number): Lettered {
  const adjacencyList = new Map<number, EdgeInfo[]>([...edges].map(([id, list]) => [id, list.map((e): EdgeInfo => ({ from: e.from, to: e.to, weight: e.weight, type: e.type === "directed" ? "directed" : "undirected" }))]));
  const listed = [...edges.values()].flat().filter((e) => e.type === "directed" || e.from < e.to);
  const edgeList = listed.map((e) => `${e.from}${e.type === "directed" ? "→" : "–"}${e.to}${e.type === "directed" ? ` ${e.weight}` : ""}`).join(", ");
  return { input: { adjacencyList, nodes: nodes.map((n) => ({ id: n.id })), startNodeId: start, endNodeId: end }, edgeList, label: String };
}

/** The classic weighted graph the landing pages use. */
const STANDARD = WEIGHTED_EDGES;
/** The cycle detection page's directed graph. */
const CYCLE_STANDARD = landing.cycleDetection.edges;
const unweighted = { weighted: false };

describe("golden narration", () => {
  it("Dijkstra's", async () => {
    const text = golden(
      "Dijkstra's",
      transcript(dijkstraAdapter, "Standard graph", lettered(STANDARD, 6, 0, 5)),
      transcript(dijkstraAdapter, "A negative edge", experiment(landing.dijkstra, true)),
      transcript(dijkstraAdapter, "A tie", lettered([[0, 1, 2], [0, 2, 2], [1, 3, 1], [2, 3, 3]], 4, 0, 3)),
      transcript(dijkstraAdapter, "A tie, steered to the other node", lettered([[0, 1, 2], [0, 2, 2], [1, 3, 1], [2, 3, 3]], 4, 0, 3), true, [0, 2]),
      transcript(dijkstraAdapter, "No route", lettered([[0, 1, 3], [2, 1, 1]], 3, 0, 2, { directed: true })),
      transcript(dijkstraAdapter, "Start is the destination", lettered([[0, 1, 3]], 2, 0, 0)),
      transcript(dijkstraAdapter, "Parallel edges", lettered([[0, 1, 6], [0, 1, 9], [0, 1, 5], [0, 2, 1], [2, 1, 1], [2, 1, 9]], 3, 0, 1)),
      transcript(dijkstraAdapter, "Parallel edges that cost the same", lettered([[0, 1, 3], [0, 2, 1], [2, 1, 9], [2, 1, 9], [2, 3, 1], [2, 3, 4], [2, 3, 4]], 4, 0, 1)),
      // The standard run again, step by step in parts.
      partsTranscript(dijkstraAdapter, "Standard graph", lettered(STANDARD, 6, 0, 5)),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/dijkstra.md");
  });

  it("A*", async () => {
    const standard = appPlaced(generateAStarGraph(), 1, 7);
    const text = golden(
      "A*",
      // After A, D and E tie at f 8; B and C are nearest the start but lead away from G.
      transcript(aStarAdapter, "Standard graph: the one the app opens with", standard),
      transcript(aStarAdapter, "Standard graph, the tie steered to E", standard, true, [1, 5]),
      transcript(
        aStarAdapter, "A zero-weight edge: every guess is 0, so it runs like Dijkstra's",
        spotted(lettered([[0, 1, 2], [1, 2, 0], [0, 3, 3], [3, 2, 2]], 4, 0, 2), [[-200, 0], [0, -100], [200, 0], [0, 100]]),
      ),
      transcript(aStarAdapter, "No route", spotted(lettered([[0, 1, 3], [2, 1, 1]], 3, 0, 2, { directed: true }), [[-150, 0], [0, 0], [150, 0]])),
      transcript(
        aStarAdapter, "A negative edge",
        spotted(lettered([[0, 1, 2], [0, 2, 5], [2, 1, -4], [1, 3, 1]], 4, 0, 3, { directed: true }), [[-150, 0], [0, -100], [0, 100], [150, 0]]),
      ),
      transcript(aStarAdapter, "Start is the destination", spotted(lettered([[0, 1, 3]], 2, 0, 0), [[0, 0], [150, 0]])),
      transcript(
        aStarAdapter, "Mixed edges: one-way and two-way",
        spotted(lettered([[0, 1, 3, "undirected"], [1, 2, 2, "directed"], [0, 3, 2, "directed"], [3, 2, 4, "undirected"]], 4, 0, 2), [[-150, 0], [0, -100], [150, 0], [0, 100]]),
      ),
      transcript(aStarAdapter, "The Weighted graph the app generates", appPlaced(generateWeighted(), 1, 12)),
      // The landing page's graph is the standard graph at three quarters of its size: the same guesses.
      transcript(aStarAdapter, "The landing page's graph", placedAsPage(pageGraph(landing.aStar, landing.aStar.points!))),
      transcript(aStarAdapter, "The landing page's experiment: A – B weighs 0", placedAsPage(landing.aStar.limits.experiment.graph(true))),
      // The standard run again, step by step in parts.
      partsTranscript(aStarAdapter, "Standard graph: the one the app opens with", standard),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/astar.md");
  });

  it("Bellman-Ford", async () => {
    const text = golden(
      "Bellman-Ford",
      transcript(bellmanFordAdapter, "Standard graph", lettered(STANDARD, 6, 0, 5)),
      questionTranscript("Standard graph", lettered(STANDARD, 6, 0, 5)),
      transcript(bellmanFordAdapter, "A negative edge", experiment(landing.bellmanFord, true)),
      questionTranscript("A negative edge", experiment(landing.bellmanFord, true)),
      transcript(bellmanFordAdapter, "A negative cycle", lettered([[0, 1, 1], [1, 2, -2], [2, 1, 1]], 3, 0, 2, { directed: true })),
      transcript(bellmanFordAdapter, "No route", lettered([[0, 1, 3], [2, 1, 1]], 3, 0, 2, { directed: true })),
      transcript(bellmanFordAdapter, "Parallel edges", lettered([[0, 1, 2], [1, 0, 5], [1, 0, 7], [1, 2, 1], [3, 2, 1], [3, 2, 4]], 4, 0, 2, { directed: true })),
      transcript(bellmanFordAdapter, "Parallel edges, one of them improves", lettered([[0, 1, 6], [0, 1, 9], [0, 1, 5], [0, 1, 7]], 2, 0, 1, { directed: true })),
      transcript(bellmanFordAdapter, "Parallel edges around another change", lettered([[0, 1, 1], [0, 1, 5], [0, 2, 1], [0, 1, 5]], 3, 0, 1, { directed: true })),
      transcript(bellmanFordAdapter, "Parallel edges in a negative cycle", lettered([[0, 1, 1], [1, 2, -2], [2, 1, 1], [2, 1, 3]], 3, 0, 1, { directed: true })),
      transcript(
        bellmanFordAdapter, "A negative cycle away from the route",
        lettered([[0, 1, 1], [1, 2, 1], [0, 3, -1], [3, 4, -1], [4, 3, -1]], 5, 0, 2, { directed: true }),
      ),
      transcript(bellmanFordAdapter, "One two-way negative edge", lettered([[0, 1, -3]], 2, 0, 1)),
      transcript(bellmanFordAdapter, "Start is the destination", lettered([[0, 1, 3], [1, 2, -1]], 3, 0, 0, { directed: true })),
      transcript(bellmanFordAdapter, "Start is the destination, on a negative cycle", lettered([[0, 1, 2], [1, 0, -3]], 2, 0, 0, { directed: true })),
      transcript(bellmanFordAdapter, "The graph the app generates", generated(generateWeighted(), 1, 12)),
      questionTranscript("The graph the app generates", generated(generateWeighted(), 1, 12)),
      // The standard run again, step by step in parts.
      partsTranscript(bellmanFordAdapter, "Standard graph", lettered(STANDARD, 6, 0, 5)),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/bellman-ford.md");
  });

  it("BFS", async () => {
    const text = golden(
      "BFS",
      transcript(bfsAdapter, "Standard graph", lettered(STANDARD, 6, 0, undefined, unweighted)),
      wrongPickTranscript(bfsAdapter, "Standard graph, C before B", lettered(STANDARD, 6, 0, undefined, unweighted), [0, 2]),
      transcript(bfsAdapter, "Disconnected graph", lettered([[0, 1, 1], [2, 3, 1]], 4, 0, undefined, unweighted)),
      transcript(bfsAdapter, "Same graph, two orders: from A", experiment(landing.bfs, false)),
      transcript(bfsAdapter, "Same graph, two orders: from F", experiment(landing.bfs, true)),
      // The standard run again, step by step in parts.
      partsTranscript(bfsAdapter, "Standard graph", lettered(STANDARD, 6, 0, undefined, unweighted)),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/bfs.md");
  });

  it("DFS", async () => {
    const text = golden(
      "DFS",
      transcript(dfsAdapter, "Standard graph", lettered(STANDARD, 6, 0, undefined, unweighted)),
      wrongPickTranscript(dfsAdapter, "Standard graph, C before B", lettered(STANDARD, 6, 0, undefined, unweighted), [0, 2]),
      transcript(dfsAdapter, "Disconnected graph", lettered([[0, 1, 1], [2, 3, 1]], 4, 0, undefined, unweighted)),
      transcript(dfsAdapter, "Same graph, two orders: from A", experiment(landing.dfs, false)),
      transcript(dfsAdapter, "Same graph, two orders: from F", experiment(landing.dfs, true)),
      // The standard run again, step by step in parts.
      partsTranscript(dfsAdapter, "Standard graph", lettered(STANDARD, 6, 0, undefined, unweighted)),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/dfs.md");
  });

  it("BFS pathfinding", async () => {
    const text = golden(
      "BFS pathfinding",
      transcript(bfsPathfindingAdapter, "Standard graph", lettered(STANDARD, 6, 0, 5, unweighted)),
      transcript(bfsPathfindingAdapter, "Weights it does not see", experiment(landing.bfsPathfinding, true)),
      transcript(bfsPathfindingAdapter, "No route", lettered([[0, 1, 1], [2, 1, 1]], 3, 0, 2, { directed: true, weighted: false })),
      transcript(bfsPathfindingAdapter, "Start is the destination", lettered([[0, 1, 1]], 2, 0, 0, unweighted)),
      // The standard run again, step by step in parts.
      partsTranscript(bfsPathfindingAdapter, "Standard graph", lettered(STANDARD, 6, 0, 5, unweighted)),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/bfs-pathfinding.md");
  });

  it("DFS pathfinding", async () => {
    const text = golden(
      "DFS pathfinding",
      transcript(dfsPathfindingAdapter, "Standard graph", lettered(STANDARD, 6, 0, 5, unweighted)),
      transcript(dfsPathfindingAdapter, "A longer route than needed", experiment(landing.dfsPathfinding, true)),
      transcript(dfsPathfindingAdapter, "No route", lettered([[0, 1, 1], [2, 1, 1]], 3, 0, 2, { directed: true, weighted: false })),
      // The standard run again, step by step in parts.
      partsTranscript(dfsPathfindingAdapter, "Standard graph", lettered(STANDARD, 6, 0, 5, unweighted)),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/dfs-pathfinding.md");
  });

  it("Cycle detection", async () => {
    const text = golden(
      "Cycle detection",
      transcript(cycleDetectionAdapter, "Standard graph", lettered(CYCLE_STANDARD, 6, 0, undefined, { directed: true, weighted: false })),
      transcript(cycleDetectionAdapter, "One edge makes a cycle", experiment(landing.cycleDetection, true)),
      transcript(cycleDetectionAdapter, "No cycle", experiment(landing.cycleDetection, false)),
      transcript(cycleDetectionAdapter, "Undirected", lettered([[0, 1, 1], [1, 2, 1], [2, 0, 1]], 3, 0, undefined, unweighted)),
      transcript(
        cycleDetectionAdapter, "The cycle is in another part",
        lettered([[0, 1, 1], [2, 3, 1], [3, 2, 1]], 4, 0, undefined, { directed: true, weighted: false }),
      ),
      transcript(cycleDetectionAdapter, "Parallel edges", lettered([[0, 1, 1], [0, 2, 1], [2, 1, 1], [2, 1, 1], [2, 0, 1], [2, 1, 1]], 3, 0, undefined, { directed: true, weighted: false })),
      transcript(cycleDetectionAdapter, "The graph the app generates", generated(generateCycleWithDeadEnd(), 1)),
      transcript(
        cycleDetectionAdapter, "Mixed: the loop closes at a node already done",
        lettered([[0, 2, 1, "undirected"], [0, 1, 1, "directed"], [1, 2, 1, "undirected"]], 3, 0, undefined, unweighted),
      ),
      transcript(
        cycleDetectionAdapter, "Mixed: a directed and an undirected edge between the same two nodes",
        lettered([[0, 1, 1, "undirected"], [0, 1, 1, "directed"]], 2, 0, undefined, unweighted),
      ),
      transcript(
        cycleDetectionAdapter, "Mixed: no cycle",
        lettered([[0, 1, 1, "undirected"], [1, 2, 1, "directed"], [0, 2, 1, "directed"]], 3, 0, undefined, unweighted),
      ),
      // The standard run again, step by step in parts.
      partsTranscript(cycleDetectionAdapter, "Standard graph", lettered(CYCLE_STANDARD, 6, 0, undefined, { directed: true, weighted: false })),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/cycle-detection.md");
  });

  it("Prim's", async () => {
    const text = golden(
      "Prim's",
      transcript(primsAdapter, "Standard graph", lettered(STANDARD, 6, 0)),
      transcript(primsAdapter, "Disconnected graph", experiment(landing.prims, true)),
      transcript(primsAdapter, "Parallel edges", lettered([[0, 1, 6], [0, 1, 9], [0, 1, 5], [0, 2, 1], [2, 1, 1], [2, 1, 9]], 3, 0)),
      transcript(primsAdapter, "Parallel edges that cost the same", lettered([[0, 1, 3], [0, 2, 1], [2, 1, 9], [2, 1, 9], [2, 3, 1], [2, 3, 4], [2, 3, 4]], 4, 0)),
      transcript(primsAdapter, "A long tree: counted, not named", lettered([[0, 1, 2], [1, 2, 2], [2, 3, 2], [3, 4, 2], [4, 5, 2], [5, 6, 2], [0, 6, 3]], 7, 0)),
      transcript(primsAdapter, "Directed edges", lettered([[0, 1, 3]], 2, 0, undefined, { directed: true }), false),
      // The standard run again, step by step in parts.
      partsTranscript(primsAdapter, "Standard graph", lettered(STANDARD, 6, 0)),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/prims.md");
  });

  it("Topological sort", async () => {
    const directed = { directed: true, weighted: false };
    // The graph the app opens with (`generateTopologicalDag`): the same nodes, edges and order.
    const dag = lettered([[0, 2, 1], [0, 3, 1], [1, 3, 1], [2, 4, 1], [3, 4, 1], [3, 5, 1]], 6, 0, undefined, directed);
    const text = golden(
      "Topological sort",
      transcript(topologicalSortAdapter, "Standard DAG", dag),
      transcript(topologicalSortAdapter, "Standard DAG, steered to B first", dag, true, [1]),
      transcript(topologicalSortAdapter, "A node on its own", lettered([[0, 1, 1], [1, 2, 1]], 4, 0, undefined, directed)),
      transcript(topologicalSortAdapter, "Parallel edges", lettered([[0, 1, 1], [0, 1, 1], [1, 2, 1]], 3, 0, undefined, directed)),
      transcript(topologicalSortAdapter, "A cycle", lettered([[0, 1, 1], [1, 2, 1], [2, 0, 1], [2, 3, 1]], 4, 0, undefined, directed), false),
      transcript(topologicalSortAdapter, "A node with an edge to itself", lettered([[0, 1, 1], [1, 1, 1]], 2, 0, undefined, directed), false),
      transcript(
        topologicalSortAdapter, "A two-way edge",
        lettered([[0, 1, 1, "directed"], [1, 2, 1, "undirected"]], 3, 0, undefined, { weighted: false }), false,
      ),
      transcript(topologicalSortAdapter, "The landing page's graph", ownGraph(landing.topologicalSort)),
      transcript(topologicalSortAdapter, "The landing page's experiment: an edge from F back to B", experiment(landing.topologicalSort, true)),
      // The standard run again, step by step in parts.
      partsTranscript(topologicalSortAdapter, "Standard DAG", dag),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/topological-sort.md");
  });

  it("Kruskal's", async () => {
    // The graph the app opens with (`generateKruskalGraph`): the same nodes, edges and order.
    const standard = lettered([[0, 1, 5], [0, 2, 3], [2, 1, 2], [1, 3, 6], [2, 4, 10], [3, 4, 3], [3, 5, 4], [4, 5, 7]], 6, 0);
    const text = golden(
      "Kruskal's",
      transcript(kruskalAdapter, "Standard graph", standard),
      // The list starts B – C at 2, then A – C and D – E at 3: the second decision is the tie.
      transcript(kruskalAdapter, "Standard graph, steered to D – E first", standard, true, [0, 2]),
      transcript(kruskalAdapter, "A graph in two pieces: a forest", lettered([[0, 1, 4], [0, 2, 2], [2, 1, 1], [3, 4, 2], [3, 5, 3], [4, 5, 6]], 6, 0)),
      transcript(kruskalAdapter, "A node on its own: a tree of one node", lettered([[0, 1, 3], [1, 2, 2], [0, 2, 3]], 4, 0)),
      transcript(kruskalAdapter, "Negative weights are fine: the cheapest edge is still the most negative", lettered([[0, 1, -2], [1, 2, 4], [0, 2, -1], [2, 3, 0]], 4, 0)),
      transcript(kruskalAdapter, "Parallel edges and an edge to itself", lettered([[0, 1, 6], [0, 1, 3], [1, 1, 1], [1, 2, 3], [0, 2, 3]], 3, 0)),
      transcript(
        kruskalAdapter, "Many edges tie: counted, not named, as is a long tree",
        lettered([[0, 1, 2], [1, 2, 2], [2, 3, 2], [3, 4, 2], [4, 5, 2], [5, 6, 2], [0, 6, 3]], 7, 0),
      ),
      transcript(kruskalAdapter, "Directed edges", lettered([[0, 1, 3]], 2, 0, undefined, { directed: true }), false),
      transcript(kruskalAdapter, "Mixed edges", lettered([[0, 1, 3, "undirected"], [1, 2, 2, "directed"]], 3, 0), false),
      transcript(kruskalAdapter, "The landing page's graph", ownGraph(landing.kruskal)),
      transcript(kruskalAdapter, "The landing page's experiment: the graph cut in two", experiment(landing.kruskal, true)),
      // The standard run again, step by step in parts.
      partsTranscript(kruskalAdapter, "Standard graph", standard),
    );
    await expect(text).toMatchFileSnapshot("./__golden__/kruskal.md");
  });
});

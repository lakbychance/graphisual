import type { LiveConfig } from "./types";
import {
  COMPACT, edgesOf, FOUR, negativeEdge, NO_START, nodesAt, PLAIN_EDGES, ROUTE_TABLE, TRAVERSAL_TABLE, twoOrders, WEIGHTED_EDGES,
} from "./shared";

export const dijkstra: LiveConfig = {
  algorithmId: "dijkstra",
  kind: "route",
  weighted: true,
  headline: ["Dijkstra's algorithm", "visualizer"],
  edges: WEIGHTED_EDGES,
  ledger: "distance",
  steps: { ready: [0, 1], explore: [3, 4], found: [2, 5], answer: [5], changes: { visit: [2] } },
  specs: [
    { label: "Time", value: "O((V + E) log V)", note: "with a binary heap" },
    { label: "Space", value: "O(V)", note: "distances and queue" },
    { label: "Graph", value: "Weighted", note: "no negative edges" },
    { label: "Structure", value: "Priority queue", note: "smallest distance first" },
  ],
  limits: {
    heading: "What it costs, and where it fails",
    here: "Dijkstra's",
    table: ROUTE_TABLE,
    experiment: negativeEdge(
      [{ name: "Dijkstra's", algorithmId: "dijkstra" }, { name: "Bellman-Ford", algorithmId: "bellman-ford" }],
      "Dijkstra's settles a node once and never revisits it. Make one edge negative and that shortcut fails: B is settled before the cheaper way in through C has been seen.",
    ),
  },
};

export const bellmanFord: LiveConfig = {
  algorithmId: "bellman-ford",
  kind: "route",
  weighted: true,
  headline: ["Bellman-Ford algorithm", "visualizer"],
  edges: WEIGHTED_EDGES,
  ledger: "distance",
  steps: { ready: [0], explore: [1, 2], found: [1, 2], answer: [3] },
  specs: [
    { label: "Time", value: "O(V · E)", note: "every edge, V − 1 times" },
    { label: "Space", value: "O(V)", note: "one distance per node" },
    { label: "Graph", value: "Weighted", note: "negative edges allowed" },
    { label: "Structure", value: "Distance table", note: "relaxed until it settles" },
  ],
  limits: {
    heading: "What it costs, and what that buys",
    here: "Bellman-Ford",
    table: ROUTE_TABLE,
    experiment: {
      ...negativeEdge(
        [{ name: "Bellman-Ford", algorithmId: "bellman-ford" }, { name: "Dijkstra's", algorithmId: "dijkstra" }],
        "Bellman-Ford never treats a distance as final. It keeps relaxing every edge, so a negative edge found late still corrects what came before. Dijkstra's is faster, and gets this graph wrong.",
      ),
      title: "See what the extra work buys",
    },
  },
};

export const bfs: LiveConfig = {
  algorithmId: "bfs",
  kind: "traversal",
  weighted: false,
  headline: ["BFS", "visualizer"],
  edges: PLAIN_EDGES,
  ledger: "order",
  steps: { ready: [0, 1], explore: [2, 3, 4], found: [2, 3, 4], answer: [5], changes: { visit: [2], add: [3, 4] } },
  specs: [
    { label: "Time", value: "O(V + E)", note: "each node once, each edge from each end" },
    { label: "Space", value: "O(V)", note: "the queue" },
    { label: "Graph", value: "Any", note: "edge weights are ignored" },
    { label: "Structure", value: "Queue", note: "first in, first out" },
  ],
  limits: {
    heading: "What it costs, and how it differs from DFS",
    here: "BFS",
    table: TRAVERSAL_TABLE,
    experiment: twoOrders([{ name: "BFS", algorithmId: "bfs" }, { name: "DFS", algorithmId: "dfs" }]),
  },
};

export const dfs: LiveConfig = {
  algorithmId: "dfs",
  kind: "traversal",
  weighted: false,
  headline: ["DFS", "visualizer"],
  edges: PLAIN_EDGES,
  ledger: "order",
  steps: { ready: [0], explore: [1, 2], found: [1, 2], answer: [5], changes: { visit: [1], add: [2], moved: [3], backtrack: [4] } },
  specs: [
    { label: "Time", value: "O(V + E)", note: "each node once, each edge from each end" },
    { label: "Space", value: "O(V)", note: "the stack" },
    { label: "Graph", value: "Any", note: "edge weights are ignored" },
    { label: "Structure", value: "Stack", note: "last in, first out" },
  ],
  limits: {
    heading: "What it costs, and how it differs from BFS",
    here: "DFS",
    table: TRAVERSAL_TABLE,
    experiment: twoOrders([{ name: "DFS", algorithmId: "dfs" }, { name: "BFS", algorithmId: "bfs" }]),
  },
};

export const bfsPathfinding: LiveConfig = {
  algorithmId: "bfs-pathfinding",
  kind: "route",
  weighted: false,
  headline: ["BFS pathfinding", "visualizer"],
  edges: PLAIN_EDGES,
  ledger: "order",
  steps: { ready: [0, 1], explore: [2, 3, 4], found: [2], answer: [2], changes: { visit: [2], add: [3, 4] } },
  specs: [
    { label: "Time", value: "O(V + E)", note: "stops early at the target" },
    { label: "Space", value: "O(V)", note: "queue and parents" },
    { label: "Graph", value: "Unweighted", note: "it counts edges, not weights" },
    { label: "Structure", value: "Queue", note: "first in, first out" },
  ],
  limits: {
    heading: "What it costs, and where it fails",
    here: "BFS pathfinding",
    table: ROUTE_TABLE,
    experiment: {
      title: "Break it yourself",
      text: "BFS finds the route with the fewest edges. That is the shortest route only while every edge costs the same. Give the edges weights and it still counts edges, so a cheaper route with more hops is missed.",
      toggle: "The edges have weights",
      initial: true,
      weighted: (on) => on,
      runs: [{ name: "BFS pathfinding", algorithmId: "bfs-pathfinding" }, { name: "Dijkstra's", algorithmId: "dijkstra" }],
      graph: (on) => ({ start: 0, end: 5, nodes: nodesAt(COMPACT), edges: edgesOf(on ? WEIGHTED_EDGES : PLAIN_EDGES) }),
    },
  },
};

export const dfsPathfinding: LiveConfig = {
  algorithmId: "dfs-pathfinding",
  kind: "route",
  weighted: false,
  headline: ["DFS pathfinding", "visualizer"],
  edges: PLAIN_EDGES,
  ledger: "order",
  steps: { ready: [0], explore: [1, 3], found: [2], answer: [5], changes: { visit: [1], add: [3], moved: [3] } },
  specs: [
    { label: "Time", value: "O(V + E)", note: "stops early at the target" },
    { label: "Space", value: "O(V)", note: "the stack, one entry per node" },
    { label: "Graph", value: "Any", note: "edge weights are ignored" },
    { label: "Structure", value: "Stack", note: "last in, first out" },
  ],
  limits: {
    heading: "What it costs, and where it fails",
    here: "DFS pathfinding",
    table: ROUTE_TABLE,
    experiment: {
      title: "Break it yourself",
      text: "DFS commits to the first branch it tries and returns the first route that reaches the target. Join E to D and a two-edge route opens up through E. DFS still returns the three-edge route through B and C, because B was the first branch it tried.",
      toggle: "An edge joins E and D",
      initial: true,
      weighted: () => false,
      measure: "edges",
      runs: [{ name: "DFS pathfinding", algorithmId: "dfs-pathfinding" }, { name: "BFS pathfinding", algorithmId: "bfs-pathfinding" }],
      graph: (on) => ({
        start: 0, end: 3, nodes: nodesAt([[70, 150], [190, 60], [350, 60], [470, 150], [270, 240]]),
        edges: edgesOf(on ? [[0, 1, 1], [1, 2, 1], [2, 3, 1], [0, 4, 1], [4, 3, 1]] : [[0, 1, 1], [1, 2, 1], [2, 3, 1], [0, 4, 1]]),
      }),
    },
  },
};

export const prims: LiveConfig = {
  algorithmId: "prims",
  kind: "tree",
  weighted: true,
  headline: ["Prim's algorithm", "visualizer"],
  edges: WEIGHTED_EDGES,
  ledger: "order",
  steps: { ready: [0, 1], explore: [4], found: [2, 3, 4], answer: [5], changes: { visit: [2, 3] } },
  specs: [
    { label: "Time", value: "O((V + E) log V)", note: "with a binary heap" },
    { label: "Space", value: "O(V)", note: "the tree and queue" },
    { label: "Graph", value: "Weighted, undirected", note: "spans the start's piece" },
    { label: "Structure", value: "Priority queue", note: "cheapest edge first" },
  ],
  limits: {
    heading: "What it costs, and where it fails",
    here: "Prim's",
    table: {
      title: "Prim's next to Kruskal's",
      columns: ["Algorithm", "How the tree grows", "Structure", "Time"],
      mono: 2,
      rows: [
        { name: "Prim's", cells: ["Outward from one start node", "Priority queue", "O((V + E) log V)"] },
        { name: "Kruskal's", cells: ["Cheapest edges anywhere, merging small trees", "Union-find", "O(E log E)"] },
      ],
    },
    experiment: {
      title: "Break it yourself",
      text: "Prim's grows one tree outward from its start node, so it can only join what that node can reach. Cut the graph in two and each start spans its own half. Joined up, both starts build a tree of the same total weight.",
      toggle: "The graph is cut in two",
      initial: true,
      weighted: () => true,
      runs: [{ name: "Starting at A", algorithmId: "prims" }, { name: "Starting at F", algorithmId: "prims", start: 5 }],
      graph: (on) => ({
        start: 0, nodes: nodesAt(COMPACT),
        edges: edgesOf(on ? WEIGHTED_EDGES.filter(([a, b]) => !(a === 1 && b === 3) && !(a === 2 && b === 4)) : WEIGHTED_EDGES),
      }),
    },
  },
};

export const cycleDetection: LiveConfig = {
  algorithmId: "cycle-detection",
  kind: "cycle",
  weighted: false,
  directed: true,
  headline: ["Cycle detection", "in graphs"],
  edges: [[0, 1, 1], [0, 2, 1], [1, 3, 1], [3, 4, 1], [4, 2, 1], [2, 1, 1], [3, 5, 1], [4, 5, 1]],
  ledger: "order",
  steps: { ready: [0], explore: [0, 1], found: [2], answer: [2], changes: { backtrack: [3] } },
  specs: [
    { label: "Time", value: "O(V + E)", note: "longer when edges are mixed" },
    { label: "Space", value: "O(V)", note: "the recursion stack" },
    { label: "Graph", value: "Directed or undirected", note: "the check differs slightly" },
    { label: "Structure", value: "Recursion stack", note: "nodes still being explored" },
  ],
  limits: {
    heading: "What it costs, and what counts as a cycle",
    here: "Directed",
    table: {
      title: "The check depends on the graph",
      columns: ["Graph", "A cycle is", "Time"],
      mono: 1,
      rows: [
        { name: "Directed", cells: ["An edge back to a node that is still being explored", "O(V + E)"] },
        { name: "Undirected", cells: ["An edge to a visited node that is not the one you came from", "O(V + E)"] },
      ],
    },
    experiment: {
      title: "Make one, break one",
      text: "In a directed graph the direction of a single edge decides it. Pointing from C back to A closes a loop through B. Turn it around and the same four nodes have no cycle at all.",
      toggle: "The edge points from C back to A",
      initial: true,
      weighted: () => false,
      runs: [{ name: "Cycle detection", algorithmId: "cycle-detection" }],
      graph: (on) => ({
        start: 0, nodes: nodesAt(FOUR),
        edges: edgesOf([[0, 1, 1], [1, 2, 1], [1, 3, 1], on ? [2, 0, 1] : [0, 2, 1]], true),
      }),
    },
  },
};

/** The topological sort page's DAG: the order starts in the middle, at C, and is not the names' order. */
const DAG_EDGES: Array<[number, number, number]> = [[0, 1, 1], [2, 0, 1], [2, 1, 1], [1, 3, 1], [2, 4, 1], [4, 3, 1], [3, 5, 1], [4, 5, 1]];

export const topologicalSort: LiveConfig = {
  algorithmId: "topological-sort",
  kind: "sort",
  weighted: false,
  directed: true,
  headline: ["Topological sort", "visualizer"],
  edges: DAG_EDGES,
  ledger: "distance",
  steps: { ready: [0], explore: [3], found: [], answer: [5], changes: { enter: [1], visit: [2], lower: [3], "lower-queue": [3, 4] } },
  specs: [
    { label: "Time", value: "O(V + E)", note: "each node and edge once" },
    { label: "Space", value: "O(V)", note: "the counts and the ready list" },
    { label: "Graph", value: "Directed, no cycle", note: "a DAG" },
    { label: "Structure", value: "Ready list", note: "first in, first out" },
  ],
  limits: {
    heading: "What it costs, and where it fails",
    here: "Kahn's algorithm",
    table: {
      title: "Two ways to sort a DAG",
      columns: ["Algorithm", "How the order is built", "Structure", "Time"],
      mono: 2,
      rows: [
        { name: "Kahn's algorithm", cells: ["Front to back: take a node nothing points into", "Ready list", "O(V + E)"] },
        { name: "Depth-first", cells: ["Back to front: list each node as DFS finishes it, then reverse", "Stack", "O(V + E)"] },
      ],
    },
    experiment: {
      title: "Break it yourself",
      text: "Kahn's algorithm only takes a node once nothing left points into it. Point F back at B and B, D and F wait on each other round a loop, B → D → F → B. The ready list runs dry with all three still waiting, so there is no order.",
      toggle: "An edge points from F back to B",
      initial: true,
      weighted: () => false,
      runs: [{ name: "Topological sort", algorithmId: "topological-sort" }],
      graph: (on) => ({ start: NO_START, nodes: nodesAt(COMPACT), edges: edgesOf(on ? [...DAG_EDGES, [5, 1, 1]] : DAG_EDGES, true) }),
    },
  },
};

/** Kruskal's page graph: the classic six nodes with the app's own Kruskal weights (`generateKruskalGraph`). */
const KRUSKAL_EDGES: Array<[number, number, number]> = [[0, 1, 5], [0, 2, 3], [2, 1, 2], [1, 3, 6], [2, 4, 10], [3, 4, 3], [3, 5, 4], [4, 5, 7]];

export const kruskal: LiveConfig = {
  algorithmId: "kruskal",
  kind: "forest",
  weighted: true,
  headline: ["Kruskal's algorithm", "visualizer"],
  edges: KRUSKAL_EDGES,
  ledger: "order",
  steps: { ready: [0], explore: [2], found: [], answer: [5], changes: { groups: [1], union: [2, 3], closes: [2, 4] } },
  specs: [
    { label: "Time", value: "O(E log E)", note: "sorting the edges" },
    { label: "Space", value: "O(V + E)", note: "the sorted edges and groups" },
    { label: "Graph", value: "Weighted, undirected", note: "spans every piece" },
    { label: "Structure", value: "Union-find", note: "which group each node is in" },
  ],
  limits: {
    heading: "What it costs, and where it differs",
    here: "Kruskal's",
    table: {
      title: "Kruskal's next to Prim's",
      columns: ["Algorithm", "How the tree grows", "Structure", "Time"],
      mono: 2,
      rows: [
        { name: "Kruskal's", cells: ["Cheapest edges anywhere, merging small trees", "Union-find", "O(E log E)"] },
        { name: "Prim's", cells: ["Outward from one start node", "Priority queue", "O((V + E) log V)"] },
      ],
    },
    experiment: {
      title: "Break it yourself",
      text: "Kruskal's has no start node: it takes the cheapest edge left wherever it is. Cut the graph in two and it still reaches every node, building one tree for each piece, a spanning forest. Prim's, grown from one start, would cover only that start's half.",
      toggle: "The graph is cut in two",
      initial: true,
      weighted: () => true,
      runs: [{ name: "Kruskal's", algorithmId: "kruskal" }],
      graph: (on) => ({
        start: NO_START, nodes: nodesAt(COMPACT),
        edges: edgesOf(on ? KRUSKAL_EDGES.filter(([a, b]) => !(a === 1 && b === 3) && !(a === 2 && b === 4)) : KRUSKAL_EDGES),
      }),
    },
  },
};

/**
 * A*'s page graph: the app's own A* graph (`generateAStarGraph`) at three quarters of its size, so its
 * guesses are the app's. B and C sit behind the start, A; the target, G, is on the right.
 */
const ASTAR_POINTS: Array<[number, number]> = [[190, 150], [100, 60], [100, 240], [280, 60], [280, 240], [370, 150], [460, 150]];
const ASTAR_EDGES: Array<[number, number, number]> = [[0, 1, 3], [0, 2, 3], [0, 3, 4], [0, 4, 4], [1, 3, 7], [2, 4, 7], [3, 5, 4], [4, 5, 3], [5, 6, 3]];

export const aStar: LiveConfig = {
  algorithmId: "astar",
  kind: "route",
  weighted: true,
  headline: ["A* search", "visualizer"],
  points: ASTAR_POINTS,
  edges: ASTAR_EDGES,
  ledger: "distance",
  steps: { ready: [0], explore: [2], found: [2, 3], answer: [5], changes: { enter: [1], visit: [2], "lower-queue": [4] } },
  specs: [
    { label: "Time", value: "O((V + E) log V)", note: "like Dijkstra's, at worst" },
    { label: "Space", value: "O(V)", note: "costs, guesses and queue" },
    { label: "Graph", value: "Weighted", note: "no negative edges" },
    { label: "Structure", value: "Priority queue", note: "least f = g + h first" },
  ],
  limits: {
    heading: "What it costs, and what the guess buys",
    here: "A* search",
    table: {
      title: "A* next to Dijkstra's",
      columns: ["Algorithm", "Takes next", "Edge weights", "Time"],
      mono: 2,
      rows: [
        { name: "A* search", cells: ["The least cost so far plus guess, f = g + h", "Non-negative only", "O((V + E) log V)"] },
        { name: "Dijkstra's", cells: ["The least cost so far, in every direction", "Non-negative only", "O((V + E) log V)"] },
      ],
    },
    experiment: {
      title: "Take the guess away",
      text: "A* guesses each node's cost to G from its straight-line distance, scaled by the cheapest cost per length of any edge, so no guess overshoots. The guesses keep it from settling B and C, which lead away from G. Make A – B weigh 0 and that scale is 0: every guess is 0, and A* settles every node, just as Dijkstra's does.",
      toggle: "A – B weighs 0",
      initial: false,
      weighted: () => true,
      settled: true,
      runs: [{ name: "A* search", algorithmId: "astar" }, { name: "Dijkstra's", algorithmId: "dijkstra" }],
      graph: (on) => ({
        start: 0, end: 6, nodes: nodesAt(ASTAR_POINTS),
        edges: edgesOf(on ? ASTAR_EDGES.map(([a, b, w]) => [a, b, a === 0 && b === 1 ? 0 : w] as [number, number, number]) : ASTAR_EDGES),
      }),
    },
  },
};

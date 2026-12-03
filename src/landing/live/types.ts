import type { Change } from "../run";

export interface LabNode { id: number; label: string; x: number; y: number }
export interface LabEdge { from: number; to: number; weight: number; directed?: boolean }
/**
 * A page's small graph. `end` is set for pathfinding algorithms only. `start` is -1 (no node) for
 * the algorithms that work on the whole graph (`NO_START`).
 */
export interface LabGraph { nodes: LabNode[]; edges: LabEdge[]; start: number; end?: number }

/**
 * What the algorithm produces, which decides how a run is summarised: a route, a visit order, a tree
 * grown from a start, a cycle, a topological order (`sort`), or Kruskal's tree for each piece (`forest`).
 */
export type Kind = "route" | "traversal" | "tree" | "cycle" | "sort" | "forest";

/** Indexes of the how-it-works steps lit in each part of a run. */
export interface PhaseMap {
  ready: number[];
  explore: number[];
  /** The frame where the destination, or a cycle, is found. */
  found: number[];
  answer: number[];
  /**
   * While exploring, the steps lit by what a step does, where that is not the same for every step
   * (see `Change`); a step of another kind lights `explore`.
   */
  changes?: Partial<Record<Change, number[]>>;
}

export interface Spec { label: string; value: string; note: string }

export interface CompareTable {
  title: string;
  columns: string[];
  /** Index of a cell column set in the code face (for complexities). */
  mono?: number;
  rows: Array<{ name: string; cells: string[] }>;
}

/** A small experiment with one switch, run by one or two algorithms side by side. */
export interface Experiment {
  title: string;
  text: string;
  toggle: string;
  initial: boolean;
  graph: (on: boolean) => LabGraph;
  /** Whether edge weights are drawn for a given switch position. */
  weighted: (on: boolean) => boolean;
  /** How two routes are compared: by total weight, or by number of edges. */
  measure?: "cost" | "edges";
  /** Say how many nodes each run settled (a route search that stops at its target). */
  settled?: boolean;
  runs: Array<{ name: string; algorithmId: string; start?: number }>;
}

/** Everything that makes an algorithm's page live: its graph, code and experiment. */
export interface LiveConfig {
  algorithmId: string;
  kind: Kind;
  /** Edges carry weights that matter (drawn, and editable in the hero). */
  weighted: boolean;
  directed?: boolean;
  /** The headline's two lines. */
  headline: [string, string];
  /** Where the hero's nodes sit, lettered A, B, C… in this order (the six-node `COMPACT` layout when left out). A route ends at the last. */
  points?: Array<[number, number]>;
  /** Hero edges between node indexes: [from, to, weight]. */
  edges: Array<[number, number, number]>;
  /** What the table under the steps shows: best distance, or visit order. */
  ledger: "distance" | "order";
  steps: PhaseMap;
  specs: Spec[];
  limits: { heading: string; experiment: Experiment; table: CompareTable; here: string };
}

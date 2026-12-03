/**
 * Algorithm events: what an algorithm did, one fact at a time.
 *
 * Adapters report events instead of highlight instructions. One pure reducer
 * (`frame.ts`) turns them into frames, and narration templates (`narration.ts`)
 * turn them into words. Every event names the pseudocode line it executes and
 * the iteration it belongs to; `steps.ts` cuts a run into steps of one change each,
 * and a check that changes nothing joins a change of its own iteration. Where the run could go more
 * than one way it reports a `decide` event, and a policy picks the way (`choices.ts`).
 */

/** Tags every event carries. */
interface Tagged {
  /** Index into the algorithm's pseudocode. */
  line: number;
  /** Iteration the event belongs to. Events of one iteration share a group; groups only increase. */
  group: number;
}

/**
 * The run begins at `node`, with its value if the algorithm keeps one. Algorithms with a frontier
 * begin with an enqueue instead. A later start (group > 0) restarts the search in a part of the
 * graph the earlier searches did not reach.
 */
export interface StartEvent extends Tagged {
  type: "start";
  node: number;
  value?: number;
}

/**
 * The run begins by counting a value for every node at once: topological sort counts the edges
 * pointing into each node. Nodes left out have no value.
 */
export interface CountEvent extends Tagged {
  type: "count";
  counts: Array<{ node: number; value: number }>;
}

/**
 * Kruskal's begins by listing every edge once, cheapest first, edges that cost the same in name
 * order (each by its two ends' names, the end first by name as `from`; a self-loop has one end).
 * Its other events name an edge by its place in this list.
 */
export interface EdgesEvent extends Tagged {
  type: "edges";
  edges: WeightedEdge[];
}

/**
 * A* guesses each node's remaining cost to `target` (its h), once, before it starts: `guesses` holds
 * every node's guess, in name order. A guess is the node's straight-line distance to the target on
 * the canvas, scaled down so it never overshoots (see the A* adapter), rounded down to a whole number.
 * `zero`, when an edge weighs 0, is one such edge: the scale is then 0, so every guess is 0.
 */
export interface GuessEvent extends Tagged {
  type: "guess";
  target: number;
  guesses: Array<{ node: number; value: number }>;
  zero?: { from: number; to: number; directed: boolean };
}

/** Kruskal's puts every node in a group of its own: `nodes`, in name order. */
export interface GroupsEvent extends Tagged {
  type: "groups";
  nodes: number[];
}

/**
 * Kruskal's adds edge number `edge` of its list (from – to, at `weight`) to the tree: its ends were
 * in two different groups, `groups` (each in name order, `from`'s first), which become one. `tied`,
 * when the run could have added any of several edges here, lists them all (places in the list, this
 * one among them; the `decide` event before this one holds the same choice).
 */
export interface UnionEvent extends Tagged {
  type: "union";
  edge: number;
  from: number;
  to: number;
  weight: number;
  groups: [number[], number[]];
  tied?: number[];
}

/**
 * Kruskal's skips edge number `edge` of its list: its ends are in one group already, joined by
 * `path` (from `from` to `to` along the tree's edges; just `[from]` for a self-loop), so it would
 * close a loop.
 */
export interface ClosesEvent extends Tagged {
  type: "closes";
  edge: number;
  from: number;
  to: number;
  weight: number;
  path: number[];
}

/**
 * A node joins the frontier (queue, stack or priority queue), with its value if the algorithm keeps one.
 * `from` is the node whose edge discovered it (absent for the start). With `moved`, the node was
 * already waiting: it moves to the back of the frontier (the top of a stack) with `from` as its new parent.
 */
export interface EnqueueEvent extends Tagged {
  type: "enqueue";
  node: number;
  value?: number;
  from?: number;
  moved?: boolean;
}

/**
 * The edge from -> to was checked and gives `to` a better value: `old` becomes `next`.
 * With `queue`, `to` is put in the frontier at `next` (inserted, or moved up if already there).
 */
export interface RelaxEvent extends Tagged {
  type: "relax";
  from: number;
  to: number;
  weight: number;
  old: number;
  next: number;
  queue?: boolean;
}

/** Why a checked edge changed nothing. */
export type SkipReason =
  /** `to` is already final. */
  | "settled"
  /** Going through `from` is not shorter than what `to` already has. */
  | "not-shorter"
  /** `from` has no value yet (∞), so it has nothing to offer. */
  | "unreached"
  /** `to` is already waiting in the frontier. */
  | "queued"
  /** `to` was already visited. */
  | "visited"
  /** The edge is the undirected one the search just came in on. */
  | "parent";

/**
 * The edge from -> to was checked and changed nothing. `value` is what going through it would give.
 * `check` marks the extra pass that looks for a negative cycle once the distances should be final.
 */
export interface SkipEvent extends Tagged {
  type: "skip";
  from: number;
  to: number;
  weight?: number;
  reason: SkipReason;
  value?: number;
  /** What `to` already had. */
  current?: number;
  check?: boolean;
}

/**
 * `node` leaves the frontier and is final. `via` is the node it was reached from (absent for the start).
 * `ties`, when the run could have taken any of several nodes here, lists them all in the order the run
 * considers them, `node` among them (the `decide` event before this one holds the same choice).
 */
export interface SettleEvent extends Tagged {
  type: "settle";
  node: number;
  value?: number;
  via?: number;
  ties?: number[];
  /** The node is the one the run was looking for. */
  target?: boolean;
  /** A depth-first search's discovery time: its clock ticks once per visit and once per finish, from 1. */
  time?: number;
}

/**
 * How a depth-first search classifies an edge it meets: `tree` leads to an unvisited node,
 * `back` to a node still in progress (a cycle), `forward` to a finished descendant and
 * `cross` to any other finished node.
 */
export type EdgeClass = "tree" | "back" | "forward" | "cross";

/**
 * An edge classified (see `EdgeClass`). Every depth-first search reports each class it gives an edge
 * this way, and a classification on its own is a check that changes nothing. The stack-based searches
 * classify an edge to a visited node when they check it (`back` or `cross`; an undirected edge back
 * to the node's parent is the tree edge seen from below, a plain skip); an edge they pushed along whose
 * node a deeper node took over is `forward`, said just before that node is visited.
 *
 * `loop` marks the one classification that is a change of its own (see `steps.ts`): the edge cycle
 * detection reports as closing its cycle. Nothing else marks a loop, whatever its class. That edge is
 * `back`, or, in a graph that mixes directed and undirected edges, may lead to a done node whose
 * undirected ways in climb back up to a node in progress: `through` lists the nodes that climb passes,
 * ending at the one in progress.
 */
export interface ClassifyEvent extends Tagged {
  type: "classify";
  from: number;
  to: number;
  kind: EdgeClass;
  loop?: true;
  through?: number[];
}

/**
 * A depth-first search is done with `node`: every edge out of it has been followed. It returns to `parent`.
 * `time` is its finish time on the search's clock (see `SettleEvent.time`).
 */
export interface FinishEvent extends Tagged {
  type: "finish";
  node: number;
  parent?: number;
  time: number;
}

/**
 * What a decision chooses: `next` is the node taken next (from the frontier, or, in cycle
 * detection, the neighbour whose edge is followed next: one to go into, or one in progress that
 * closes a loop); `restart` is where a new search starts; `edge` is the edge Kruskal's adds next,
 * by its place in the run's list of edges (`EdgesEvent`), as are the decision's options.
 */
export type DecideKind = "next" | "restart" | "edge";

/**
 * The run chose `node` among `options`: every choice that is valid here, in the order the run
 * considers them (the default policy takes the first). A decision changes nothing on its own: the
 * change right after it takes `node` (a settle, a start, the loop found on the edge back to it, or
 * the edge Kruskal's adds), and the decision belongs to that step.
 * Runs report every decision, forced ones (a single option) included.
 */
export interface DecideEvent extends Tagged {
  type: "decide";
  kind: DecideKind;
  options: number[];
  node: number;
}

/** A decision about to be made: what is chosen, and every valid option in the order the run considers them. */
export interface Decision {
  kind: DecideKind;
  options: readonly number[];
}

/** Picks one of a decision's options (see `choices.ts`). */
export type ChoicePolicy = (decision: Decision) => number;

/** An edge the answer is made of. */
export interface WeightedEdge {
  from: number;
  to: number;
  weight: number;
}

/**
 * A route answer. `path` is the route from start to target as node ids, or null when there is
 * none. `cost` is the route's total weight (absent when the algorithm counts edges instead).
 * `negativeCycle` is the edge that still improved after every round, when one did, with the loop
 * behind it: `loop`, its edges in order (the last one ends where the first starts), whose weights add
 * up to less than 0; `twoWay` when it is one two-way edge walked there and back.
 */
export interface RouteAnswer extends Tagged {
  type: "answer";
  kind: "route";
  start: number;
  target: number;
  path: number[] | null;
  cost?: number;
  negativeCycle?: WeightedEdge & { value: number; current: number; loop: WeightedEdge[]; twoWay?: true };
  /**
   * A*: how many nodes it settled, when that is fewer than Dijkstra's would settle on the same graph
   * (`dijkstra`, every node closer to the start than the target, and the target). With other nodes
   * exactly as far as the target, Dijkstra's ties decide whether it settles those too: `atLeast`.
   */
  fewer?: { settled: number; dijkstra: number; atLeast?: true };
}

/** A traversal answer: the nodes in the order they were visited, and those never reached. */
export interface OrderAnswer extends Tagged {
  type: "answer";
  kind: "order";
  start: number;
  order: number[];
  unreached: number[];
}

/** A spanning tree answer: its edges in the order they joined, total weight, and nodes left out. */
export interface TreeAnswer extends Tagged {
  type: "answer";
  kind: "tree";
  start: number;
  edges: WeightedEdge[];
  total: number;
  unreached: number[];
}

/**
 * A cycle answer: `cycle` walks the loop from its first node back round to it (the last edge
 * returns to `cycle[0]`), or is null when the graph has none.
 */
export interface CycleAnswer extends Tagged {
  type: "answer";
  kind: "cycle";
  cycle: number[] | null;
}

/**
 * A topological order: `order` holds every node placed, each after every node with an edge into it.
 * `stuck` lists the nodes never placed, in name order, as edges from a cycle still pointed into them
 * (empty on a DAG, the only graph the app runs it on).
 */
export interface SortAnswer extends Tagged {
  type: "answer";
  kind: "sort";
  order: number[];
  stuck: number[];
}

/**
 * Kruskal's answer: the edges it added, in order, and their total weight. The graph is in `pieces`
 * pieces; with more than one, the edges make a forest, a tree for each piece. `alone` lists the nodes
 * no edge touches, in name order: each is a tree of its own, with no edge.
 */
export interface ForestAnswer extends Tagged {
  type: "answer";
  kind: "forest";
  edges: WeightedEdge[];
  total: number;
  pieces: number;
  alone: number[];
}

export type AnswerEvent = RouteAnswer | OrderAnswer | TreeAnswer | CycleAnswer | SortAnswer | ForestAnswer;

export type AlgorithmEvent =
  | StartEvent | CountEvent | GuessEvent | EdgesEvent | GroupsEvent | DecideEvent | EnqueueEvent | RelaxEvent | SkipEvent | SettleEvent
  | UnionEvent | ClosesEvent | ClassifyEvent | FinishEvent | AnswerEvent;

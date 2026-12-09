/**
 * A press of Tidy, from start to finish (D76, D87, D96). Tidy's files: `tidy.ts` works out where the
 * nodes go, `tidy.worker.ts` does that off the main thread, and this file runs a press:
 *   1. plan: the store says what to lay out (`planTidy`; nothing during a run or with fewer than two
 *      nodes);
 *   2. lay out: `tidyLayout` works it out in the worker (`offThread`), so the page stays responsive;
 *   3. apply: if nothing that matters has changed meanwhile (the graph, the screen's room, a run
 *      started: `momentOf`), the nodes glide there, one undo step (`applyTidy`), and the view fits
 *      them (`fitTidied`). Otherwise nothing moves, and nothing is said.
 * One press at a time: pressed again on the same graph and room, the answer on its way does; pressed
 * after an edit, the latest press wins.
 */
import type { GraphEdge } from "../../components/Graph/types";
import { EDGE_TYPE, NODE } from "../../constants/graph";
import { VisualizationState } from "../../constants/visualization";
import { fitTidied, tidyRoom } from "../../hooks/useRunFit";
import { useGraphStore } from "../../store/graphStore";
import { offThread } from "../offThread";
import { tidyLayout, type Room } from "./tidy";

const layOut = offThread(() => new Worker(new URL("./tidy.worker.ts", import.meta.url), { type: "module", name: "tidy" }), tidyLayout);

/** What a layout is worked out for: the graph in full, the room it has, and whether a run is on. */
function momentOf(room: Room) {
  const { data, visualization } = useGraphStore.getState();
  return JSON.stringify([data.nodes, [...data.edges], room, visualization.state === VisualizationState.RUNNING]);
}

/** The press being worked out, and the moment it was pressed in. */
let pending: { moment: string } | null = null;

/** Tidy, pressed (a button or the T key). */
export function requestTidy() {
  const room = tidyRoom();
  const plan = useGraphStore.getState().planTidy(room);
  if (!plan) return;
  const moment = momentOf(room);
  if (pending?.moment === moment) return;
  const press = { moment };
  pending = press;
  void layOut.run(plan.nodes, plan.edges, plan.room, plan.drawn).then(
    (to) => {
      if (pending !== press) return;
      pending = null;
      if (momentOf(tidyRoom()) !== moment) return;
      const tidied = useGraphStore.getState().applyTidy(plan, to);
      if (tidied) fitTidied(tidied);
    },
    (error: unknown) => {
      if (pending === press) pending = null;
      throw error;
    },
  );
}

/** Called once at start-up: the worker loads while the page is idle, so the first press waits for nothing. */
export function warmUpTidy() {
  const nodes = [0, 1, 2, 3].map((id) => ({ id, x: id % 2, y: 0, r: NODE.RADIUS, label: String(id) }));
  const edge = (from: number, to: number): GraphEdge => ({ from, to, x1: 0, y1: 0, x2: 0, y2: 0, nodeX2: 0, nodeY2: 0, weight: 1, type: EDGE_TYPE.UNDIRECTED });
  const edges = new Map([[0, [edge(0, 2)]], [1, [edge(1, 3)]], [2, [edge(2, 0)]], [3, [edge(3, 1)]]]);
  layOut.warmUp(nodes, edges, undefined, nodes);
}

/**
 * Tidy's layout worked out off the main thread (in `tidy.worker.ts`), so a click on Tidy never
 * freezes the page while it thinks. Same function, same answer: only where it runs changes. Where
 * no worker can be made, or the worker fails, the layout is worked out here instead, as before.
 */
import type { GraphEdge, GraphNode } from "../../components/Graph/types";
import { EDGE_TYPE, NODE } from "../../constants/graph";
import { tidyLayout, type Room } from "./tidy";
import type { TidyAnswer, TidyRequest } from "./tidy.worker";

type Layout = Map<number, { x: number; y: number }>;

interface Waiting {
  request: Omit<TidyRequest, "id">;
  resolve: (to: Layout) => void;
  reject: (error: unknown) => void;
}

/** The worker: not made yet (undefined), or none to be had (null, the main thread does the work). */
let worker: Worker | null | undefined;
const waiting = new Map<number, Waiting>();
let lastId = 0;

function onMainThread({ request, resolve, reject }: Waiting) {
  try {
    resolve(tidyLayout(request.nodes, request.edges, request.room, request.drawn));
  } catch (error) {
    reject(error);
  }
}

/** The worker has failed: from now on the main thread does the work, starting with what it was given. */
function giveUp() {
  worker?.terminate();
  worker = null;
  const left = [...waiting.values()];
  waiting.clear();
  left.forEach(onMainThread);
}

function tidyWorker(): Worker | null {
  if (worker !== undefined) return worker;
  try {
    worker = new Worker(new URL("./tidy.worker.ts", import.meta.url), { type: "module", name: "tidy" });
  } catch {
    worker = null;
    return null;
  }
  worker.onmessage = ({ data }: MessageEvent<TidyAnswer>) => {
    const asked = waiting.get(data.id);
    if (!asked) return;
    waiting.delete(data.id);
    if ("to" in data) asked.resolve(data.to);
    else onMainThread(asked);
  };
  worker.onerror = (event) => {
    event.preventDefault();
    giveUp();
  };
  worker.onmessageerror = giveUp;
  return worker;
}

/**
 * Starts the worker ahead of the first Tidy and has it tidy a small pile once (its answer unread),
 * so the first press waits neither for the worker to load nor for its code to warm up.
 */
export function prepareTidy() {
  const off = tidyWorker();
  if (!off) return;
  const nodes = [0, 1, 2, 3].map((id) => ({ id, x: id % 2, y: 0, r: NODE.RADIUS, label: String(id) }));
  const edge = (from: number, to: number): GraphEdge => ({ from, to, x1: 0, y1: 0, x2: 0, y2: 0, nodeX2: 0, nodeY2: 0, weight: 1, type: EDGE_TYPE.UNDIRECTED });
  const edges = new Map([[0, [edge(0, 2)]], [1, [edge(1, 3)]], [2, [edge(2, 0)]], [3, [edge(3, 1)]]]);
  try {
    off.postMessage({ id: 0, nodes, edges, drawn: nodes } satisfies TidyRequest);
  } catch {
    // Only a warm-up: the first press finds out for itself.
  }
}

/** Where Tidy puts each node (`tidyLayout`, with the same arguments), worked out off the main thread. */
export function tidyLayoutOffThread(
  nodes: GraphNode[], edges: Map<number, GraphEdge[]>, room: Room | undefined, drawn: GraphNode[],
): Promise<Layout> {
  return new Promise((resolve, reject) => {
    const asked: Waiting = { request: { nodes, edges, room, drawn }, resolve, reject };
    const off = tidyWorker();
    if (!off) return onMainThread(asked);
    const id = ++lastId;
    waiting.set(id, asked);
    try {
      off.postMessage({ id, ...asked.request } satisfies TidyRequest);
    } catch {
      waiting.delete(id);
      onMainThread(asked);
    }
  });
}

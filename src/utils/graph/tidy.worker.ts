/**
 * Tidy's layout (`tidyLayout`), worked out in a worker so the page stays responsive while it thinks
 * (see `tidyOffThread`). Each message is one request, answered with its `id`.
 */
import type { GraphEdge, GraphNode } from "../../components/Graph/types";
import { tidyLayout, type Room } from "./tidy";

export interface TidyRequest {
  id: number;
  nodes: GraphNode[];
  edges: Map<number, GraphEdge[]>;
  room?: Room;
  drawn: GraphNode[];
}

export type TidyAnswer = { id: number; to: Map<number, { x: number; y: number }> } | { id: number; failed: string };

self.onmessage = ({ data }: MessageEvent<TidyRequest>) => {
  let answer: TidyAnswer;
  try {
    answer = { id: data.id, to: tidyLayout(data.nodes, data.edges, data.room, data.drawn) };
  } catch (error) {
    answer = { id: data.id, failed: String(error) };
  }
  self.postMessage(answer);
};

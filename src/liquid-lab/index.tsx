/**
 * Glass lab (`/liquid-lab`): the real board (graph, main toolbar, zoom and undo bars) with its bars
 * drawn in the Liquid Glass kit's glass, over a live, editable graph, for the owner to judge the
 * glass before it becomes the Liquid theme. Dark only, as Liquid will be: the dark theme's colours
 * stand in until Liquid has its own. `?fps` in the address shows a frame-rate readout.
 * Dev server and Vercel previews only (see `__LIQUID_LAB__` in vite.config.ts).
 */
import { useEffect, useLayoutEffect } from "react";
import { Board } from "@/components/Board/Board";
import type { GraphEdge, GraphNode } from "@/components/Graph/types";
import { EDGE_TYPE, NODE } from "@/constants/graph";
import { LiquidGlass } from "@/liquid";
import { useGraphStore } from "@/store/graphStore";
import { invalidateCSSVarCache } from "@/theme/css-variables";
import { createEdge } from "@/utils/graph/graphGenerator";
import { FrameRate } from "./frame-rate";

/** Nodes in the lab's graph: a phone's most. */
const NODES = 15;

/**
 * The lab's graph: 15 nodes round an oval as large as the window, so that the graph runs under
 * every bar (the first node sits under the toolbar at the top of a desktop window, two more under
 * it at the bottom of a phone), joined in a ring with a few chords across.
 */
function labGraph(width: number, height: number) {
  const nodes: GraphNode[] = Array.from({ length: NODES }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / NODES;
    return { id: i + 1, x: Math.round(Math.cos(angle) * width * 0.4), y: Math.round(Math.sin(angle) * height * 0.45), r: NODE.RADIUS };
  });
  const edges = new Map<number, GraphEdge[]>(nodes.map((node) => [node.id, []]));
  const join = (a: GraphNode, b: GraphNode, weight: number) => {
    edges.get(a.id)!.push(createEdge(a, b, EDGE_TYPE.UNDIRECTED, weight));
    edges.get(b.id)!.push(createEdge(b, a, EDGE_TYPE.UNDIRECTED, weight));
  };
  nodes.forEach((node, i) => join(node, nodes[(i + 1) % NODES], 1 + ((i * 7) % 9)));
  for (let i = 0; i < NODES; i += 3) join(nodes[i], nodes[(i + 6) % NODES], 2 + ((i * 5) % 8));
  return { nodes, edges };
}

/** The lab is dark whatever theme is saved: it holds `<html data-theme>` there, without saving it. */
function useDarkOnly() {
  useLayoutEffect(() => {
    const html = document.documentElement;
    const hold = () => {
      if (html.getAttribute("data-theme") === "dark") return;
      html.setAttribute("data-theme", "dark");
      invalidateCSSVarCache();
    };
    hold();
    const observer = new MutationObserver(hold);
    observer.observe(html, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
}

/** `?fps`: the frame-rate readout, read once (the lab never changes its own address). */
const showFrameRate = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("fps");

export default function LiquidLab() {
  useDarkOnly();
  // A graph to bend, unless a link brought one.
  useEffect(() => {
    const store = useGraphStore.getState();
    if (new URLSearchParams(window.location.search).has("graph") || store.data.nodes.length > 0) return;
    const { nodes, edges } = labGraph(window.innerWidth, window.innerHeight);
    store.setGraph(nodes, edges, NODES);
  }, []);
  return (
    <LiquidGlass>
      <Board />
      {showFrameRate && <FrameRate />}
    </LiquidGlass>
  );
}

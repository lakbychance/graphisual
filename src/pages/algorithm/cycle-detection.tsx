import { AlgorithmLanding } from "@/landing/AlgorithmLanding";
import { cycleDetection as live } from "@/landing/live/configs";
import { makeJsonLd } from "@/utils/make-json-ld";
import { BASE_URL, OG_IMAGE } from "@/utils/constants";

// The last significant change to this page: its sitemap date and dateModified. Bump it when you change the page.
const dateModified = "2026-12-03";

export const meta = {
  title: "Cycle Detection in Graphs — Explained & Visualized | Graphisual",
  description: "How to detect a cycle in a directed or undirected graph: DFS, back edges, and O(V+E) explained step by step — then try it in a free interactive visualizer.",
  ogDescription: "Cycle detection in directed and undirected graphs, explained and animated with DFS back-edge tracing.",
  canonical: `${BASE_URL}/algorithm/cycle-detection`,
  ogImage: OG_IMAGE,
  dateModified,
  jsonLd: makeJsonLd({
    name: "Cycle Detection Visualizer",
    title: "Cycle Detection in Graphs — Explained & Visualized | Graphisual",
    description: "How to detect a cycle in a directed or undirected graph: DFS, back edges, and O(V+E) explained step by step — then try it in a free interactive visualizer.",
    url: `${BASE_URL}/algorithm/cycle-detection`,
    aboutName: "Cycle detection",
    aboutDescription: "Algorithms for detecting cycles in graphs, commonly using DFS with node coloring to identify back edges that indicate circular paths.",
    sameAs: "https://en.wikipedia.org/wiki/Cycle_(graph_theory)#Cycle_detection",
    datePublished: "2026-02-15",
    dateModified,
    faq: [
      { question: "What is a cycle in a graph?", answer: "A cycle is a path in a graph that starts and ends at the same node, passing through at least one other node. In a directed graph, the edges must follow the direction; in an undirected graph, any closed path with at least three nodes forms a cycle." },
      { question: "How does DFS detect cycles?", answer: "DFS detects cycles using three-color marking. Nodes start as white (unvisited), turn gray (in progress) when first visited, and black (done) when fully processed. If DFS encounters a gray node, it means there's a back edge forming a cycle." },
      { question: "What is the difference between cycle detection in directed and undirected graphs?", answer: "In directed graphs, a cycle exists only when a back edge points to an ancestor in the DFS tree (a gray node). In undirected graphs, any edge to a visited node that isn't the direct parent indicates a cycle." },
      { question: "What is the time complexity of cycle detection?", answer: "On a directed or undirected graph, DFS-based cycle detection runs in O(V + E) time, where V is the number of vertices and E is the number of edges: each vertex is visited at most once, and each edge is checked once from each end it leaves from. On a graph that mixes one-way and two-way edges, walking back up two-way edges can repeat work, so it can take longer." },
      { question: "How do you detect a cycle in a directed graph?", answer: "Run a DFS and track each node as unvisited, in-progress, or visited. If the traversal reaches a node that is already in-progress on the current recursion path, that back edge means a cycle exists. This runs in O(V + E) time. Undirected graphs need a different check — any visited neighbour other than the parent — because every undirected edge is a trivial \"back edge\"." },
    ],
  }),
};

export default function CycleDetectionPage() {
  return (
    <AlgorithmLanding
      live={live}
      subtitle="Learn how DFS finds cycles in directed and undirected graphs by spotting back edges — then build your own graph and watch it happen step by step. Free, no signup."
      howItWorks={{
        description: [
          "Cycle detection determines whether a graph contains a cycle — a path that starts and ends at the same node. In directed graphs, this uses DFS with node coloring (white/gray/black) to detect back edges. In undirected graphs, a back edge to a visited node (other than the parent) indicates a cycle.",
          "Detecting cycles is fundamental in computer science: it prevents infinite loops in dependency resolution, validates DAG structures, and ensures correctness in scheduling algorithms.",
        ],
        steps: [
          "Start DFS from an unvisited node and mark it as in-progress (gray)",
          "Recursively visit each unvisited neighbor",
          "If a neighbor is already in-progress (gray), a cycle is detected via a back edge",
          "After processing all neighbors, mark the node as completed (black)",
          "A completed (black) neighbor can close a cycle only when the graph mixes one-way and two-way edges: walk back up the two-way edges it came in by, and reaching an in-progress node means a cycle",
          "Repeat from the next unvisited node until all nodes are processed",
        ],
      }}
      useCases={[
        { text: "Deadlock detection — finding circular wait conditions in operating systems" },
        { text: "Dependency validation — ensuring package dependencies form a DAG with no circular imports" },
        { text: "Workflow validation — verifying that task pipelines have no circular dependencies" },
      ]}
      faq={[
        { question: "What is a cycle in a graph?", answer: "A cycle is a path in a graph that starts and ends at the same node, passing through at least one other node. In a directed graph, the edges must follow the direction; in an undirected graph, any closed path with at least three nodes forms a cycle." },
        { question: "How does DFS detect cycles?", answer: "DFS detects cycles using three-color marking. Nodes start as white (unvisited), turn gray (in progress) when first visited, and black (done) when fully processed. If DFS encounters a gray node, it means there's a back edge forming a cycle." },
        { question: "What is the difference between cycle detection in directed and undirected graphs?", answer: "In directed graphs, a cycle exists only when a back edge points to an ancestor in the DFS tree (a gray node). In undirected graphs, any edge to a visited node that isn't the direct parent indicates a cycle." },
        { question: "What is the time complexity of cycle detection?", answer: "On a directed or undirected graph, DFS-based cycle detection runs in O(V + E) time, where V is the number of vertices and E is the number of edges: each vertex is visited at most once, and each edge is checked once from each end it leaves from. On a graph that mixes one-way and two-way edges, walking back up two-way edges can repeat work, so it can take longer." },
        { question: "How do you detect a cycle in a directed graph?", answer: "Run a DFS and track each node as unvisited, in-progress, or visited. If the traversal reaches a node that is already in-progress on the current recursion path, that back edge means a cycle exists. This runs in O(V + E) time. Undirected graphs need a different check — any visited neighbour other than the parent — because every undirected edge is a trivial \"back edge\"." },
      ]}
    />
  );
}

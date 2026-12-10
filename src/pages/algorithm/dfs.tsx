import { AlgorithmLanding } from "@/landing/AlgorithmLanding";
import { dfs as live } from "@/landing/live/configs";
import { makeJsonLd } from "@/utils/make-json-ld";
import { BASE_URL, OG_IMAGE } from "@/utils/constants";

// The last significant change to this page: its sitemap date and dateModified. Bump it when you change the page.
const dateModified = "2026-12-03";

export const meta = {
  title: "DFS Visualizer — Depth-First Search | Graphisual",
  description: "Visualize Depth-First Search step by step. Build a graph, pick a starting node, and watch DFS dive deep into each branch before backtracking.",
  ogDescription: "Visualize Depth-First Search step by step. Build a graph and watch DFS explore each branch before backtracking.",
  canonical: `${BASE_URL}/algorithm/dfs`,
  ogImage: OG_IMAGE,
  dateModified,
  jsonLd: makeJsonLd({
    name: "DFS Visualizer",
    title: "DFS Visualizer — Depth-First Search | Graphisual",
    description: "Visualize Depth-First Search step by step. Build a graph, pick a starting node, and watch DFS dive deep into each branch before backtracking.",
    url: `${BASE_URL}/algorithm/dfs`,
    aboutName: "Depth-first search",
    aboutDescription: "A graph traversal algorithm that explores as far as possible along each branch before backtracking, keeping the nodes still to visit on a stack.",
    sameAs: "https://en.wikipedia.org/wiki/Depth-first_search",
    datePublished: "2026-02-15",
    dateModified,
    faq: [
      { question: "What is Depth-First Search?", answer: "Depth-First Search (DFS) is a graph traversal algorithm that explores as far as possible along each branch before backtracking. It keeps the nodes still to visit on a stack (or uses recursion) and visits every reachable node exactly once." },
      { question: "What is the time complexity of DFS?", answer: "DFS runs in O(V + E) time, where V is the number of vertices and E is the number of edges. Each vertex is visited at most once, and each edge is checked once from each end it leaves from: once for a one-way edge, twice for a two-way edge." },
      { question: "Is DFS or BFS better?", answer: "Neither is universally better — it depends on the problem. DFS suits deep graphs, topological sorting, and cycle detection. Each can hold up to one entry per node in its stack or queue, so neither saves memory in general. BFS is better for finding shortest paths in unweighted graphs and level-order exploration." },
      { question: "Does DFS find the shortest path?", answer: "No. DFS finds a path but not necessarily the shortest one. It explores deeply along each branch, so it may find a longer path before a shorter one. Use BFS for shortest paths in unweighted graphs." },
    ],
  }),
};

export default function DfsPage() {
  return (
    <AlgorithmLanding
      live={live}
      subtitle="Visualize Depth-First Search as it dives deep into a graph before backtracking. Build your own graph, pick a starting node, and watch DFS explore every path to its end."
      howItWorks={{
        description: [
          "Depth-First Search (DFS) is a graph traversal algorithm that explores as far as possible along each branch before backtracking. It uses a stack (or recursion) to keep track of which nodes to visit next.",
          "DFS is fundamental in computer science and forms the basis for many other algorithms including topological sorting, cycle detection, and finding connected components. It was first investigated by Charles Pierre Trémaux as a strategy for solving mazes.",
        ],
        steps: [
          "Start with the source node on the stack and nothing visited yet",
          "Pop the top node from the stack and mark it as visited",
          "Go through its neighbors from last to first and push each one not yet visited, so the first neighbor ends up on top",
          "A neighbor already waiting on the stack moves to the top instead of going on twice",
          "A node is done once every node it pushed is done, and the search backs up to the node before it",
          "Repeat until the stack is empty",
        ],
      }}
      useCases={[
        { text: "Maze solving — exploring paths to find a way through a labyrinth" },
        { text: "Topological sorting — ordering tasks with dependencies in build systems" },
        { text: "Connected components — finding isolated groups in a network" },
      ]}
      faq={[
        { question: "What is Depth-First Search?", answer: "Depth-First Search (DFS) is a graph traversal algorithm that explores as far as possible along each branch before backtracking. It keeps the nodes still to visit on a stack (or uses recursion) and visits every reachable node exactly once." },
        { question: "What is the time complexity of DFS?", answer: "DFS runs in O(V + E) time, where V is the number of vertices and E is the number of edges. Each vertex is visited at most once, and each edge is checked once from each end it leaves from: once for a one-way edge, twice for a two-way edge." },
        { question: "Is DFS or BFS better?", answer: "Neither is universally better — it depends on the problem. DFS suits deep graphs, topological sorting, and cycle detection. Each can hold up to one entry per node in its stack or queue, so neither saves memory in general. BFS is better for finding shortest paths in unweighted graphs and level-order exploration." },
        { question: "Does DFS find the shortest path?", answer: "No. DFS finds a path but not necessarily the shortest one. It explores deeply along each branch, so it may find a longer path before a shorter one. Use BFS for shortest paths in unweighted graphs." },
      ]}
    />
  );
}

import { AlgorithmLanding } from "@/landing/AlgorithmLanding";
import { bellmanFord as live } from "@/landing/live/configs";
import { makeJsonLd } from "@/utils/make-json-ld";
import { BASE_URL, OG_IMAGE } from "@/utils/constants";

// The last significant change to this page: its sitemap date and dateModified. Bump it when you change the page.
const dateModified = "2026-12-03";

export const meta = {
  title: "Bellman-Ford Algorithm Visualizer | Graphisual",
  description: "Visualize the Bellman-Ford algorithm finding shortest paths with negative edge weights. Build a weighted graph and watch it relax edges iteratively.",
  ogDescription: "Visualize the Bellman-Ford algorithm finding shortest paths with negative weights. Watch it relax edges iteratively.",
  canonical: `${BASE_URL}/algorithm/bellman-ford`,
  ogImage: OG_IMAGE,
  dateModified,
  jsonLd: makeJsonLd({
    name: "Bellman-Ford Algorithm Visualizer",
    title: "Bellman-Ford Algorithm Visualizer | Graphisual",
    description: "Visualize the Bellman-Ford algorithm finding shortest paths with negative edge weights. Build a weighted graph and watch it relax edges iteratively.",
    url: `${BASE_URL}/algorithm/bellman-ford`,
    aboutName: "Bellman-Ford algorithm",
    aboutDescription: "An algorithm that finds shortest paths from a single source to all other vertices, handling negative edge weights and detecting negative-weight cycles.",
    sameAs: "https://en.wikipedia.org/wiki/Bellman%E2%80%93Ford_algorithm",
    datePublished: "2026-02-15",
    dateModified,
    faq: [
      { question: "What is the Bellman-Ford algorithm?", answer: "The Bellman-Ford algorithm finds the shortest paths from a single source to all other vertices in a weighted graph. Unlike Dijkstra's, it correctly handles negative edge weights and can detect negative-weight cycles." },
      { question: "Why does Bellman-Ford run V-1 iterations?", answer: "In a graph with V vertices, the shortest path between any two nodes can have at most V-1 edges. Each iteration guarantees at least one more edge of each shortest path is finalized, so V-1 iterations are sufficient to find all shortest paths." },
      { question: "What is a negative-weight cycle?", answer: "A negative-weight cycle is a cycle in a graph where the sum of edge weights is negative. If such a cycle is reachable from the source, any route that can pass through it has no shortest version, since every extra lap lowers the cost; routes that can't reach the cycle still have one. Bellman-Ford can't tell which distances the cycle affects, so when it finds one it stops: its answers can't be trusted." },
      { question: "When should I use Bellman-Ford over Dijkstra's?", answer: "Use Bellman-Ford when the graph has negative edge weights, which Dijkstra's cannot handle. If all weights are non-negative, Dijkstra's is faster with O((V + E) log V) time compared to Bellman-Ford's O(V × E)." },
    ],
  }),
};

export default function BellmanFordPage() {
  return (
    <AlgorithmLanding
      live={live}
      subtitle="Visualize how the Bellman-Ford algorithm finds shortest paths even with negative edge weights. Build a weighted graph and watch it relax edges iteratively."
      howItWorks={{
        description: [
          "The Bellman-Ford algorithm finds the shortest paths from a single source node to all other nodes in a weighted graph. Unlike Dijkstra's, it handles negative edge weights and can detect negative-weight cycles. It was developed by Richard Bellman and Lester Ford Jr. in 1958.",
          "The algorithm works by repeatedly relaxing all edges in the graph. After at most V-1 rounds (where V is the number of vertices), all shortest paths are found, unless a negative-weight cycle is reachable from the source. It stops early when a round changes nothing; if the last round still changed a distance, one more pass over the edges checks for such a cycle.",
        ],
        steps: [
          "Initialize the source node distance to 0 and all others to infinity",
          "In each round, check every edge: if the path through it is shorter, update the distance (relax the edge)",
          "Repeat the rounds up to V-1 times, stopping early as soon as a round changes nothing",
          "If the rounds stopped early, every distance is final",
          "If the last round still changed a distance, check every edge once more",
          "If an edge can still lower a distance, a negative-weight cycle is reachable and the distances can't be trusted",
        ],
      }}
      useCases={[
        { text: "Currency arbitrage — detecting profitable exchange rate cycles in financial networks" },
        { text: "Distance-vector routing — protocols like RIP use Bellman-Ford for distributed routing" },
        { text: "Constraint systems — solving systems of difference constraints in scheduling" },
      ]}
      faq={[
        { question: "What is the Bellman-Ford algorithm?", answer: "The Bellman-Ford algorithm finds the shortest paths from a single source to all other vertices in a weighted graph. Unlike Dijkstra's, it correctly handles negative edge weights and can detect negative-weight cycles." },
        { question: "Why does Bellman-Ford run V-1 iterations?", answer: "In a graph with V vertices, the shortest path between any two nodes can have at most V-1 edges. Each iteration guarantees at least one more edge of each shortest path is finalized, so V-1 iterations are sufficient to find all shortest paths." },
        { question: "What is a negative-weight cycle?", answer: "A negative-weight cycle is a cycle in a graph where the sum of edge weights is negative. If such a cycle is reachable from the source, any route that can pass through it has no shortest version, since every extra lap lowers the cost; routes that can't reach the cycle still have one. Bellman-Ford can't tell which distances the cycle affects, so when it finds one it stops: its answers can't be trusted." },
        { question: "When should I use Bellman-Ford over Dijkstra's?", answer: "Use Bellman-Ford when the graph has negative edge weights, which Dijkstra's cannot handle. If all weights are non-negative, Dijkstra's is faster with O((V + E) log V) time compared to Bellman-Ford's O(V × E)." },
      ]}
    />
  );
}

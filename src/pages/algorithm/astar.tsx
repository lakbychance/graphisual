import { AlgorithmLanding } from "@/landing/AlgorithmLanding";
import { aStar as live } from "@/landing/live/configs";
import { makeJsonLd } from "@/utils/make-json-ld";
import { BASE_URL, OG_IMAGE } from "@/utils/constants";

// The last significant change to this page: its sitemap date and dateModified. Bump it when you change the page.
const dateModified = "2026-12-10";

const title = "A* Search Visualizer — Pathfinding with a Heuristic | Graphisual";
const description = "Visualize A* search finding the shortest path step by step. Watch a straight-line guess steer it toward the target, often settling fewer nodes than Dijkstra's.";

const faq = [
  { question: "What is A* search?", answer: "A* is a pathfinding algorithm that finds the cheapest route between two nodes. Like Dijkstra's, it takes waiting nodes from a priority queue, but it orders them by f = g + h: the cost so far plus a guess of the cost left to the target. The guess pulls the search toward the target, so it often settles far fewer nodes." },
  { question: "How does A* differ from Dijkstra's algorithm?", answer: "Dijkstra's takes nodes by their cost so far alone, so it spreads out evenly in every direction. A* adds a guess of the cost left, so nodes that lead away from the target wait. Both find the cheapest route. On this page's graph A* settles 5 nodes and Dijkstra's 7; with every guess 0, A* runs just like Dijkstra's." },
  { question: "What makes a good guess (heuristic) for A*?", answer: "One that never overshoots the true cost left (admissible), and never drops by more than an edge's weight from one node to the next (consistent). Then A* finds the cheapest route and settles each node at most once. This visualizer's guess, the straight-line distance scaled by the cheapest cost per length of any edge, is both." },
  { question: "Can A* handle negative edge weights?", answer: "No. The visualizer refuses a graph with a negative edge, for example: A* search needs no negative edges, but C → B weighs −4; Bellman-Ford handles them." },
  { question: "What is the time complexity of A*?", answer: "At worst A* does the work of Dijkstra's: O((V + E) log V) with a binary heap, where V is the number of nodes and E the number of edges. A good guess lets it settle far fewer nodes; a guess of 0 everywhere makes it Dijkstra's." },
];

export const meta = {
  title,
  description,
  ogDescription: "Visualize A* search finding the shortest path. Watch a straight-line guess steer the search toward the target.",
  canonical: `${BASE_URL}/algorithm/astar`,
  ogImage: OG_IMAGE,
  dateModified,
  jsonLd: makeJsonLd({
    name: "A* Search Visualizer",
    title,
    description,
    url: `${BASE_URL}/algorithm/astar`,
    aboutName: "A* search algorithm",
    aboutDescription: "A best-first search that finds a cheapest path by taking the node with the least f = g + h, where g is the cost so far and h a heuristic guess of the cost left to the target.",
    sameAs: "https://en.wikipedia.org/wiki/A*_search_algorithm",
    datePublished: "2026-12-03",
    dateModified,
    faq,
  }),
};

export default function AStarPage() {
  return (
    <AlgorithmLanding
      live={live}
      subtitle="Visualize how A* search finds the shortest path with a sense of direction. Draw a weighted graph and watch a guess of the cost left steer the search toward the target."
      howItWorks={{
        description: [
          "A* search finds the cheapest route between two nodes in a weighted graph with no negative edges. It works like Dijkstra's algorithm, but instead of taking the waiting node with the least cost so far (g), it takes the one with the least f = g + h, where h is a guess of the cost left to the target. Nodes that lead away from the target wait, and are often never settled at all.",
          "Peter Hart, Nils Nilsson and Bertram Raphael published A* in 1968. In this visualizer the guess is a node's straight-line distance to the target, scaled down by the cheapest cost per length of any edge and rounded down to a whole number, so it never overshoots. The route found is still the cheapest. An edge that weighs 0 makes every guess 0, and A* runs just like Dijkstra's.",
        ],
        steps: [
          "Guess each node's cost to the target (h) from its straight-line distance",
          "Give the source a cost so far (g) of 0 and put it in a priority queue",
          "Take the node with the least f = g + h from the queue",
          "If it is the target, stop",
          "For each neighbor, if the cost through this node is lower, update its g and queue it",
          "Walk the parents back from the target to read the route",
        ],
      }}
      useCases={[
        { text: "Game AI — moving characters across a map toward a goal" },
        { text: "Route planning — finding driving routes, guided by the distance left to the destination" },
        { text: "Robotics — planning a robot's path around obstacles" },
      ]}
      faq={faq}
    />
  );
}

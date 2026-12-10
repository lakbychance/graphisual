import { AlgorithmLanding } from "@/landing/AlgorithmLanding";
import { topologicalSort as live } from "@/landing/live/configs";
import { makeJsonLd } from "@/utils/make-json-ld";
import { BASE_URL, OG_IMAGE } from "@/utils/constants";

// The last significant change to this page: its sitemap date and dateModified. Bump it when you change the page.
const dateModified = "2026-12-03";

const title = "Topological Sort Visualizer — Kahn's Algorithm | Graphisual";
const description = "Visualize topological sort with Kahn's algorithm step by step. Draw a directed graph and watch each node join the order once nothing left points into it.";

const faq = [
  { question: "What is a topological sort?", answer: "A topological sort is an order of the nodes of a directed graph in which every edge points forward: for each edge u → v, u comes before v. One exists exactly when the graph has no directed cycle, that is, when it is a DAG (directed acyclic graph)." },
  { question: "What happens if the graph has a cycle?", answer: "Then there is no order: the nodes on the cycle each wait for the one before them. Kahn's algorithm shows it when its ready list runs dry while some nodes still have edges pointing in. The app checks before it runs and names the loop, for example: Topological Sort needs a graph with no cycle, but A → B → C → A goes round. It needs every edge to be one-way too, as a two-way edge would leave its two ends waiting on each other. The experiment above skips that check, so you can watch the run jam." },
  { question: "Is the topological order unique?", answer: "Not always. Whenever two or more nodes are ready at the same time, any of them can go next, and each choice gives a valid order. On this page's graph, A and E are both ready once C is in the order. This visualizer takes the node that has waited longest on the ready list." },
  { question: "What is the time complexity of topological sort?", answer: "Kahn's algorithm runs in O(V + E) time, where V is the number of nodes and E the number of edges: each node joins the ready list and the order once, and each edge lowers one count once. It needs O(V) extra space for the counts and the ready list." },
];

export const meta = {
  title,
  description,
  ogDescription: "Visualize topological sort with Kahn's algorithm. Watch each node join the order once nothing left points into it.",
  canonical: `${BASE_URL}/algorithm/topological-sort`,
  ogImage: OG_IMAGE,
  dateModified,
  jsonLd: makeJsonLd({
    name: "Topological Sort Visualizer",
    title,
    description,
    url: `${BASE_URL}/algorithm/topological-sort`,
    aboutName: "Topological sorting",
    aboutDescription: "An order of the nodes of a directed acyclic graph in which, for every directed edge u → v, u comes before v.",
    sameAs: "https://en.wikipedia.org/wiki/Topological_sorting",
    datePublished: "2026-12-03",
    dateModified,
    faq,
  }),
};

export default function TopologicalSortPage() {
  return (
    <AlgorithmLanding
      live={live}
      subtitle="Visualize how Kahn's algorithm puts the nodes of a directed graph in order, so that every arrow points forward. Draw a DAG and watch each node join the order once nothing left points into it."
      howItWorks={{
        description: [
          "A topological sort lists the nodes of a directed acyclic graph (DAG) so that every edge points forward: if A → B is an edge, A comes before B. Think of tasks, each waiting for the tasks that point into it. A graph can have many such orders or, if it has a cycle, none.",
          "Kahn's algorithm, published by Arthur Kahn in 1962, builds the order front to back. It counts the edges pointing into each node; a node with none left is ready. It takes a ready node, adds it to the order and lets its edges go, which can make other nodes ready. When several nodes are ready at once, any of them may go next; this visualizer takes the one that has waited longest.",
        ],
        steps: [
          "Count the edges pointing into each node",
          "Every node with a count of 0 is ready: add it to the ready list",
          "Take the ready node that has waited longest and add it to the order",
          "Its edges no longer count: lower the count of each node they point to",
          "A node whose count reaches 0 is ready: add it to the ready list",
          "Repeat until the ready list is empty; a node left out means a cycle",
        ],
      }}
      useCases={[
        { text: "Build systems — compiling each file after the files it depends on" },
        { text: "Course planning — taking each class after its prerequisites" },
        { text: "Spreadsheets — recalculating each cell after the cells its formula reads" },
      ]}
      faq={faq}
    />
  );
}

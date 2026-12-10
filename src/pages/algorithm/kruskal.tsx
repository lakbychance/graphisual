import { AlgorithmLanding } from "@/landing/AlgorithmLanding";
import { kruskal as live } from "@/landing/live/configs";
import { makeJsonLd } from "@/utils/make-json-ld";
import { BASE_URL, OG_IMAGE } from "@/utils/constants";

// The last significant change to this page: its sitemap date and dateModified. Bump it when you change the page.
const dateModified = "2026-12-10";

const title = "Kruskal's Algorithm Visualizer — Minimum Spanning Tree | Graphisual";
const description = "Visualize Kruskal's algorithm building a minimum spanning tree step by step. Watch it add the cheapest edges first, skipping any that would close a loop.";

const faq = [
  { question: "What is a minimum spanning tree?", answer: "A minimum spanning tree (MST) is a set of edges in a connected, weighted, undirected graph that joins every node with the least possible total weight, without forming any cycle. On a graph in pieces, Kruskal's algorithm finds one for each piece: a minimum spanning forest." },
  { question: "What is the difference between Kruskal's and Prim's algorithm?", answer: "Both find minimum spanning trees. Prim's grows one tree outward from a start node, always adding the cheapest edge that leaves it. Kruskal's has no start: it takes the cheapest edge left anywhere in the graph, so several small trees grow at once and merge. On a connected graph both reach the same total weight." },
  { question: "Why does Kruskal's skip some edges?", answer: "An edge whose two ends are already in one group would close a loop, and a tree has no loops, so Kruskal's skips it. The visualizer draws a skipped edge dashed, with the loop it would close lit. Kruskal's keeps going until it has looked at every edge, even once the tree is complete." },
  { question: "Does Kruskal's algorithm work on directed graphs?", answer: "No. It needs an undirected graph, and the visualizer refuses a graph with a one-way edge, for example: Kruskal's MST needs an undirected graph, but A → B is one-way. Negative weights are fine: the most negative edge is simply the cheapest." },
  { question: "What is the time complexity of Kruskal's algorithm?", answer: "Sorting the edges takes O(E log E) time, where E is the number of edges. With a union-find structure, checking and merging groups adds almost nothing on top, so Kruskal's runs in O(E log E) time, which is the same as O(E log V)." },
];

export const meta = {
  title,
  description,
  ogDescription: "Visualize Kruskal's algorithm building a minimum spanning tree. Watch it add the cheapest edges first and skip the ones that would close a loop.",
  canonical: `${BASE_URL}/algorithm/kruskal`,
  ogImage: OG_IMAGE,
  dateModified,
  jsonLd: makeJsonLd({
    name: "Kruskal's Algorithm Visualizer",
    title,
    description,
    url: `${BASE_URL}/algorithm/kruskal`,
    aboutName: "Kruskal's algorithm",
    aboutDescription: "A greedy algorithm that finds a minimum spanning forest of a weighted undirected graph by adding edges in order of increasing weight, skipping any edge that would form a cycle.",
    sameAs: "https://en.wikipedia.org/wiki/Kruskal%27s_algorithm",
    datePublished: "2026-12-03",
    dateModified,
    faq,
  }),
};

export default function KruskalPage() {
  return (
    <AlgorithmLanding
      live={live}
      subtitle="Visualize how Kruskal's algorithm builds a minimum spanning tree from the cheapest edges up. Draw a weighted graph and watch it skip every edge that would close a loop."
      howItWorks={{
        description: [
          "Kruskal's algorithm is a greedy algorithm that finds a minimum spanning tree (MST) for a weighted undirected graph. It sorts every edge by weight, then takes them cheapest first: it adds an edge when its two ends are not yet connected, and skips it when they are, as it would close a loop.",
          "Joseph Kruskal published it in 1956. To tell whether two ends are already connected, it keeps each node in a group, starting with a group of its own, and merges two groups whenever an edge joins them: a union-find structure. In this visualizer, edges that cost the same go in name order. On a graph in pieces it builds one tree for each piece, a spanning forest.",
        ],
        steps: [
          "Sort the edges by weight, cheapest first",
          "Put each node in a group of its own",
          "Take the next edge in that order",
          "If its ends are in different groups, add it to the tree and merge the groups",
          "If they are already in one group, skip it: it would close a loop",
          "Repeat until every edge has been looked at",
        ],
      }}
      useCases={[
        { text: "Network design — laying the least cable that still connects every site" },
        { text: "Clustering — stopping before the last few edges leaves groups of nearby points" },
        { text: "Image segmentation — merging neighboring pixels into regions, most alike first" },
      ]}
      faq={faq}
    />
  );
}

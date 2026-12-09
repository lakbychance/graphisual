// Which smoke flows a changed file calls for, for `smoke.mjs --changed` (build rounds only: the
// full suite before each pull request stays the safety net).
// A flow's group is its name before ":" ("tidy: one undo puts…" is in "tidy").
// The first entry whose pattern matches a changed file wins. Patterns: "folder/" (everything in
// it), "*.ext" (any file ending so), an exact path, or a test on the path. A file no entry matches runs the full suite,
// so shared code (stores, the engine, the board, themes, ui-sdk, hooks…) needs no entry.

/** Always run: the app loads, one landing page, one app run. */
export const CORE = [
  "app loads",
  "landing: dijkstra",
  "app run: dijkstra starts with a Start step, clamps at the start",
];

export const AREAS = [
  // flows.json: the flows added or changed on the branch (smoke.mjs works them out).
  { match: ["harness/verify/flows.json"], groups: "edited flows" },
  // Not app code: docs, notes, unit tests and golden files, agent setup, the harness (its runner
  // too: the core flows exercise it). Tailwind scans some for class names: at most unused CSS.
  // Markdown under src/ is left to the default (the full suite): the app could import it.
  { match: [(f) => f.endsWith(".md") && !f.startsWith("src/"), "LICENSE", "harness/", ".claude/", "*.test.ts", "*.test.tsx", "src/algorithms/engine/__golden__/",
    "src/algorithms/engine/__tests__/", "vitest.config.ts", "eslint.config.js"], groups: [] },
  // The dev-only theme playground (no flow opens it); search-engine files no flow opens.
  { match: ["src/playground/", "public/robots.txt", "public/sitemap.xml", "public/llms.txt"], groups: [] },
  { match: ["src/utils/graph/tidy.ts", "src/utils/graph/tidy.worker.ts", "src/utils/graph/tidyRequest.ts"], groups: ["tidy"] },
  // The landing pages; the lab borrows their live graphs.
  { match: ["src/landing/live/"], groups: ["landing", "lab"] },
  { match: ["src/landing/", "src/pages/", "plugins/vite-plugins/prerender.ts"], groups: ["landing"] },
  { match: ["src/lab/"], groups: ["lab"] },
  { match: ["src/components/ui/graph-generator/"], groups: ["generate", "generate menu", "start on pick", "phones", "hint"] },
  { match: ["src/components/ui/algorithm-picker.tsx"],
    groups: ["algorithm menu", "picker", "start on pick", "hint", "astar", "tidy", "link"] },
];

/** The entry for a repo-relative path, or undefined (→ the full suite). */
export function areaOf(file) {
  return AREAS.find(({ match }) => match.some((m) =>
    typeof m === "function" ? m(file)
      : m.endsWith("/") ? file.startsWith(m) : m.startsWith("*") ? file.endsWith(m.slice(1)) : file === m));
}

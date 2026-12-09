# Graphisual

[![React Doctor](https://www.react.doctor/share/badge?p=graphisual&s=97&w=137&f=43)](https://www.react.doctor/share?p=graphisual&s=97&w=137&f=43)

An interactive graph editor and algorithm visualiser you learn with: draw a graph, then watch an
algorithm run step by step with a narrated Notebook, or run it yourself.

## What you can do

- Draw a graph on the canvas or write it as a text edge list, or generate one
- Tidy a crowded graph so it reads clearly, keeping its shape
- Watch an algorithm play on its own or one step at a time
- Follow each step in the Notebook: what happened in plain words, the pseudocode line, and the queue, stack or table
- Run it yourself: make the algorithm's choices, with hints when you get stuck
- Share a link that opens the same graph, algorithm and step
- Learn each algorithm on its own page (`/algorithm/<id>`), with a live graph to try
- Use it on a phone, in a simpler layout
- Export the graph as SVG or PNG; undo and redo; three themes; install it as an app (PWA)

## Algorithms

The app groups them in three tabs:

| Tab | Algorithms |
|---|---|
| Traversal | BFS, DFS, cycle detection, topological sort (Kahn's) |
| Pathfinding | BFS path, DFS path, Dijkstra's, A*, Bellman-Ford |
| Spanning tree | Prim's, Kruskal's |

## Architecture

**One engine, adapters per algorithm** (`src/algorithms/`). Each algorithm is an adapter that
reports what it did as a list of events; `index.ts` registers them all with the registry. The engine
(`engine/`) turns events into frames, steps and narration, and drives Run it. The app and the
landing pages run the same engine, so a run plays out the same in both.

**Landing pages** (`src/pages/algorithm/`, `src/landing/`). One file per algorithm, prerendered to
static HTML at build time and hydrated with a live graph.

**Two renderers** (`src/components/Graph/` for SVG, the default; `src/components/GraphCanvas/` for
Canvas). `GraphRenderer` picks one from the user's settings.

**Custom Vite plugins** (`plugins/vite-plugins/`):
- `prerender`: renders `src/pages/` to static HTML (page metadata checked with Zod), inlines
  critical CSS, and serves the pages from the dev server too
- `pwa`: the web app manifest and service worker
- `jsonld`: stamps the app version into the page's structured data
- `analytics`: Google Analytics, in Vercel production builds only
- `bundle-analyzer`: a bundle report, with `ANALYZE=true` (`pnpm build:analyze`)
- `react-scan`: render-performance overlay, on the dev server only

**UI layer and themes** (`src/components/ui-sdk/`, `src/theme/`). Controls are built on
[ui-sdk](https://ui-sdk.dev) primitives with a token-driven stylesheet. The three themes (Paper,
Tungsten, Blueprint) are token sets only; `src/theme/README.md` explains them. On the dev server,
`/theme-playground` shows every control in every theme.

**State** (`src/store/`). Zustand stores: the graph store (which also holds the current run), snapshot-based
undo/redo, and persisted settings such as theme and renderer.

## Tech stack

React 19 · React Compiler · TypeScript · Vite · Zustand · Tailwind CSS v4 · ui-sdk · Motion · Zod · Vitest

## Getting started

The repo pins its pnpm version in `package.json` (`packageManager`). With Corepack enabled, plain
`pnpm` uses it; otherwise prefix commands with `npx -y pnpm@<that version>`.

```bash
pnpm install
pnpm dev        # dev server on port 3000
pnpm test:run   # unit tests
pnpm lint
pnpm build      # typecheck and production build into build/
```

## How work is done here

Changes are made by Claude Code agents through a small harness (the `/work` skill): each job gets
its own git worktree and branch, a builder makes each change, a separate inspector checks it, the
checks (gate and smoke) must pass, and the job ends in a pull request the owner merges. Start with
`CLAUDE.md`; the full picture is in `harness/README.md`.

## License

MIT

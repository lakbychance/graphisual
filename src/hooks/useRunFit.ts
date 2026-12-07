import { useEffect, useRef, useState } from "react";
import { create } from "zustand";
import type { GraphNode } from "../components/Graph/types";
import { markScale, num, runBounds, VALUE_BADGE, type RunBadges } from "../components/Graph/runMarkShapes";
import { ZOOM } from "../constants/ui";
import { NODE } from "../constants/graph";
import { PHONE_SCREEN } from "./useMediaQuery";
import type { Room } from "../utils/graph/tidy";
import { VisualizationState } from "../constants/visualization";
import { selectStepRun, useGraphStore } from "../store/graphStore";
import { keepsValues, type Run } from "../utils/visualization/runView";

/** Room kept between a badge and the screen edge, in pixels. */
const GUTTER = 8;

/** How far a run may zoom out to fit a short, wide window (a phone on its side) beside the notebook. */
const SHORT_WINDOW_MIN_ZOOM = 0.2;

/**
 * D99: how far out a graph shared by link may open, when it is too big for the usual floor (an upright
 * phone opening a desktop's tidied graph): the whole graph shows, its spacing as shared.
 */
export const OPENED_LINK_MIN_ZOOM = 0.2;

/**
 * The floor the fits may go down to for a big graph a link opened (`OPENED_LINK_MIN_ZOOM`, D99), as
 * long as it is that graph, unedited: its run's fits, the view leaving the run gives back (D108), and
 * its fits when the window changes size; null: the usual floors.
 */
let openedLinkFloor: number | null = null;

/** A link opened a graph bigger than a link's box: the fits show it whole, as far out as it takes (D99). */
export function letOpenedLinkZoomOut() {
  openedLinkFloor = OPENED_LINK_MIN_ZOOM;
}

/** A phone on its side: the notebook sits beside the graph and the graph may zoom out further. */
export const isShortWindow = ({ width, height }: Size) => height <= 500 && width >= 560;

/** The smallest zoom a fit may take on a window of this size (see `openedLinkFloor`). */
function floorFor(size: Size) {
  const usual = isShortWindow(size) ? SHORT_WINDOW_MIN_ZOOM : ZOOM.MIN;
  return Math.min(usual, openedLinkFloor ?? usual);
}

interface View {
  zoom: number;
  pan: { x: number; y: number };
}

interface Size {
  width: number;
  height: number;
}

/** The badges this run hangs on its nodes, the value badge as wide as the run ever writes it. */
function badgesOf(run: Run): RunBadges {
  let valueWidth = 0;
  if (keepsValues(run.algorithmId)) {
    valueWidth = VALUE_BADGE.width(num(undefined));
    for (const e of run.events) {
      if (e.type === "relax") valueWidth = Math.max(valueWidth, VALUE_BADGE.width(num(e.next), num(e.old)));
      else if (e.type === "count") for (const { value } of e.counts) valueWidth = Math.max(valueWidth, VALUE_BADGE.width(num(value)));
      else if ((e.type === "start" || e.type === "enqueue" || e.type === "settle") && e.value !== undefined) {
        valueWidth = Math.max(valueWidth, VALUE_BADGE.width(num(e.value)));
      }
    }
  }
  return { valueWidth };
}

/** How far the floating bars and panels reach in from each edge of the screen, in pixels. */
interface Insets {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

const NO_INSETS: Insets = { top: 0, bottom: 0, left: 0, right: 0 };

/** Whether the box shows whole on a screen of this size, clear of the bars and `gutter` pixels in from the edges. */
function shows(box: ReturnType<typeof runBounds>, { zoom, pan }: View, { width, height }: Size, insets: Insets, gutter: number) {
  // Screen point (s, t) shows graph point ((s - width / 2) / zoom - pan.x, (t - height / 2) / zoom - pan.y).
  const left = (insets.left + gutter - width / 2) / zoom - pan.x;
  const right = (width / 2 - insets.right - gutter) / zoom - pan.x;
  const top = (insets.top + gutter - height / 2) / zoom - pan.y;
  const bottom = (height / 2 - insets.bottom - gutter) / zoom - pan.y;
  return box.minX >= left && box.maxX <= right && box.minY >= top && box.maxY <= bottom;
}

/**
 * The view the app last gave a generated graph (see `fitNewGraph`), while it is still the app's: once
 * the learner moves the view or edits the graph, it is theirs, and no longer counts as the one it opened in.
 */
let newGraphView: View | null = null;

/** The window size `newGraphView` was fitted for. */
let newGraphSize: Size | null = null;

/** Whether `newGraphView` keeps clear of the algorithm's hint (a phone on its side, D106). */
let newGraphHinted = false;

/**
 * Whether `newGraphView` is the view a link's graph opened in, taken over as it was (`keepOpenedView`):
 * it fits again only for a phone on its side, where the algorithm's hint would sit on nodes (D106).
 */
let newGraphKeptOpen = false;

/** Whether the app (one of the fits here), not the learner, is moving the view. */
let appMoving = false;

/** Moves the view to `view` as the app (see `appMoving`). */
function setView(view: View) {
  const { setViewportZoom, setViewportPan } = useGraphStore.getState();
  appMoving = true;
  try {
    setViewportZoom(view.zoom);
    setViewportPan(view.pan.x, view.pan.y);
  } finally {
    appMoving = false;
  }
}

useGraphStore.subscribe((state, prev) => {
  const edited = state.data.nodes !== prev.data.nodes || state.data.edges !== prev.data.edges;
  // Edited or replaced (a new graph, another link), a big opened graph is no longer the one it was.
  if (edited) openedLinkFloor = null;
  if (!newGraphView) return;
  const moved = state.viewport !== prev.viewport && !appMoving && !same(state.viewport, newGraphView);
  if (edited || moved) newGraphView = null;
});

/** The view a graph opens in (see `setGraph`), or the one a generated graph was fitted to (`fitNewGraph`). */
const isOpeningView = (view: View) => (view.zoom === 1 && view.pan.x === 0 && view.pan.y === 0) || (newGraphView !== null && same(view, newGraphView));

/**
 * The view that shows every node and its badges whole, clear of the bars, when the current one cuts
 * something off: centred on them and zoomed out no more than it takes, down to `minZoom` (below the
 * app's usual floor in a short window; at that zoom, as well as it can). Null when everything already shows, or when the learner has zoomed or panned away from the
 * view the graph opened in and left nodes off screen (they chose to look at part of the graph).
 */
export function runFit(
  nodes: readonly GraphNode[], badges: RunBadges, size: Size, view: View, insets: Insets = NO_INSETS, minZoom: number = ZOOM.MIN,
  appsOwnView = false,
): View | null {
  if (nodes.length === 0 || shows(runBounds(nodes, badges, markScale(view.zoom)), view, size, insets, GUTTER)) return null;
  const bodies = runBounds(nodes, { valueWidth: 0 }, 1);
  // (`appsOwnView`: the view is one the app set, not the learner, so it fits whatever is off screen.)
  if (!appsOwnView && !isOpeningView(view) && !shows(bodies, view, size, NO_INSETS, 0)) return null;
  return fitFrom(nodes, badges, size, insets, minZoom, view.zoom);
}

/**
 * The view centred on every node and its badges, clear of the bars, at the largest zoom from `top`
 * down to `minZoom` that shows them whole (at `minZoom`, as well as it can, when none does).
 */
function fitFrom(nodes: readonly GraphNode[], badges: RunBadges, size: Size, insets: Insets, minZoom: number, top: number): View {
  const centred = (zoom: number) => {
    const box = runBounds(nodes, badges, markScale(zoom));
    const pan = {
      x: (insets.left - insets.right) / (2 * zoom) - (box.minX + box.maxX) / 2,
      y: (insets.top - insets.bottom) / (2 * zoom) - (box.minY + box.maxY) / 2,
    };
    return { box, view: { zoom, pan } };
  };
  for (let step = 0; top - step / 100 >= minZoom; step++) {
    const { box, view: fit } = centred(Math.round((top - step / 100) * 100) / 100);
    if (shows(box, fit, size, insets, GUTTER)) return fit;
  }
  return centred(Math.min(top, minZoom)).view;
}

/** What the run fit keeps the graph clear of (see `barInsets`). */
const RUN_AVOID = "[data-run-fit-avoid]";

/**
 * What a generated graph is kept clear of: what a run is, and the settings key wherever it shows (on an
 * upright phone a run lets the graph pass under it, but a new graph has the whole screen to itself).
 */
const NEW_GRAPH_AVOID = `${RUN_AVOID}, [data-new-graph-fit-avoid]`;

/** The hint of the algorithm picked ("Select a node"), while it shows. */
const HINT = "[data-algorithm-hint]";

/** What a tidied graph is kept clear of: what a generated graph is, and the hint of the algorithm picked. */
const TIDY_AVOID = `${NEW_GRAPH_AVOID}, ${HINT}`;

/**
 * Whether a generated graph keeps clear of the algorithm's hint too (as a tidied one does): on a phone
 * on its side, where the hint would sit on nodes (D106), while it shows.
 */
const avoidsHint = (size: Size) => isShortWindow(size) && document.querySelector(HINT) !== null;

/**
 * The bars and panels that float over the graph, marked `data-run-fit-avoid`: the toolbar, the step
 * controls, the notebook, and on wider screens the zoom, history and settings corners. A bar covers the rows along the top or bottom edge it sits nearer; one
 * marked `data-run-fit-avoid="right"` (the notebook's side panel) covers the columns along the right.
 * Each is fixed to the screen and measured where it rests, not where its entrance has it now.
 */
function barInsets(size: Size, only: (bar: HTMLElement) => boolean = () => true, avoid = RUN_AVOID): Insets {
  const insets = { ...NO_INSETS };
  for (const bar of document.querySelectorAll<HTMLElement>(avoid)) {
    const top = bar.offsetTop;
    const bottom = top + bar.offsetHeight;
    if (bottom <= top || !only(bar)) continue;
    if (bar.dataset.runFitAvoid === "right") insets.right = Math.max(insets.right, size.width - bar.offsetLeft);
    else if (top + bottom < size.height) insets.top = Math.max(insets.top, bottom);
    else insets.bottom = Math.max(insets.bottom, size.height - top);
  }
  return insets;
}

/**
 * How far up from the bottom of the window a phone's notebook sheet reaches while it is open (half), or
 * at peek while the step's list of edges is open, in pixels; null while it shows only the step's headline
 * and tally line (peek), and in a short window, where it sits
 * beside the graph. The run fit makes room for it (see `useRunFit`). Set by `NotebookSheet` to where
 * the sheet comes to rest, so the graph moves with the sheet rather than after it.
 */
export const useSheetRoom = create<{ room: number | null }>(() => ({ room: null }));

/** The window's size, kept up to date. */
export function useWindowSize(): Size {
  const [size, setSize] = useState<Size>(() => ({ width: window.innerWidth, height: window.innerHeight }));
  useEffect(() => {
    const onResize = () => setSize({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return size;
}

/**
 * Moves the view to `fit`; returns what puts the view back as it was, unless the learner has moved it
 * since: unless it is no longer `current()`, the view the app last gave (`fit` itself by default).
 */
function moveTo(fit: View, current: () => View = () => fit): () => void {
  const before = useGraphStore.getState().viewport;
  setView(fit);
  return () => {
    if (same(useGraphStore.getState().viewport, current())) setView(before);
  };
}

/**
 * The view that fits the whole graph on the free canvas, as large as it shows whole, up to 100%. A
 * small bar (the settings key, a phone's toolbar narrower than half the screen) need not take its
 * whole row: the graph may sit beside it, as long as no node comes under it; one it would come under
 * takes its row, and the graph fits again. `panel`: how far a panel beside the graph (the edge list)
 * reaches in from the right.
 */
function fitFree(nodes: readonly GraphNode[], size: Size, minZoom: number, avoid = RUN_AVOID, panel = 0): View {
  const bars = [...document.querySelectorAll<HTMLElement>(avoid)].filter((bar) => bar.offsetHeight > 0);
  const rows = new Set(bars.filter((bar) => bar.dataset.runFitAvoid === "right" || bar.offsetWidth >= size.width / 2));
  for (;;) {
    const insets = barInsets(size, (bar) => rows.has(bar), avoid);
    insets.right = Math.max(insets.right, panel);
    const fit = fitFrom(nodes, { valueWidth: 0 }, size, insets, minZoom, 1);
    const box = runBounds(nodes, { valueWidth: 0 }, markScale(fit.zoom));
    // Screen point (s, t) shows graph point ((s - width / 2) / zoom - pan.x, (t - height / 2) / zoom - pan.y).
    const screen = (x: number, y: number) => [(x + fit.pan.x) * fit.zoom + size.width / 2, (y + fit.pan.y) * fit.zoom + size.height / 2];
    const [left, top] = screen(box.minX, box.minY);
    const [right, bottom] = screen(box.maxX, box.maxY);
    const under = bars.filter((bar) => !rows.has(bar)
      && left < bar.offsetLeft + bar.offsetWidth + GUTTER && right > bar.offsetLeft - GUTTER
      && top < bar.offsetTop + bar.offsetHeight + GUTTER && bottom > bar.offsetTop - GUTTER);
    if (under.length === 0) return fit;
    for (const bar of under) rows.add(bar);
  }
}

/** Whether two views are the same. */
const same = (a: View, b: View) => a.zoom === b.zoom && a.pan.x === b.pan.x && a.pan.y === b.pan.y;

/**
 * Fits a graph just generated on the free canvas, clear of the bars and the settings key (and on a
 * phone on its side, the algorithm's hint, D106): where graphs open (100%, centred) when it shows whole
 * there, and otherwise as large as it shows whole, up to 100% (`fitFree`). The edge list, if open,
 * then makes room for it as it does for any new graph (`usePanelFit` takes this view for the one the
 * graph opened in). With reduced motion the view jumps rather than glides.
 */
export function fitNewGraph() {
  const { data } = useGraphStore.getState();
  if (data.nodes.length === 0) return;
  const size = { width: window.innerWidth, height: window.innerHeight };
  const opening: View = { zoom: 1, pan: { x: 0, y: 0 } };
  const hinted = avoidsHint(size);
  const avoid = hinted ? TIDY_AVOID : NEW_GRAPH_AVOID;
  const fit = shows(runBounds(data.nodes, { valueWidth: 0 }, 1), opening, size, barInsets(size, undefined, avoid), GUTTER)
    ? opening
    : fitFree(data.nodes, size, floorFor(size), avoid);
  setView(fit);
  newGraphView = fit;
  newGraphSize = size;
  newGraphHinted = hinted;
  newGraphKeptOpen = false;
}

/**
 * Whether every node shows where graphs open (100%, centred), clear of the bars and the settings key
 * (`fitNewGraph`'s bars), even if one comes closer to the screen edge than a fit would put it.
 */
export function opensWhole(): boolean {
  const { data } = useGraphStore.getState();
  const size = { width: window.innerWidth, height: window.innerHeight };
  const bodies = {
    minX: Math.min(...data.nodes.map((n) => n.x - n.r)),
    maxX: Math.max(...data.nodes.map((n) => n.x + n.r)),
    minY: Math.min(...data.nodes.map((n) => n.y - n.r)),
    maxY: Math.max(...data.nodes.map((n) => n.y + n.r)),
  };
  return shows(bodies, { zoom: 1, pan: { x: 0, y: 0 } }, size, barInsets(size, undefined, NEW_GRAPH_AVOID), 0);
}

/**
 * Takes the view a link's graph opens in (100%, centred) for the app's, without moving it, as long as
 * the learner leaves it be: turned on its side, a phone fits the graph as a generated one, clear of the
 * algorithm's hint (D106). Other windows (a phone upright, its address bar coming and going, a laptop)
 * keep the view as it opened.
 */
export function keepOpenedView() {
  const { viewport } = useGraphStore.getState();
  newGraphView = { zoom: viewport.zoom, pan: viewport.pan };
  newGraphSize = { width: window.innerWidth, height: window.innerHeight };
  newGraphHinted = false;
  newGraphKeptOpen = true;
}

/** The edge list panel beside the graph, if it is open: how far it reaches in from the right. */
function panelReach(size: Size) {
  const panel = document.querySelector<HTMLElement>(".tp-dock");
  return panel ? size.width - panel.offsetLeft : 0;
}

/**
 * The room a tidied graph's node centres have (see `tidyLayout`): the free canvas, clear of the bars,
 * the settings key, the algorithm's hint and the edge list, at 50%, less a node.
 */
export function tidyRoom(): Room {
  const size = { width: window.innerWidth, height: window.innerHeight };
  // At a zoom still easy to read, 50%, even in a short window (a phone on its side, D85), where the
  // view itself may go further out: Tidy should not count on that to spread a graph.
  const floor = ZOOM.MIN;
  // Every bar takes its row: a graph that fills the room reaches the edges, small bars and all.
  const insets = barInsets(size, undefined, TIDY_AVOID);
  insets.right = Math.max(insets.right, panelReach(size));
  const node = runBounds([{ id: 0, x: 0, y: 0, r: NODE.RADIUS }], { valueWidth: 0 }, markScale(floor));
  return {
    width: (size.width - insets.left - insets.right - 2 * GUTTER) / floor - (node.maxX - node.minX),
    height: (size.height - insets.top - insets.bottom - 2 * GUTTER) / floor - (node.maxY - node.minY),
    // On a phone (upright or on its side) rims may come closer (D91).
    phone: window.matchMedia?.(PHONE_SCREEN).matches ?? false,
  };
}

/**
 * Fits the graph Tidy has laid out (`nodes`, where they come to rest) on the free canvas, as a
 * generated graph is (`fitFree`): as large as it shows whole, up to 100%, down to the usual floors,
 * clear of the bars, the settings key, the algorithm's hint and the edge list if it is open. The view glides there while
 * the nodes do (with reduced motion it jumps), one move.
 */
export function fitTidied(nodes: readonly GraphNode[]) {
  if (nodes.length === 0) return;
  const size = { width: window.innerWidth, height: window.innerHeight };
  setView(fitFree(nodes, size, isShortWindow(size) ? SHORT_WINDOW_MIN_ZOOM : ZOOM.MIN, TIDY_AVOID, panelReach(size)));
}

/**
 * Keeps a generated graph whole on screen when the window changes size (a phone turned): as long as the
 * view is still the one the app gave it (`fitNewGraph`) and the window is no longer the size it was
 * fitted for, it fits again once the page has laid itself out for the new size. On a phone on its side
 * it also fits again when the algorithm's hint comes or goes (`hint`: it shows), so no node sits under
 * it (D106). The edge list (`usePanelFit`) and a run (`useRunFit`) look after the view while they are
 * open, so it waits for them, and fits once they have put the view back (a phone turned during a run
 * fits when the run ends).
 */
export function useNewGraphFit(panelOpen: boolean, hint: boolean) {
  const size = useWindowSize();
  const running = useGraphStore((s) => selectStepRun(s).ends.length > 0);
  useEffect(() => {
    if (panelOpen || running) return;
    return whenLaidOut(true, () => {
      const fitted = newGraphSize;
      if (!newGraphView || !fitted) return;
      if (fitted.width === size.width && fitted.height === size.height && avoidsHint(size) === newGraphHinted) return;
      // A link's graph left as it opened (`keepOpenedView`) fits only for a phone on its side.
      if (newGraphKeptOpen && !isShortWindow(size)) return;
      if (same(useGraphStore.getState().viewport, newGraphView)) fitNewGraph();
    });
  }, [size, panelOpen, running, hint]);
}

/**
 * Keeps the graph clear of the edge list panel while it is open, as a run keeps it clear of the
 * notebook (`runFit`): on opening, the view makes room for every node if it must (none moves when the
 * graph already shows whole beside the panel). While the panel stays open it makes room again when
 * the graph changes (a new graph generated, nodes typed, added or moved; a move once the pointer is
 * let go, never in the middle of a drag) or the window changes size, as long as the learner has not
 * moved the view: it is still the one the panel opened on, the last one it fitted, or the one a new
 * graph opens in. On closing, the view goes back to where it was (where a new graph opens, if one came
 * meanwhile), unless the learner has moved it. When nodes that came while it was open (typed, or a new
 * graph) would not all show there, the graph fits the canvas the panel leaves free instead, as large
 * as it shows whole, up to 100%. With reduced motion the view jumps rather than glides.
 */
export function usePanelFit(open: boolean) {
  const size = useWindowSize();
  const nodes = useGraphStore((s) => s.data.nodes);
  // The view to go back to on closing, the view the panel last fitted (null: none yet), and the nodes there were on opening.
  const views = useRef<{ before: View; fit: View | null; had: Set<number> } | null>(null);

  useEffect(() => {
    if (!open) return;
    const { viewport, data } = useGraphStore.getState();
    views.current = { before: { zoom: viewport.zoom, pan: viewport.pan }, fit: null, had: new Set(data.nodes.map((n) => n.id)) };
    return () => {
      const own = views.current;
      views.current = null;
      const { data, viewport } = useGraphStore.getState();
      if (!own?.fit || !same(viewport, own.fit)) return;
      const { before, had } = own;
      // Nodes that came while the panel was open (typed, or a new graph) and would be off screen there:
      // the graph fits the canvas the panel leaves free, as large as it shows whole, up to 100%.
      const added = data.nodes.filter((n) => !had.has(n.id));
      const size = { width: window.innerWidth, height: window.innerHeight };
      const insets = barInsets(size);
      const back = added.length === 0 || shows(runBounds(added, { valueWidth: 0 }, markScale(before.zoom)), before, size, insets, GUTTER)
        ? before
        : fitFree(data.nodes, size, floorFor(size));
      setView(back);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const refit = () => {
      const own = views.current;
      if (!own) return;
      const { data, viewport } = useGraphStore.getState();
      const view = { zoom: viewport.zoom, pan: viewport.pan };
      const graphsOwn = isOpeningView(view);
      // The learner moved the view: it stays where they put it.
      if (!graphsOwn && !same(view, own.fit ?? own.before)) return;
      // A new graph put the view back where graphs open: closing goes back there.
      if (graphsOwn && !same(view, own.fit ?? own.before)) own.before = view;
      const floor = floorFor(size);
      const insets = barInsets(size);
      // The panel (not marked for runs, which it leaves as they begin), beside the graph.
      const panel = document.querySelector<HTMLElement>(".tp-dock");
      if (panel) insets.right = Math.max(insets.right, size.width - panel.offsetLeft);
      const fit = runFit(data.nodes, { valueWidth: 0 }, size, view, insets, floor, true);
      if (!fit) return;
      own.fit = fit;
      setView(fit);
    };
    // In the middle of a drag the view holds still, and makes room once the pointer is let go.
    if (!pointerDown) return refit();
    window.addEventListener("pointerup", refit, { once: true });
    return () => window.removeEventListener("pointerup", refit);
  }, [open, nodes, size]);
}

/**
 * When the edge list closes because the window became a phone (D89; not when the learner closes it),
 * the whole graph fits the free canvas once, as a generated graph does (`fitFree`): as large as it
 * shows whole, up to 100%, down to the usual floors (a graph too big for them shows as much as it
 * can, centred). It waits for the panel to leave, which hands over anything still typed, and for the
 * page to lay itself out for the phone. The view stays where it is when every node already shows, or
 * when the learner moves it meanwhile.
 */
export function usePhoneCloseFit(open: boolean, phone: boolean) {
  const wasOpen = useRef(open);
  useEffect(() => {
    const closed = wasOpen.current && !open;
    wasOpen.current = open;
    if (!closed || !phone) return;
    let moved = false;
    const stop = useGraphStore.subscribe((state, prev) => {
      if (state.viewport !== prev.viewport && !appMoving) moved = true;
    });
    let cancel = () => {};
    let frame = requestAnimationFrame(function waitForPanel() {
      if (document.querySelector(".tp-dock")) {
        frame = requestAnimationFrame(waitForPanel);
        return;
      }
      cancel = whenLaidOut(true, () => {
        stop();
        const { data, viewport } = useGraphStore.getState();
        if (moved || data.nodes.length === 0) return;
        const size = { width: window.innerWidth, height: window.innerHeight };
        const view = { zoom: viewport.zoom, pan: viewport.pan };
        if (shows(runBounds(data.nodes, { valueWidth: 0 }, markScale(view.zoom)), view, size, barInsets(size, undefined, NEW_GRAPH_AVOID), GUTTER)) return;
        setView(fitFree(data.nodes, size, floorFor(size), NEW_GRAPH_AVOID));
      });
    });
    return () => {
      cancelAnimationFrame(frame);
      cancel();
      stop();
    };
  }, [open, phone]);
}

/** Whether a mouse button, finger or pen is down on the page (a drag may be going on). */
let pointerDown = false;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => (pointerDown = true), true);
  window.addEventListener("pointerup", () => (pointerDown = false), true);
  window.addEventListener("pointercancel", () => (pointerDown = false), true);
}

/**
 * Keeps a run's nodes and badges on screen (see `runFit`): when a run begins, the view makes room for
 * them if it must, and when the run ends it goes back to where it was, unless the learner has moved it
 * meanwhile. A run that ends by itself (Auto) leaves its result on the graph, so the view waits until
 * that result is cleared. The graph fills the window, so the window is the screen it fits. On a phone
 * it also makes room for the notebook sheet when it opens (`useSheetRoom`), and gives it back when it
 * closes, as long as the learner has not moved the view meanwhile. With reduced motion the view jumps
 * rather than glides (`useSpringViewport`).
 */
export function useRunFit() {
  const run = useGraphStore(selectStepRun);
  // Stops waiting to put back the view of a run that ended by itself.
  const waiting = useRef<(() => void) | null>(null);
  useEffect(() => () => waiting.current?.(), []);
  const size = useWindowSize();
  // The view the app last gave this run (its fit, or the view it began in when it needed none): once
  // the view is another, the learner has moved it, and the app leaves it be.
  const appView = useRef<View | null>(null);
  const room = useSheetRoom((s) => s.room);

  // The window size each fit last ran for: a new size may mean a phone turned (see `whenLaidOut`).
  const runSize = useRef(size);
  const roomSize = useRef(size);

  useEffect(() => {
    if (run.ends.length === 0) return;
    waiting.current?.();
    waiting.current = null;
    const resized = runSize.current !== size;
    runSize.current = size;
    let putBack: (() => void) | null = null;
    const cancel = whenLaidOut(resized, () => {
      const store = useGraphStore.getState();
      const before = store.viewport;
      // A big shared graph shows whole, below the usual floor if it must (D99).
      const floor = floorFor(size);
      const fit = runFit(store.data.nodes, badgesOf(run), size, before, barInsets(size), floor);
      appView.current = fit ?? { zoom: before.zoom, pan: before.pan };
      if (fit) putBack = moveTo(fit, () => appView.current ?? fit);
    });
    return () => {
      cancel();
      const back = putBack;
      if (!back) return;
      if (useGraphStore.getState().visualization.state !== VisualizationState.DONE) return back();
      const stop = useGraphStore.subscribe((state) => {
        if (state.visualization.state === VisualizationState.DONE) return;
        stop();
        waiting.current = null;
        back();
      });
      waiting.current = stop;
    };
  }, [run, size]);

  // The sheet opened: room for it along the bottom, from the view the app gave (never one the learner
  // chose); on closing, the view goes back, unless the learner has moved it since.
  useEffect(() => {
    const resized = roomSize.current !== size;
    roomSize.current = size;
    if (room === null || run.ends.length === 0) return;
    let undo: (() => void) | null = null;
    const cancel = whenLaidOut(resized, () => {
      const own = appView.current;
      const { data, viewport } = useGraphStore.getState();
      const view = { zoom: viewport.zoom, pan: viewport.pan };
      if (!own || !same(view, own)) return;
      const insets = barInsets(size);
      insets.bottom = Math.max(insets.bottom, room);
      const fit = runFit(data.nodes, badgesOf(run), size, view, insets, floorFor(size), true);
      if (!fit) return;
      appView.current = fit;
      const putBack = moveTo(fit);
      undo = () => {
        putBack();
        if (appView.current === fit) appView.current = own;
      };
    });
    return () => {
      cancel();
      undo?.();
    };
  }, [room, run, size]);
}

/**
 * Runs `fit` now, or when `later`, once the page has laid itself out again, two frames on: after the
 * window changes size (a phone turned) the notebook may switch between the sheet and the side panel,
 * and the fit must measure the bars where they now rest, not where they were. Returns what cancels it.
 */
function whenLaidOut(later: boolean, fit: () => void): () => void {
  if (!later) {
    fit();
    return () => {};
  }
  let frame = requestAnimationFrame(() => {
    frame = requestAnimationFrame(fit);
  });
  return () => cancelAnimationFrame(frame);
}

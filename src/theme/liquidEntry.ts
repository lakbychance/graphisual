/**
 * The way into the Liquid theme: its glass is ready before any of it shows.
 *
 * Liquid's glass is a chunk of its own (`src/liquid/`), which no other theme downloads. So the
 * theme never goes on the page ahead of it:
 * - Opened with Liquid saved (`openOnLiquid`), the page stays behind a plain curtain (`WAIT`, which
 *   the page's head puts up before anything else runs: `liquidHead` in vite.config.ts) while the
 *   chunk comes, and the board is rendered only once it has, with its glass. The glass takes the
 *   curtain down when every glass in view has drawn (`src/liquid/ready.ts`).
 * - Chosen in Settings (`enterLiquid`), the theme changes only once the chunk is here, and the page
 *   keeps showing the theme it had until the glass has drawn: the browser holds that picture while
 *   the page changes underneath (a view transition, cut with no fade), or, where it cannot, the
 *   curtain covers the change.
 * A chunk that cannot be had (offline) never holds the page back: Liquid then shows with its CSS
 * look, as it does without WebGL2.
 *
 * Only in builds with `__LIQUID_THEME__`: every caller asks that first, so a production build keeps
 * none of this.
 */
import { THEME, type Theme } from "./constants";
import { setGlassRestart } from "./glassPreview";

type LiquidChunk = typeof import("../liquid");

/** On <html> while the page waits behind the curtain for its glass (styled in the page's head). */
export const WAIT = "data-glass-wait";
/** On <html> while the page changes to Liquid under the picture of the theme it had (`liquid.css`). */
const SWAP = "data-glass-swap";
/**
 * How long the page waits for its glass before it shows without it, ms: from the moment the app
 * starts when it opens with Liquid saved (its glass code may itself be what does not come), from
 * the change of theme when Liquid is chosen in Settings.
 */
export const DEADLINE = 1000;
/**
 * How long the page waits, from the same moment, once some of its glass has drawn (ms): the glass
 * can draw here, so the page waits for the rest of it and shows all at once, a little later (a
 * phone about twice as slow as the slow test phone needs a few frames past `DEADLINE`), where
 * `DEADLINE` would show the rest plain for a blink. A wait that still does not end (one glass
 * that never draws) is cut off here. `DEADLINE` stays the limit for glass that cannot draw at all.
 */
export const DRAWN_DEADLINE = 3000;
/**
 * How much longer the page waits at `DEADLINE` when none of its glass has drawn yet, ms. A slow
 * computer is busiest just then, putting the board on the page, and may hear that its glass can
 * draw a moment after the deadline (a desktop slowed 8x: about 1 load in 10, some 20-30 ms late).
 * Without it, that page showed its plain controls for a blink before the glass. Glass that cannot
 * draw still never keeps the page back past `DEADLINE` + this.
 */
export const DEADLINE_GRACE = 200;
/** When the wait in course ends (`performance.now()`), and how much of it is left, ms; `drawnLeft`: once some glass has drawn. */
let waitEnds = 0;
export const waitLeft = () => Math.max(0, waitEnds - performance.now());
export const drawnLeft = () => Math.max(0, waitEnds + DRAWN_DEADLINE - DEADLINE - performance.now());

/** The glass chunk: not asked for yet, on its way, here, or not to be had. */
type Glass = { state: "idle" | "loading" | "failed"; chunk: null } | { state: "ready"; chunk: LiquidChunk };
let glass: Glass = { state: "idle", chunk: null };
let loading: Promise<LiquidChunk | null> | null = null;
const listeners = new Set<() => void>();
const set = (next: Glass) => {
  glass = next;
  for (const listener of listeners) listener();
};

/** The glass chunk as it stands (for `useSyncExternalStore`, with `watchLiquidGlass`). */
export const liquidGlass = () => glass;
export function watchLiquidGlass(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/**
 * The glass chunk brings a stylesheet of its own, which the page waits for with the chunk's code.
 * A stylesheet that is on its way holds up all painting in WebKit: one that hangs left the page
 * blank for as long as it hung, whatever the deadline said. So a stylesheet still on its way at
 * the deadline is set aside (a `media` that matches nothing: the browser goes on fetching it and
 * no longer waits for it to paint) and applies again the moment it has loaded.
 */
function paintWithoutPendingStyles() {
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]')) {
    if (link.sheet) continue;
    const media = link.media;
    link.media = "not all";
    link.addEventListener("load", () => (link.media = media || "all"), { once: true });
  }
}

/** Downloads the glass chunk (once; a failed download is tried again when next asked for). Null: it cannot be had. */
export function loadLiquid(): Promise<LiquidChunk | null> {
  if (loading) return loading;
  if (glass.state !== "ready") set({ state: "loading", chunk: null });
  // (Whoever waits for the chunk: its stylesheet never keeps the page from painting past the deadline.)
  let here = false;
  const styles = window.setTimeout(() => here || paintWithoutPendingStyles(), DEADLINE);
  const came = () => {
    here = true;
    clearTimeout(styles);
  };
  // (Asked of the build itself, so that one without the theme never has the chunk.)
  loading = (__LIQUID_THEME__ ? import("../liquid") : Promise.reject<LiquidChunk>()).then(
    (chunk) => {
      came();
      set({ state: "ready", chunk });
      return chunk;
    },
    () => {
      came();
      loading = null;
      set({ state: "failed", chunk: null });
      // (The worker the page's head started for the glass has nothing to draw for.)
      const held = window as { __glassWorker?: Worker };
      held.__glassWorker?.terminate();
      delete held.__glassWorker;
      return null;
    },
  );
  return loading;
}

const root = () => document.documentElement;

/**
 * The page opens: with Liquid saved (`saved`) and the board to show (`board`), the glass chunk is fetched and
 * its drawing lane started before the board renders (see `LiquidBoard` in App.tsx). Any other
 * page shows at once: the curtain the head may have put up comes down.
 */
export function openOnLiquid(board: boolean, saved: Theme) {
  if (!board || saved !== THEME.LIQUID) return void root().removeAttribute(WAIT);
  waitEnds = performance.now() + DEADLINE;
  void loadLiquid().then((chunk) => {
    if (chunk) chunk.warmGlass();
    else root().removeAttribute(WAIT);
  });
  // The glass code has not come by the deadline (a download that hangs): the board is rendered
  // without it, in Liquid's CSS look, and takes its glass if the code still comes. (Once the code
  // is here, the glass keeps the same deadline itself: `src/liquid/ready.ts`.)
  window.setTimeout(() => {
    if (glass.state !== "loading") return;
    set({ state: "failed", chunk: null });
    root().removeAttribute(WAIT);
  }, DEADLINE);
}

/** Each change of theme; a change to Liquid that is overtaken by a later one is dropped. */
let changes = 0;
export const themeChanged = () => void changes++;

/**
 * Liquid was chosen: `apply` puts it on the page once its glass chunk is here, and the page shows it
 * only when the glass has drawn.
 */
export function enterLiquid(apply: () => void) {
  const change = ++changes;
  void loadLiquid().then((chunk) => {
    if (change !== changes) return;
    if (!chunk) return apply();
    chunk.warmGlass();
    /** The theme goes on the page, at once; done when its glass has drawn (or will not). */
    const swap = () => {
      waitEnds = performance.now() + DEADLINE;
      chunk.flushSync(apply);
      return chunk.glassShown();
    };
    holdPage(change, swap, apply);
  });
}

/**
 * The page is held as it is (the browser's picture of it, or the curtain where it has none) while
 * `swap` changes it underneath, until what `swap` returns is done. `apply`: what to do if the
 * picture cannot be taken. A change overtaken by a later one (`changes`) lets go at once.
 */
function holdPage(change: number, swap: () => Promise<void>, apply: () => void) {
  const html = root();
  if (typeof document.startViewTransition === "function") {
    html.setAttribute(SWAP, "");
    const done = () => html.removeAttribute(SWAP);
    try {
      // A transition that changes nothing, for its picture of the page as it is: once that
      // picture is over the page (`ready`) the theme changes under it, and the transition is
      // ended when the glass has drawn. (Changed inside the transition's own callback instead,
      // the page would get no frame to draw its glass on until the callback was done.)
      const held = document.startViewTransition(() => {});
      const show = () => held.skipTransition();
      held.ready.then(
        () => (change === changes ? swap().then(show, show) : show()),
        () => change === changes && apply(),
      );
      held.finished.then(done, done);
      return;
    } catch {
      done();
    }
  }
  html.setAttribute(WAIT, "");
  const shown = () => html.removeAttribute(WAIT);
  swap().then(shown, shown);
}

/** Whether the page is held as it is (a picture of it over the page, or the curtain) while Liquid's glass comes. Taps then land on the picture, not on what is under it. */
const held = () => root().hasAttribute(SWAP) || root().hasAttribute(WAIT);
/** Whether the last press began while the page was held (it may end after the page shows again). */
let pressHeld = false;
if (__LIQUID_THEME__ && typeof document !== "undefined") document.addEventListener("pointerdown", () => void (pressHeld = held()), true);
/** Whether the page is held, or the press now ending began while it was. */
export const liquidPageHeld = () => held() || pressHeld;

/** Liquid's glass is taken off the page for a moment to start afresh (`restartLiquidGlass`): the board shows without it meanwhile, under the held page. */
let paused = false;
const pauseListeners = new Set<() => void>();
export const liquidGlassPaused = () => paused;
export function watchLiquidGlassPaused(listener: () => void) {
  pauseListeners.add(listener);
  return () => void pauseListeners.delete(listener);
}
const setPaused = (next: boolean) => {
  paused = next;
  pauseListeners.forEach((listener) => listener());
};

/**
 * Liquid's glass starts afresh, its worker and drawing too (Liquid's "New graphics" switch, or the
 * new graphics failing): the page is held as it is meanwhile, as when Liquid is chosen, and shows
 * again once the new glass has drawn. The board and the graph on it stay. False where Liquid's
 * glass is not on the page.
 */
function restartLiquidGlass(retry = false): boolean {
  if (glass.state !== "ready" || root().getAttribute("data-theme") !== THEME.LIQUID) return false;
  const chunk = glass.chunk;
  const change = ++changes;
  const swap = () => {
    // The glass leaves the page and its engine is shut down (its worker with it); then it comes back, new.
    chunk.flushSync(() => setPaused(true));
    chunk.stopGlass(retry);
    waitEnds = performance.now() + DEADLINE;
    chunk.flushSync(() => setPaused(false));
    return chunk.glassShown();
  };
  // (After the event that asked for it: React's own work for that event is done first.)
  queueMicrotask(() => holdPage(change, swap, () => void swap()));
  return true;
}
if (__LIQUID_THEME__) setGlassRestart(restartLiquidGlass);

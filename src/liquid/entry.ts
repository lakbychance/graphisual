/**
 * The way into the Liquid theme: its glass is ready before any of it shows.
 *
 * Liquid's glass is a chunk of its own (`src/liquid/`), which no other theme downloads. So the
 * theme never goes on the page ahead of it:
 * - Opened with Liquid saved (`openOnLiquid`), the page stays behind a plain curtain (`WAIT`, which
 *   the page's head puts up before anything else runs: `liquidHead` in vite.config.ts) while the
 *   chunk comes, and the board is rendered only once it has, with its glass. The glass takes the
 *   curtain down when every glass in view has drawn (`ready.ts`).
 * - Chosen in Settings (`enterLiquid`), the theme changes only once the chunk is here, and the page
 *   keeps showing the theme it had until the glass has drawn: the browser holds that picture while
 *   the page changes underneath (a view transition, cut with no fade), or, where it cannot, the
 *   curtain covers the change.
 * A chunk that cannot be had (offline) never holds the page back: Liquid then shows with its CSS look.
 *
 * Liquid draws only with WebGPU (`support.ts`): a page opened with Liquid saved on a device where
 * that cannot be had shows the default theme instead, never a glimpse of Liquid.
 *
 * The theme engine calls these as Liquid's needs (`theme.ts`, registered in `src/themes.ts` only in
 * builds that have the theme, so a production build keeps none of this).
 */
import { THEME } from "@/theme/constants";
import type { ThemePartState } from "@/theme/needs";
import { checkLiquidSupport, liquidCould, liquidSupported, rememberedLiquidSupport, watchLiquidSupport } from "./support";
import { watchGraphLook } from "./graph-look";

type LiquidChunk = typeof import("./index");

/** On <html> while the page waits behind the curtain for its glass (styled in the page's head). */
export const WAIT = "data-glass-wait";
/**
 * The curtain's colour, kept as it was (styled in the page's head): a page opened with Liquid saved,
 * not yet known to draw it, waits behind the default theme's background, and keeps that background
 * once Liquid goes on the page under it (its own would show for a blink).
 */
const KEPT_PAPER = "--glass-wait-paper";
/** The curtain comes down (and lets go of a colour it kept). */
export function curtainDown() {
  root().removeAttribute(WAIT);
  root().style.removeProperty(KEPT_PAPER);
}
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

/** The glass chunk: not asked for yet, on its way, here, or not to be had (`part`: the chunk, once here). */
type Glass = { state: "idle" | "loading" | "failed"; part: null } | { state: "ready"; part: LiquidChunk };
let glass: Glass = { state: "idle", part: null };
let loading: Promise<LiquidChunk | null> | null = null;
const listeners = new Set<() => void>();
const set = (next: Glass) => {
  glass = next;
  for (const listener of listeners) listener();
};

/** The glass chunk as it stands, for the theme engine (the board waits while it is on its way). */
export const liquidPart = {
  get: (): ThemePartState => glass,
  watch(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },
};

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
  if (glass.state !== "ready") set({ state: "loading", part: null });
  // (Whoever waits for the chunk: its stylesheet never keeps the page from painting past the deadline.)
  let here = false;
  const styles = window.setTimeout(() => here || paintWithoutPendingStyles(), DEADLINE);
  const came = () => {
    here = true;
    clearTimeout(styles);
  };
  // (Asked of the build itself: a build without the theme must not even reach the chunk, or its
  // worker would be emitted beside the app.)
  loading = (__LIQUID_THEME__ ? import("./index") : Promise.reject<LiquidChunk>()).then(
    (chunk) => {
      came();
      set({ state: "ready", part: chunk });
      return chunk;
    },
    () => {
      came();
      loading = null;
      set({ state: "failed", part: null });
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
 * its drawing lane started before the board renders (the board waits for it: `liquidPart`). Any other
 * page shows at once: the curtain the head may have put up comes down, and whether Liquid can be
 * offered here is asked (`checkLiquidSupport`).
 *
 * Liquid draws only with WebGPU. A device known not to have it, or without it at all, shows the
 * default theme (`toDefault`) from the start. One not known yet waits behind the curtain, in the
 * default theme, for the glass's worker to say: it then shows Liquid once its glass has drawn, or the
 * default theme at once. (The owner expects a saved Liquid never to meet a device without WebGPU,
 * as Liquid is offered only where it works: this is a safety net.)
 */
export function openOnLiquid(board: boolean, saved: boolean, toDefault: () => void) {
  // (A graph look on trial, asked for by link, goes on the page whenever Liquid is: `graph-look.ts`.)
  watchGraphLook(board);
  if (!board) return void curtainDown();
  if (!saved) {
    curtainDown();
    return void whenIdle(checkLiquidSupport);
  }
  if (!liquidCould() || rememberedLiquidSupport() === false) {
    toDefault();
    curtainDown();
    return void whenIdle(checkLiquidSupport);
  }
  waitEnds = performance.now() + DEADLINE;
  // The glass's worker says Liquid cannot draw here: the default theme, and the curtain comes down
  // once it is on the page (a frame later: React puts it there first).
  const unwatch = watchLiquidSupport(() => {
    unwatch();
    if (liquidSupported() !== false) return keepCurtainColour();
    toDefault();
    requestAnimationFrame(curtainDown);
  });
  void loadLiquid().then((chunk) => {
    if (chunk) chunk.warmGlass();
    else curtainDown();
  });
  // The glass code has not come by the deadline (a download that hangs): the board is rendered
  // without it, in Liquid's CSS look, and takes its glass if the code still comes. (Once the code
  // is here, the glass keeps the same deadline itself: `ready.ts`.)
  window.setTimeout(() => {
    if (glass.state !== "loading") return;
    set({ state: "failed", part: null });
    curtainDown();
  }, DEADLINE);
}

/** Liquid is about to go on the page under the curtain, which shows another theme's background: the curtain keeps that background. */
function keepCurtainColour() {
  const html = root();
  if (!html.hasAttribute(WAIT) || html.getAttribute("data-theme") === THEME.LIQUID) return;
  html.style.setProperty(KEPT_PAPER, getComputedStyle(html).getPropertyValue("--color-paper"));
}

/** Once the page has a moment to spare (the check asks the GPU for a device, in a worker of its own). */
const whenIdle = (task: () => void) => {
  if (typeof requestIdleCallback === "function") requestIdleCallback(task, { timeout: 2000 });
  else window.setTimeout(task, 200);
};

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
  swap().then(curtainDown, curtainDown);
}

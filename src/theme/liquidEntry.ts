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
/** When the wait in course ends (`performance.now()`), and how much of it is left, ms. */
let waitEnds = 0;
export const waitLeft = () => Math.max(0, waitEnds - performance.now());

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

/** Downloads the glass chunk (once; a failed download is tried again when next asked for). Null: it cannot be had. */
export function loadLiquid(): Promise<LiquidChunk | null> {
  if (loading) return loading;
  if (glass.state !== "ready") set({ state: "loading", chunk: null });
  // (Asked of the build itself, so that one without the theme never has the chunk.)
  loading = (__LIQUID_THEME__ ? import("../liquid") : Promise.reject<LiquidChunk>()).then(
    (chunk) => {
      set({ state: "ready", chunk });
      return chunk;
    },
    () => {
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
    const html = root();
    /** The theme goes on the page, at once; done when its glass has drawn (or will not). */
    const swap = () => {
      waitEnds = performance.now() + DEADLINE;
      chunk.flushSync(apply);
      return chunk.glassShown();
    };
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
  });
}

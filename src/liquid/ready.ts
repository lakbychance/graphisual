/**
 * The Liquid theme shows all at once: the page waits, unseen, until every glass in view has drawn.
 *
 * The kit marks a host `data-glass-ready` once its glass is on its canvas (in the glass's lane: once
 * the worker has answered that frame), and until then the host wears its CSS look. So that no
 * frame shows that look, the page is kept from view from the commit that puts the glass on it
 * (`showWhenReady`, called by `<LiquidTheme>` as it mounts) until no host in view is without its
 * glass: behind the curtain when the page opens with Liquid saved, behind the picture of the theme
 * it had when Liquid is chosen in Settings (`src/theme/liquidEntry.ts` keeps both; it asks
 * `glassShown` when to let go).
 *
 * The wait has an end (`DEADLINE` in `theme/liquidEntry.ts`): glass that cannot draw (no WebGL2, a drawing lost) or is not
 * there in time never keeps the page back. It then shows with the kit's CSS look, as it always has
 * without WebGL2, and the glass arrives on it when it can. Glass that has shown it can draw (some
 * of it has, by that deadline) is waited for a while longer (`DRAWN_DEADLINE`): a very slow phone
 * shows all at once a little later, not plain controls for a blink.
 */
import { getGlassEngine, setGlassUnseen } from "@/components/liquid-glass/engine";
import { glassLaneAble, glassOnScreen } from "@/components/liquid-glass/lane/lane";
import { DEADLINE_GRACE, WAIT, drawnLeft, waitLeft } from "@/theme/liquidEntry";

/** A glass that is drawn at rest: a host of the kit's glass. (A lens group's lens is drawn only while it moves.) */
const HOSTS = "[data-glass-host]:not([data-glass-lens-group])";

/** A glass host in view is still without its glass. */
function waiting() {
  for (const host of document.querySelectorAll<HTMLElement>(HOSTS)) {
    if (host.hasAttribute("data-glass-ready")) continue;
    const box = host.getBoundingClientRect();
    if (box.width <= 0 || box.height <= 0 || box.bottom <= 0 || box.right <= 0 || box.top >= innerHeight || box.left >= innerWidth) continue;
    if (host.checkVisibility?.({ visibilityProperty: true }) === false) continue;
    return true;
  }
  return false;
}

/** Some glass has drawn (the kit marks a host once its glass is on its canvas), or the worker that draws it has said it can: the glass can draw here. */
const drawn = () => document.querySelector("[data-glass-ready]") !== null || glassLaneAble();

/** The wait in course: ended by `done`. (`leaving`: let go of by who started it, and ended unless taken up again at once.) */
let wait: { shown: Promise<void>; done: () => void; leave: () => void; leaving: boolean } | null = null;

/** Done once the glass now coming to the page has drawn, or will not in time (at once when none is coming). */
export const glassShown = (): Promise<void> => wait?.shown ?? Promise.resolve();

/** Starts the drawing early (its engine, and the worker of its lane with the shaders), before any glass is on the page. */
export const warmGlass = () => void getGlassEngine();

/**
 * The glass has just come to the page (call it in the commit that brings it): the curtain comes down,
 * and `glassShown` is done, once every glass in view has drawn and is on the screen, or the
 * deadline has passed (`DEADLINE` in `theme/liquidEntry.ts`). Returns what ends the wait (the glass
 * is leaving). A wait ended and started again in one go is one wait (React's StrictMode sets every
 * effect up twice on the dev server: the curtain must not come down in between).
 */
export function showWhenReady(): () => void {
  if (wait?.leaving) {
    wait.leaving = false;
    return wait.leave;
  }
  wait?.done();
  let frame = 0;
  let timer = 0;
  let settling = false;
  let left = waitLeft();
  let since = 0;
  /** The deadline has passed with some glass drawn, and the wait goes on for the rest (`DRAWN_DEADLINE`). */
  let longer = false;
  /** The deadline has passed with no glass drawn yet, and the wait goes on a moment (`DEADLINE_GRACE`). */
  let graced = false;
  let resolve = () => {};
  const shown = new Promise<void>((done) => (resolve = done));
  const done = () => {
    if (wait !== mine) return;
    wait = null;
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    marks.disconnect();
    document.removeEventListener("visibilitychange", seen);
    document.documentElement.removeAttribute(WAIT);
    setGlassUnseen(false);
    resolve();
  };
  const leave = () => {
    mine.leaving = true;
    queueMicrotask(() => mine.leaving && done());
  };
  const mine = { shown, done, leave, leaving: false };
  wait = mine;
  // Until the page shows, no rim mirrors the CSS look of glass that has yet to draw.
  setGlassUnseen(true);
  // Asked when a glass is marked drawn (or loses the mark), not on every frame: the question reads
  // the page's layout. Once none is waiting, the lane is asked when what it has drawn is on the
  // screen (a worker's canvas gets there a frame or more after the page hears of the drawing), and
  // the page shows two frames after that (the browser tells the page of a canvas's first picture in
  // a task of its own, which the first frame can come ahead of), if no glass has come without its
  // own meanwhile.
  const look = () => {
    if (settling || wait !== mine || waiting()) return;
    settling = true;
    glassOnScreen(() => {
      if (wait !== mine) return;
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          settling = false;
          if (waiting()) return;
          done();
        });
      });
    });
  };
  const marks = new MutationObserver(look);
  marks.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["data-glass-ready"] });
  // The deadline has passed. Glass that has drawn nothing cannot draw, or is not there in time:
  // the page shows without it. Where some of it has drawn, the rest is on its way (a slow phone):
  // the page waits for it, and shows all at once, up to `DRAWN_DEADLINE`.
  // (A page that has heard nothing yet is given a moment more, once: a busy one may hear a little late.)
  const late = () => {
    if (longer) return done();
    if (!drawn()) {
      if (graced) return done();
      graced = true;
      left = DEADLINE_GRACE;
      since = performance.now();
      timer = window.setTimeout(late, left);
      return;
    }
    longer = true;
    left = drawnLeft();
    since = performance.now();
    timer = window.setTimeout(done, left);
  };
  // The deadline runs only while the page is in view: a page opened in a background tab draws no
  // frame, and would otherwise be found without its glass when it is first looked at.
  const seen = () => {
    clearTimeout(timer);
    if (document.hidden) {
      if (since) left = Math.max(0, left - (performance.now() - since));
      since = 0;
    } else {
      since = performance.now();
      timer = window.setTimeout(longer ? done : late, left);
    }
  };
  document.addEventListener("visibilitychange", seen);
  seen();
  // No glass to wait for: no WebGL2 here (the CSS look is the look), or none on the page.
  if (getGlassEngine() === null) done();
  else frame = requestAnimationFrame(look);
  return leave;
}

/**
 * One picture of the page for all the glass over it.
 *
 * Clear glass bends a picture of the page behind it. Left to itself, each glass takes its own: on
 * every frame it moves or grows (a press, a pull), at most 120 ms apart while it draws, and on every
 * frame the board changes (a drag), each a walk of the page and an upload to the GPU, glass by glass.
 * On a phone that is most of a frame. Here the page is pictured once for all the glass in a strip
 * (a band) around it, with room for a press and a pull, and painted again only when what lies there
 * changes: at once for the board (`repicture`), the window's size or a scroll; at most every 120 ms,
 * as the kit pictured the page, for anything else on the page outside the glass (an animation
 * elsewhere would otherwise cost a picture on every frame the glass draws). The glass reads the band
 * where its canvas lies on it (the kit's `refraction.picture`): it moves and swells over a still band
 * without a new picture or upload.
 *
 * The band is the page as each glass pictured it, at the same scale (the glass's own, at most 2 ×),
 * less the glass itself: every glass is left out, where each one used to leave out itself and the
 * glass it melts into. Glass that is near enough to show in another's picture melts into it.
 */
import { drawDom } from "@/components/liquid-glass/dom-snapshot";
import type { SharedPicture } from "@/components/liquid-glass/engine";
import { backdropChanged, forgetPicture, type PagePicture } from "@/components/liquid-glass/glass-layer";

/** Room around each glass's canvas in its band (CSS px): a press swells the canvas, a pull moves and stretches it. */
const ROOM = { x: 48, y: 24 };
/**
 * Bands end this far (CSS px) past the window's edges: nothing lies further out, and what the glass
 * reads past a band's edge is its edge, empty here, as an empty picture shows the page's own colour.
 */
const PAST_WINDOW = 8;
/** The most bands kept (desktop: the toolbar at the top, the zoom and edit bars at the bottom). */
const MOST = 4;
/**
 * A band where something moves by itself (an animation, a script's transform), or after something
 * else on the page has changed, is pictured again once this old (ms), as the kit pictures the page.
 */
const AGE = 120;

type Band = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  left: number;
  top: number;
  right: number;
  bottom: number;
  scale: number;
  version: number;
  /** Pictured again when next read: the board, the window or a scroll changed. */
  stale: boolean;
  /** Something else on the page changed since it was pictured: pictured again once AGE old. */
  touched: boolean;
  loose: boolean;
  at: number;
  used: number;
};

const bands: Band[] = [];
let uses = 0;

/** Glass and what asks to be left out of glass (`data-glass-skip`). */
const LEFT_OUT = "[data-glass-host],[data-glass-skip]";
const leftOut = (element: Element) => element.matches(LEFT_OUT);

function paint(band: Band) {
  const w = Math.max(1, Math.ceil((band.right - band.left) * band.scale));
  const h = Math.max(1, Math.ceil((band.bottom - band.top) * band.scale));
  if (band.canvas.width !== w || band.canvas.height !== h) {
    band.canvas.width = w;
    band.canvas.height = h;
  }
  const ctx = band.ctx;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(band.scale, 0, 0, band.scale, 0, 0);
  const region = { left: band.left, top: band.top, right: band.right, bottom: band.bottom };
  const found = { pinned: [] as Element[], touched: false, loose: false };
  drawDom(ctx, document.body, { origin: region, region, skip: leftOut, onStale: changed, found });
  band.loose = found.loose;
  band.stale = false;
  band.touched = false;
  band.at = performance.now();
  band.version++;
}

type Edges = { left: number; top: number; right: number; bottom: number };
/**
 * The window's size, kept from its last resize: read during a frame, after the glass has written to
 * the page, `innerWidth` makes the browser work out the page's styles again there and then.
 */
const windowSize = { width: 0, height: 0 };
function measureWindow() {
  windowSize.width = innerWidth;
  windowSize.height = innerHeight;
}
/** A box cut to the window, give or take PAST_WINDOW. */
const inWindow = (box: Edges): Edges => ({
  left: Math.max(box.left, -PAST_WINDOW),
  top: Math.max(box.top, -PAST_WINDOW),
  right: Math.min(box.right, windowSize.width + PAST_WINDOW),
  bottom: Math.min(box.bottom, windowSize.height + PAST_WINDOW),
});

/** The band that holds `box` (cut to the window), made (or grown) where none does. */
function bandFor(whole: Edges, scale: number): Band | null {
  const box = inWindow(whole);
  let band = bands.find((b) => b.scale === scale && b.left <= box.left && b.top <= box.top && b.right >= box.right && b.bottom >= box.bottom);
  if (band) return band;
  // A new band, with room, taking in any band it reaches (one picture for glass side by side).
  const want = inWindow({
    left: Math.floor(box.left - ROOM.x),
    top: Math.floor(box.top - ROOM.y),
    right: Math.ceil(box.right + ROOM.x),
    bottom: Math.ceil(box.bottom + ROOM.y),
  });
  for (const b of bands.filter((b) => b.left < want.right && b.right > want.left && b.top < want.bottom && b.bottom > want.top)) {
    want.left = Math.min(want.left, b.left);
    want.top = Math.min(want.top, b.top);
    want.right = Math.max(want.right, b.right);
    want.bottom = Math.max(want.bottom, b.bottom);
    bands.splice(bands.indexOf(b), 1);
    // (The first one's canvas is reused below, and the engine's texture for it too; the others' are let go of.)
    if (band) forgetPicture(b.canvas);
    else band = b;
  }
  if (!band && bands.length >= MOST) band = bands.splice(bands.indexOf(bands.reduce((a, b) => (a.used <= b.used ? a : b))), 1)[0];
  if (!band) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    band = { canvas, ctx, left: 0, top: 0, right: 0, bottom: 0, scale, version: 0, stale: true, touched: false, loose: false, at: 0, used: 0 };
  }
  Object.assign(band, want, { scale, stale: true });
  bands.push(band);
  return band;
}

/** The kit's `PagePicture`: the band that holds a glass's canvas, painted again first if what lies there has changed. */
export const pagePicture: PagePicture = (box, dpr) => {
  const band = bandFor({ left: box.left, top: box.top, right: box.left + box.width, bottom: box.top + box.height }, dpr);
  if (!band) return null;
  band.used = ++uses;
  if (band.stale || ((band.loose || band.touched) && performance.now() - band.at > AGE)) paint(band);
  const picture: SharedPicture = { canvas: band.canvas, version: band.version, scale: band.scale, x: box.left - band.left, y: box.top - band.top };
  return picture;
};

/** Every band is pictured again when next read (the board has changed). */
export function repicture() {
  stale();
}

function touched() {
  for (const band of bands) band.touched = true;
}

function stale() {
  for (const band of bands) band.stale = true;
}

/** Something the bands hold has changed by itself (an image has loaded): pictured again, and the glass told. */
function changed() {
  stale();
  backdropChanged();
}

/**
 * Keeps the bands current: anything on the page that changes outside the glass (its own writes to
 * itself are left out; see AGE), a theme, the window's size and any scroll. The glass is not woken
 * for it: the board wakes it (`watchBoard`), and other glass reads the new picture whenever it next draws.
 */
export function watchPage(): () => void {
  const observer = new MutationObserver((records) => {
    if (bands.every((band) => band.stale)) return;
    // A node put on the page and taken off again before it was ever drawn (the glass measures a
    // colour on a span it adds to the body) changes nothing.
    const passing = new Set<Node>();
    for (const record of records) for (const node of record.addedNodes) if (!node.isConnected) passing.add(node);
    for (const record of records) {
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target?.closest(LEFT_OUT)) continue;
      if (record.type === "childList" && [...record.addedNodes, ...record.removedNodes].every((node) => passing.has(node))) continue;
      // An attribute of the page's own element or its body (a theme): everything may look different.
      if (record.type === "attributes" && (record.target === document.documentElement || record.target === document.body)) {
        stale();
        return;
      }
      touched();
    }
  });
  observer.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  measureWindow();
  const resized = () => {
    measureWindow();
    stale();
  };
  addEventListener("resize", resized, { passive: true });
  addEventListener("scroll", stale, { passive: true, capture: true });
  return () => {
    observer.disconnect();
    removeEventListener("resize", resized);
    removeEventListener("scroll", stale, { capture: true });
    for (const band of bands) forgetPicture(band.canvas);
    bands.length = 0;
  };
}

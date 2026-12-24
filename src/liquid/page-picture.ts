/**
 * One picture of the page for all the glass over it.
 *
 * Clear glass bends a picture of the page behind it. Left to itself, each glass takes its own: on
 * every frame it moves or grows (a press, a pull), at most 120 ms apart while it draws, and on every
 * frame the board changes (a drag), each a walk of the page and an upload to the GPU, glass by glass.
 * On a phone that is most of a frame. Here the page is pictured once for all the glass in a strip
 * (a band) around it, with room for a press and a pull, and painted again only when what lies there
 * changes: at once for the board (`repicture`), the window's size or a scroll; at most every 120 ms,
 * as the kit pictured the page, for anything else on the page outside the glass that changes where
 * the band lies (an animation elsewhere would otherwise cost a picture on every frame the glass
 * draws). The glass reads the band where its canvas lies on it (the kit's `refraction.picture`): it
 * moves and swells over a still band without a new picture or upload, and a control switched back
 * and forth over a page that has not changed there reads the picture it has.
 *
 * Which changes are a band's: one to an element painted in it (the walk of the page says which,
 * `seen`), or to one that lies in it now (measured when the band is next read, not when the page
 * changes: nothing is laid out for it then); and anything outside the glass that an animation or
 * a transition is moving through it. A change elsewhere on the page (a panel's tabs) leaves the
 * band as it is.
 *
 * A popup's surface reads a band of its own group (`popup`): a large part of the page, which is
 * kept apart from the bars' (theirs is painted again on every frame a node is dragged), a few at
 * a time, the one read longest ago let go of first.
 *
 * The band is the page as each glass pictured it, at the same scale (the glass's own, at most 2 ×),
 * less the glass itself: every glass is left out, where each one used to leave out itself and the
 * glass it melts into. Glass that is near enough to show in another's picture melts into it.
 */
import { drawDom } from "@/components/liquid-glass/dom-snapshot";
import { beginBand, endBand, graphElement, holeMode } from "./board-data";
import { watchAround } from "./observe-around";
import type { SharedPicture } from "@/components/liquid-glass/engine";
import { backdropChanged, forgetPicture, type PagePicture } from "@/components/liquid-glass/glass-layer";
import { tallyUp } from "@/components/liquid-glass/lane/tally";

/** Room around each glass's canvas in its band (CSS px): a press swells the canvas, a pull moves and stretches it. */
const ROOM = { x: 48, y: 24 };
/** Two bands that reach each other become one only if the box around both is at most this many times their two areas together (see `bandFor`). */
const JOINED_MOST = 1.25;
const area = (e: Edges) => Math.max(0, e.right - e.left) * Math.max(0, e.bottom - e.top);
/**
 * Bands end this far (CSS px) past the window's edges: nothing lies further out, and what the glass
 * reads past a band's edge is its edge, empty here, as an empty picture shows the page's own colour.
 */
const PAST_WINDOW = 8;
/** The most bands kept (desktop: the toolbar at the top, the zoom and edit bars at the bottom); and of a popup's surface's. */
const MOST = 4;
const MOST_POPUPS = 4;
/** The most changed elements kept to measure when a band is next read; past it, every band counts as changed. */
const MOST_PENDING = 32;
/** How far past a glass's canvas (CSS px) a change still counts as one in what the glass reads. */
const READ_ROOM = 2;
/**
 * A band in which something has changed, or moves by itself (an animation, a transition; a
 * script's transform is a change on every frame), is pictured again once this old (ms), as the
 * kit pictures the page.
 */
const AGE = 120;
/** A band pictured for the board this long ago (ms) or less is one of a board that moves (`SharedPicture.live`). */
const LIVE = 250;

type Band = {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  left: number;
  top: number;
  right: number;
  bottom: number;
  scale: number;
  /** Whose it is: the bars' (''), or a popup's surface's. */
  group: string;
  /** The elements painted in it when it was last pictured. */
  seen: WeakSet<Element>;
  version: number;
  /** Pictured again when next read: the board, the window or a scroll changed. */
  stale: boolean;
  /** It was last pictured for that (`stale`): glass with other glass in its picture copies it on the same frame (`SharedPicture.live`). */
  live: boolean;
  /** (WebGPU lane) The graph was left out of it: the lane draws the board from data under it. */
  hole: boolean;
  /** Something that lies in it changed since it was pictured, or moves by itself: pictured again once AGE old. */
  touched: boolean;
  /** The part of it the glass has read since it was pictured; `far`: something changed in the rest of it (pictured again once the glass reads past `read`). */
  read: Edges | null;
  far: boolean;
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
  const seen = (band.seen = new WeakSet<Element>());
  const skip = (element: Element) => {
    if (leftOut(element)) return true;
    seen.add(element);
    return false;
  };
  beginBand();
  drawDom(ctx, document.body, { origin: region, region, skip, onStale: changed });
  band.hole = endBand();
  band.stale = false;
  band.touched = false;
  band.far = false;
  band.read = null;
  band.at = performance.now();
  band.version++;
  tallyUp("band");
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
function bandFor(whole: Edges, scale: number, group: string): Band | null {
  const box = inWindow(whole);
  let band = bands.find((b) => b.group === group && b.scale === scale && b.left <= box.left && b.top <= box.top && b.right >= box.right && b.bottom >= box.bottom);
  if (band) return band;
  // A new band, with room, taking in any band it reaches (one picture for glass side by side).
  const want = inWindow({
    left: Math.floor(box.left - ROOM.x),
    top: Math.floor(box.top - ROOM.y),
    right: Math.ceil(box.right + ROOM.x),
    bottom: Math.ceil(box.bottom + ROOM.y),
  });
  // (A popup's surface's is not joined to another: each is one surface's part of the page.)
  for (const b of group ? [] : bands.filter((b) => !b.group && b.left < want.right && b.right > want.left && b.top < want.bottom && b.bottom > want.top)) {
    // Not one whose joining would picture far more of the page than the two do apart (a bar across
    // the top and a panel down the side: the box around both is most of the window, and was
    // pictured again whenever anything on the board changed). Each then keeps its own band.
    const around = (Math.max(want.right, b.right) - Math.min(want.left, b.left)) * (Math.max(want.bottom, b.bottom) - Math.min(want.top, b.top));
    if (around > JOINED_MOST * (area(want) + area(b))) continue;
    want.left = Math.min(want.left, b.left);
    want.top = Math.min(want.top, b.top);
    want.right = Math.max(want.right, b.right);
    want.bottom = Math.max(want.bottom, b.bottom);
    bands.splice(bands.indexOf(b), 1);
    // (The first one's canvas is reused below, and the engine's texture for it too; the others' are let go of.)
    if (band) forgetPicture(b.canvas);
    else band = b;
  }
  const mine = bands.filter((b) => b.group === group);
  if (!band && mine.length >= (group ? MOST_POPUPS : MOST)) band = bands.splice(bands.indexOf(mine.reduce((a, b) => (a.used <= b.used ? a : b))), 1)[0];
  if (!band) {
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    band = { canvas, ctx, left: 0, top: 0, right: 0, bottom: 0, scale, group, seen: new WeakSet(), version: 0, stale: true, live: false, hole: false, touched: false, read: null, far: false, at: 0, used: 0 };
  }
  Object.assign(band, want, { scale, group, stale: true });
  bands.push(band);
  return band;
}

/** The kit's `PagePicture`: the band that holds a glass's canvas, painted again first if what lies there has changed. */
export const pagePicture: PagePicture = (box, dpr, group = "") => {
  const band = bandFor({ left: box.left, top: box.top, right: box.left + box.width, bottom: box.top + box.height }, dpr, group);
  if (!band) return null;
  band.used = ++uses;
  if (!band.stale) settle();
  // What the glass reads of it. A change in the rest of the band counts once the glass reads past what it has read.
  const reads = { left: box.left - READ_ROOM, top: box.top - READ_ROOM, right: box.left + box.width + READ_ROOM, bottom: box.top + box.height + READ_ROOM };
  const read = band.read;
  if (band.far && read && (reads.left < read.left || reads.top < read.top || reads.right > read.right || reads.bottom > read.bottom)) band.touched = true;
  if (band.stale || (band.touched && performance.now() - band.at > AGE)) {
    tallyUp(band.stale ? (band.version ? "band:stale" : "band:new") : "band:touched");
    band.live = band.stale && band.version > 0;
    paint(band);
  }
  const now = band.read;
  if (!now) band.read = reads;
  else if (!band.far) {
    now.left = Math.min(now.left, reads.left);
    now.top = Math.min(now.top, reads.top);
    now.right = Math.max(now.right, reads.right);
    now.bottom = Math.max(now.bottom, reads.bottom);
  }
  const picture: SharedPicture = { canvas: band.canvas, version: band.version, scale: band.scale, x: box.left - band.left, y: box.top - band.top, live: band.live && performance.now() - band.at < LIVE, left: band.left, top: band.top, hole: band.hole };
  return picture;
};

/**
 * The board has changed: every band it changed in is pictured again when next read. `where`: the
 * elements of the board that changed. A band is left as it is when all of them lay clear of it
 * before the change and lie clear of it now (a node dragged under one bar changes nothing under a
 * bar across the screen, and that bar's glass has nothing to draw). Where an element lay is known
 * from its last change; an element first heard of or one that is gone makes every band stale, as
 * no `where` does.
 */
export function repicture(where?: Iterable<Element>) {
  if (!where) {
    lay.clear();
    stale();
    return;
  }
  let whole = false;
  const areas: Edges[] = [];
  const changed = new Set(where);
  const heard = new Set(where);
  // An element around or inside one that changed, and not itself heard of now, may lie elsewhere:
  // it is measured again with the others (a node's group and its circles change in turns).
  let more = 0;
  for (const known of [...lay.keys()]) {
    if (changed.has(known)) continue;
    for (const element of where) {
      if (!known.contains(element) && !element.contains(known)) continue;
      if (++more > MOST_MORE) lay.delete(known);
      else changed.add(known);
      break;
    }
  }
  if (more > MOST_MORE) whole = true;
  for (const element of changed) {
    const was = lay.get(element);
    if (!element.isConnected) {
      lay.delete(element);
      whole = true;
      continue;
    }
    const rect = element.getBoundingClientRect();
    // No box, yet it may show: a gradient, a marker or a filter that shapes use, or a box left to its children.
    if (!rect.width && !rect.height && (element.closest(USED_ELSEWHERE) || (!(element instanceof SVGElement) && element.firstElementChild))) {
      lay.delete(element);
      whole = true;
      continue;
    }
    // (Any other element with no box shows nothing: it lies nowhere.)
    const now = rect.width || rect.height ? { left: rect.left - BOARD_ROOM, top: rect.top - BOARD_ROOM, right: rect.right + BOARD_ROOM, bottom: rect.bottom + BOARD_ROOM } : NOWHERE;
    if (lay.size >= MOST_LAY && !was) lay.clear();
    lay.set(element, now);
    if (!was) whole = true;
    // (One only measured again counts where its box is no longer the same.)
    else if (heard.has(element) || was.left !== now.left || was.top !== now.top || was.right !== now.right || was.bottom !== now.bottom) areas.push(was, now);
  }
  tallyUp(whole ? "board:whole" : "board:part");
  if (whole) return stale();
  for (const band of bands) if (areas.some((a) => a.left < band.right && a.right > band.left && a.top < band.bottom && a.bottom > band.top)) band.stale = true;
}
/** Where each element of the board that has changed lay after its last change (the viewport's px, BOARD_ROOM wider each side: a stroke, a ring, a badge beside it). */
const lay = new Map<Element, Edges>();
const BOARD_ROOM = 24;
const MOST_LAY = 256;
const MOST_MORE = 24;
const USED_ELSEWHERE = "defs,marker,linearGradient,radialGradient,pattern,clipPath,mask,filter,symbol,style";
const NOWHERE: Edges = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };

function touched() {
  for (const band of bands) band.touched = true;
}

/**
 * The page's own element and its body as they show (their colours, fonts and boxes), in words:
 * after a change of their `style`, the bands are pictured again only if this has changed.
 */
function rootLook() {
  let look = "";
  for (const element of [document.documentElement, document.body]) {
    const style = getComputedStyle(element);
    const box = element.getBoundingClientRect();
    look += `${style.backgroundColor}|${style.backgroundImage}|${style.color}|${style.font}|${style.filter}|${style.opacity}|${style.transform}|${style.zoom}|${style.padding}|${style.margin}|${box.left},${box.top},${box.width},${box.height}|${element.clientWidth};`;
  }
  return look;
}
let rootStyled = false;
let rootLooked = "";

/** Elements outside the glass that have changed since the bands were last read: where each lies is measured then (`settle`). */
const pending = new Set<Element>();
/** When what moves by itself on the page was last looked for. */
let movingAt = 0;
const reaches = (rect: DOMRect, area: Edges) => rect.width > 0 && rect.height > 0 && rect.right > area.left && rect.left < area.right && rect.bottom > area.top && rect.top < area.bottom;
/** A change at `rect` (null: somewhere in the band, where is not known): in what the glass has read of the band, or in the rest of it. */
function changedAt(band: Band, rect: DOMRect | null) {
  if (band.touched) return;
  if (!rect || !band.read || reaches(rect, band.read)) band.touched = true;
  else band.far = true;
}
/**
 * Before a band is read: a band that a changed element lies in now has changed, and so has one
 * that an animation or a transition outside the glass is moving something through (looked for at
 * most every AGE: a band is not painted sooner for it).
 */
function settle() {
  if (rootStyled) {
    rootStyled = false;
    const look = rootLook();
    if (look !== rootLooked) {
      rootLooked = look;
      stale();
      pending.clear();
      return;
    }
  }
  if (pending.size) {
    for (const element of pending) {
      const rect = element.isConnected ? element.getBoundingClientRect() : null;
      for (const band of bands) {
        if (rect && reaches(rect, band)) changedAt(band, rect);
        // Painted in it, and no longer there (hidden, moved away, taken off the page).
        else if (band.seen.has(element)) changedAt(band, null);
      }
    }
    pending.clear();
  }
  const now = performance.now();
  if (now - movingAt < AGE || bands.every((band) => band.touched || band.stale)) return;
  movingAt = now;
  for (const animation of document.getAnimations()) {
    if (animation.playState !== "running") continue;
    const target = (animation.effect as KeyframeEffect | null)?.target;
    // (Not the glass's own, nor what our own renderer paints: the board says when it changes.)
    if (!target || target.closest(LEFT_OUT) || (target as Element & { ownerSVGElement?: unknown }).ownerSVGElement) continue;
    let rect: DOMRect | null = null;
    for (const band of bands) {
      if (band.touched) continue;
      if (reaches((rect ??= target.getBoundingClientRect()), band)) changedAt(band, rect);
      else if (band.seen.has(target)) changedAt(band, null);
    }
  }
}

function stale() {
  for (const band of bands) band.stale = true;
}
/** (The window's size or a scroll: where the board's elements lay is no longer known.) */
function moved() {
  lay.clear();
  stale();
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
 *
 * (WebGPU lane) The graph is in no band while the lane draws it from data: its insides are not
 * watched then (`watchAround`), and `rewirePage` follows when that starts or stops.
 */
let wired: { rewire: () => void } | null = null;
export const rewirePage = () => wired?.rewire();
export function watchPage(): () => void {
  const watch = watchAround(document.documentElement, () => (holeMode() ? graphElement() : null), (records) => {
    if (bands.every((band) => band.stale)) return;
    // A node put on the page and taken off again before it was ever drawn (the glass measures a
    // colour on a span it adds to the body) changes nothing.
    const passing = new Set<Node>();
    for (const record of records) for (const node of record.addedNodes) if (!node.isConnected) passing.add(node);
    // (The graph's own changes, until the watch leaves its insides out.)
    const graph = holeMode() ? graphElement() : null;
    for (const record of records) {
      if (graph && graph.contains(record.target)) continue;
      const target = record.target instanceof Element ? record.target : record.target.parentElement;
      if (target?.closest(LEFT_OUT)) continue;
      if (record.type === "childList" && [...record.addedNodes, ...record.removedNodes].every((node) => passing.has(node))) continue;
      // (`inert` shows nothing: a popup that opens makes the rest of the page inert, and lets it go as it closes.)
      if (record.type === "attributes" && record.attributeName === "inert") continue;
      // An attribute of the page's own element or its body (a theme): everything may look different.
      // Its `style` is looked at when a band is next read (`settle`): a popup that opens locks
      // the page's scroll there, which shows nothing.
      if (record.type === "attributes" && (record.target === document.documentElement || record.target === document.body)) {
        if (record.attributeName === "style") rootStyled = true;
        else {
          stale();
          pending.clear();
          return;
        }
        continue;
      }
      if (!target) continue;
      // Where it lies now is measured when a band is next read (`settle`).
      if (pending.size < MOST_PENDING) pending.add(target);
      else {
        touched();
        pending.clear();
      }
    }
  });
  wired = watch;
  rootLooked = rootLook();
  measureWindow();
  const resized = () => {
    measureWindow();
    moved();
  };
  // (A box that scrolls inside glass shows in no band: all glass is left out of them. The glass
  // that has it in its own copy hears of the scroll itself, `pageReader`'s `scrolled`.)
  const scrolled = (event: Event) => {
    if (event.target instanceof Element && event.target.closest(LEFT_OUT)) return;
    moved();
  };
  addEventListener("resize", resized, { passive: true });
  addEventListener("scroll", scrolled, { passive: true, capture: true });
  return () => {
    watch.stop();
    if (wired === watch) wired = null;
    removeEventListener("resize", resized);
    removeEventListener("scroll", scrolled, { capture: true });
    for (const band of bands) {
      forgetPicture(band.canvas);
      band.canvas.width = band.canvas.height = 0;
    }
    bands.length = 0;
    pending.clear();
    lay.clear();
  };
}

/**
 * Touch targets of at least 44 × 44 px on glass, as iOS has them (the owner's decision, 2026-12-18),
 * with nothing added to the page: a tap by a finger that lands on glass beside a control, not on
 * any control, goes to the nearest control whose 44 px area holds it.
 *
 * No element or pseudo-element widens a control (each one more for the browser to restyle on every
 * frame the bars or menus move: measured as several per cent more work in a drag and a menu's
 * opening). Instead, one listener reads the tap once it is done (a press and release in place):
 *
 * - only a finger or a pen (a mouse never gets it, even on a touch screen);
 * - only where the tap landed on nothing that takes a tap itself;
 * - only towards a control, enabled and shown, on the glass the tap landed on (or, off any glass,
 *   on any bar or button beside it, so a bar's end key reaches past its glass's edge), whose 44 px
 *   area holds the point. That area stands about the control's centre, but leans away from a
 *   neighbour closer than its half: a key with a neighbour close on one side still gets its 44 px
 *   from the other. Between two controls the nearer wins, so a gap is shared down its middle; a
 *   tap on a control's own body is never moved.
 *
 * The control is then clicked, as a tap on it would, and the tap's own click, on what lay under the
 * finger, is dropped. (What a press shows on glass, its swell, is not played for a tap beside it.)
 */

import { voiceTap } from "./sounds";

/** The side, in CSS px, a control's touch area has at least. */
const AREA = 44;
/** How far a finger may move, CSS px, and for how long it may stay down, ms, and still tap. */
const TAP = { travel: 10, ms: 700 };

/** The controls on glass that take a tap beside them (the algorithm cards' info key keeps its own size). */
const CONTROL = [
  "[data-glass-body] .gs-button:not(.gs-card-button ~ .gs-button)",
  "[data-glass-button]",
  "[data-glass-option]",
  '[data-glass-control] button[role="switch"]',
  "[data-glass-popup] .gs-menu-item",
  "[data-glass-toast-close]",
  "[data-glass-frost] .gs-stepper-button",
].join(",");
/** Glass a tap may land on beside a control: the controls looked for lie on the same glass. */
const GLASS = "[data-glass-popup],[data-glass-body],[data-glass-host],[data-glass-frost],[data-glass-kit] li";
/** What takes a tap itself: a tap on it is its own. */
const OWN =
  'button,a[href],input,select,textarea,label,summary,[contenteditable],[role="button"],[role="tab"],[role="switch"],[role="checkbox"],[role="radio"],[role="slider"],[role="option"],[role^="menuitem"],[tabindex]:not([tabindex="-1"])';
const OFF = ':disabled,[aria-disabled="true"],[data-disabled]';
/**
 * A slider (its bar, knob or touch strip). A tap it took is its own: nothing is clicked for it, and
 * the click the browser sends after it, which its tap correction may have moved onto a key or
 * switch nearby, is dropped, so one tap never does two things.
 */
const SLIDER = "div[data-glass-control]";

/** An open menu: off its glass, a tap closes it, so its rows are not looked for there. */
const MENU = "[data-glass-popup]";
/**
 * A menu that is open (not on its way out). A tap off its glass only closes it, as in every other
 * theme: no control beside the tap is clicked for it. (A menu out of a bar keeps the bar's keys from
 * the finger while it is open, so a tap on another key lands on the bar beside it; clicked for it,
 * that key opened its own menu over this one, which stayed open without its glass.)
 */
const OPEN_MENU = "[data-glass-popup][data-open]:not([data-ending-style])";

/**
 * How far past one side (`lo`/`hi`, along one axis) a control's area reaches: its shortfall from
 * 44 px, less what its other side keeps (half the shortfall, or half the gap to the nearest
 * neighbour on that side when nearer).
 */
function reach(size: number, roomLo: number, roomHi: number): { lo: number; hi: number } {
  const short = Math.max(0, AREA - size);
  return { lo: short - Math.min(short / 2, roomHi), hi: short - Math.min(short / 2, roomLo) };
}

/** The control a tap at (x, y) beside it is for, among `controls`, or null. */
function controlBeside(controls: Iterable<HTMLElement>, x: number, y: number): HTMLElement | null {
  const boxes: { el: HTMLElement; r: DOMRect }[] = [];
  for (const el of controls) {
    if (el.matches(OFF)) continue;
    const r = el.getBoundingClientRect();
    if (r.width > 0 && r.height > 0) boxes.push({ el, r });
  }
  /** Half the gap from `r` to its nearest neighbour on each side (beside it on the other axis). */
  const room = (r: DOMRect) => {
    const out = { left: Infinity, right: Infinity, up: Infinity, down: Infinity };
    for (const { r: o } of boxes) {
      if (o === r) continue;
      const besideX = o.top < r.bottom && o.bottom > r.top;
      const besideY = o.left < r.right && o.right > r.left;
      if (besideX && o.left >= r.right) out.right = Math.min(out.right, (o.left - r.right) / 2);
      if (besideX && o.right <= r.left) out.left = Math.min(out.left, (r.left - o.right) / 2);
      if (besideY && o.top >= r.bottom) out.down = Math.min(out.down, (o.top - r.bottom) / 2);
      if (besideY && o.bottom <= r.top) out.up = Math.min(out.up, (r.top - o.bottom) / 2);
    }
    return out;
  };
  let best: HTMLElement | null = null;
  let bestD = Infinity;
  for (const { el, r } of boxes) {
    const dx = Math.max(r.left - x, 0, x - r.right);
    const dy = Math.max(r.top - y, 0, y - r.bottom);
    if (dx >= AREA || dy >= AREA) continue;
    const near = room(r);
    const across = reach(r.width, near.left, near.right);
    const down = reach(r.height, near.up, near.down);
    if (dx > (x < r.left ? across.lo : across.hi) || dy > (y < r.top ? down.lo : down.hi)) continue;
    const d = dx * dx + dy * dy;
    if (d < bestD) {
      bestD = d;
      best = el;
    }
  }
  return best;
}

/** Listens for taps beside controls on glass while the theme is on; returns the undo. */
export function watchTapSlop(): () => void {
  let down: { id: number; x: number; y: number; at: number; glass: Element | null; slider?: boolean } | null = null;
  /** Until when the tap's own click is dropped, once its control has been clicked. */
  let dropUntil = 0;
  const onDown = (e: PointerEvent) => {
    down = null;
    dropUntil = 0;
    if (e.pointerType !== "touch" && e.pointerType !== "pen") return;
    if (!e.isPrimary || !(e.target instanceof Element)) return;
    if (e.target.closest(SLIDER)) {
      down = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, glass: null, slider: true };
      return;
    }
    // (A notification is focusable as a whole: glass that takes focus is still glass beside its keys.)
    const own = e.target.closest(OWN);
    if (own && !own.matches(GLASS)) return;
    down = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, glass: e.target.closest(GLASS) };
  };
  const onUp = (e: PointerEvent) => {
    const tap = down;
    down = null;
    if (!tap || e.pointerId !== tap.id) return;
    if (tap.slider) {
      dropUntil = e.timeStamp + TAP.ms;
      return;
    }
    if (e.timeStamp - tap.at > TAP.ms) return;
    if (Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > TAP.travel || (tap.glass && !tap.glass.isConnected)) return;
    const menu = document.querySelector(OPEN_MENU);
    if (menu && !(tap.glass && menu.contains(tap.glass))) return;
    const controls = tap.glass
      ? tap.glass.querySelectorAll<HTMLElement>(CONTROL)
      : [...document.querySelectorAll<HTMLElement>(CONTROL)].filter((el) => !el.closest(MENU));
    const control = controlBeside(controls, tap.x, tap.y);
    if (!control) return;
    voiceTap(control, e.timeStamp - tap.at);
    control.click();
    dropUntil = e.timeStamp + TAP.ms;
  };
  const onClick = (e: MouseEvent) => {
    if (!e.isTrusted || e.timeStamp > dropUntil) return;
    dropUntil = 0;
    e.preventDefault();
    e.stopPropagation();
  };
  const onCancel = () => (down = null);
  const passive = { capture: true, passive: true };
  const active = { capture: true };
  window.addEventListener("pointerdown", onDown, passive);
  window.addEventListener("pointerup", onUp, passive);
  window.addEventListener("pointercancel", onCancel, passive);
  window.addEventListener("click", onClick, active);
  return () => {
    window.removeEventListener("pointerdown", onDown, passive);
    window.removeEventListener("pointerup", onUp, passive);
    window.removeEventListener("pointercancel", onCancel, passive);
    window.removeEventListener("click", onClick, active);
  };
}

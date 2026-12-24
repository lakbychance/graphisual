// (Graphisual fork) A glass surface stands on the pixels the browser's own anchoring would have put
// it on.
//
// UI SDK places a glass surface by script (`[data-glass-popup]` in liquid.css: anchored, the browser
// places it again on every read of the page), rounded to whole device pixels from its top-left
// corner. Where the browser anchors it instead, the edge facing its control stands on a whole CSS
// pixel (`round(anchor(side), 1px)` in UI SDK's anchoring), and so does its side along the control.
// A surface of a fractional height then stood a fraction of a pixel higher or lower than it does
// anchored, and a centred one could stand a pixel to one side. This moves it back each time UI SDK
// places it, or its size changes, before anything is painted.
//
// Where it should stand is worked out from the control's box as UI SDK read it to place the
// surface (`seen`): the browser hands it over (the control's own `getBoundingClientRect` notes
// what it returns while the surface is open), so nothing is measured again. Where the place UI SDK
// chose can't be told apart from a place worked out from that box (a point the surface opens out
// of, a submenu beside its row), the surface is left where UI SDK put it.

type Box = { x: number; y: number; width: number; height: number }

/** The box of a surface's control, as last read for it by UI SDK. */
const seen = new WeakMap<HTMLElement, Box>()

/** The button a menu, select or popover's surface opened from (UI SDK points it at the surface, or names it after it). */
function triggerOf(surface: HTMLElement) {
  const { id, ownerDocument: doc } = surface
  if (!id) return null
  return doc.querySelector<HTMLElement>(`[aria-controls="${CSS.escape(id)}"]`) ?? (id.endsWith('-content') ? doc.getElementById(`${id.slice(0, -8)}-trigger`) : null)
}

// Where UI SDK would anchor a surface (its `supportsAnchoring`): elsewhere it places it by script anyway.
const ANCHORING = typeof window !== 'undefined' && ['position-anchor: --a', 'position-try-fallbacks: flip-y', 'position-visibility: always'].every((rule) => !!window.CSS?.supports?.(rule))

/** Keeps `el` (a glass surface) on the browser's anchored pixels while it is on the page. Returns the undo. */
export function onAnchoredPixels(el: HTMLElement) {
  if (!ANCHORING) return () => {}
  let width = 0
  let height = 0
  let trigger: HTMLElement | null = null
  const unwatch = () => {
    if (trigger && Object.hasOwn(trigger, 'getBoundingClientRect')) delete (trigger as Partial<HTMLElement>).getBoundingClientRect
    trigger = null
    seen.delete(el)
  }
  // The control's box, each time it is read while the surface is open: UI SDK reads it on every
  // check. Only while it is open: a surface kept on the page hidden (the View menu's) leaves its
  // control as it is until it opens, and as it was once it is hidden again.
  const watch = () => {
    const next = el.isConnected && !el.hidden ? triggerOf(el) : null
    if (next === trigger) return
    unwatch()
    if (!next) return
    trigger = next
    next.getBoundingClientRect = function (this: HTMLElement) {
      const box = HTMLElement.prototype.getBoundingClientRect.call(this)
      seen.set(el, box)
      return box
    }
  }
  // It settles after one write: it always works from the place UI SDK wrote (`given`), never from
  // its own correction (`wrote`), and writes at most once for each place, size and control box it
  // is given while its correction stands (`done`). Its own write is not taken for a new placement (`placed`).
  let given = { top: NaN, left: NaN }
  let wrote = ''
  let done = ''
  const fix = () => {
    const side = el.dataset.side
    const now = `${el.style.top} ${el.style.left}`
    if (now !== wrote) given = { top: parseFloat(el.style.top), left: parseFloat(el.style.left) }
    const { top, left } = given
    if (!trigger || !height || !Number.isFinite(top) || !Number.isFinite(left)) return
    // (Placed as it opened, before its control was watched: the control's box is taken once, as UI SDK took it.)
    const a = seen.get(el) ?? trigger.getBoundingClientRect()
    const once = `${top} ${left} ${width} ${height} ${side} ${el.dataset.align} ${a.x} ${a.y} ${a.width} ${a.height}`
    if (once === done && now === wrote) return
    done = once
    // UI SDK rounds the exact place to device pixels: the exact place is at most half a device pixel
    // either side of where it put it (a tie is taken from below first: it rounds halves upward).
    const half = 0.5 / (el.ownerDocument.defaultView?.devicePixelRatio || 1)
    // The exact place it worked out: one of these, a whole number of pixels away (its offsets).
    const exact = (at: number, ...from: number[]) => {
      for (const b of from) {
        for (const v of [b + Math.floor(at - b), b + Math.ceil(at - b)]) if (Math.abs(v - at) <= half + 1e-9) return v
      }
      return NaN
    }
    const vertical = side === 'top' || side === 'bottom'
    const view = el.ownerDocument.documentElement
    // Along the control: lined up with its start, end or centre (the one it was asked for first), or
    // else held off the window's edge (only then is the window measured).
    const align = el.dataset.align
    const along = (at: number, start: number, length: number, size: number, room: () => number) => {
      const lined = { start, end: start + length - size, center: start + length / 2 - size / 2 }
      const first = align === 'end' || align === 'center' ? align : 'start'
      const v = exact(at, lined[first], lined.start, lined.end, lined.center)
      return Math.round(Number.isNaN(v) ? exact(at, room() - size, 0) : v)
    }
    let t = top
    let l = left
    // The facing edge on a whole pixel (the control's edge, a whole offset away, rounded).
    if (vertical) {
      t = side === 'bottom' ? Math.round(exact(top, a.y + a.height)) : Math.round(exact(top + height, a.y)) - height
      l = along(left, a.x, a.width, width, () => view.clientWidth)
    } else if (side === 'left' || side === 'right') {
      l = side === 'right' ? Math.round(exact(left, a.x + a.width)) : Math.round(exact(left + width, a.x)) - width
      t = along(top, a.y, a.height, height, () => view.clientHeight)
    }
    // Off by more than a pixel: not a place worked out from that box; it is left where UI SDK put it.
    if (!Number.isFinite(t) || !Number.isFinite(l) || Math.abs(t - top) > 1 || Math.abs(l - left) > 1) return
    // Not rounded: a height is in the browser's own fractions of a pixel, and so is the top beside it.
    if (Math.abs(t - top) > 1e-4) el.style.top = `${t}px`
    if (Math.abs(l - left) > 1e-4) el.style.left = `${l}px`
    wrote = `${el.style.top} ${el.style.left}`
    placed = key()
  }
  const ro = new ResizeObserver(([entry]) => {
    const box = entry?.borderBoxSize?.[0]
    if (!box) return
    width = box.inlineSize
    height = box.blockSize
    fix()
  })
  // Only when it was placed again, shown or hidden: its style is written on every frame for other
  // reasons (its glass).
  let placed = ''
  const key = () => `${el.style.top} ${el.style.left} ${el.dataset.side} ${el.id} ${el.hidden}`
  const mo = new MutationObserver(() => {
    const now = key()
    if (now === placed) return
    placed = now
    watch()
    fix()
  })
  watch()
  ro.observe(el)
  mo.observe(el, { attributeFilter: ['style', 'data-side', 'id', 'hidden'] })
  return () => {
    ro.disconnect()
    mo.disconnect()
    unwatch()
  }
}

'use client'

// GlassLens — the sliding glass lens of a segmented control / tab bar. Bring your own
// options (Radix Tabs, a radiogroup, anything) and put the lens first in the container:
//
//   <div role="radiogroup" data-glass-host className="relative isolate …">
//     <GlassLens value={value} />
//     {options.map(o => (
//       <button role="radio" aria-checked={o === value} …>
//         {o === value && <span data-glass-highlight className="absolute inset-0 rounded-full bg-white" />}
//         <span className="relative z-20">{o}</span>
//       </button>
//     ))}
//   </div>
//
// Contract: options carry role="radio" or role="tab"; the selected option contains the
// flat highlight element marked `data-glass-highlight`. Its background colour is the
// lens colour and its corners are the lens's corners: `rounded-full` travels as a pill,
// `rounded-lg` as a rounded rectangle, and the corners grow with the lens as it swells.
// When the selection changes the lens leaves the old highlight, swells into clear glass
// that bends and magnifies the options it passes, then settles into the flat highlight
// again. A label reads in the selected colour wherever the lens covers it and in its own
// colour everywhere else: the colour is cut to the lens's shape, it does not fade. (Under
// clear glass that holds only where the selected colour reads on the track at least as well
// as the label's own; a dark label on a white pill over a dark track keeps its own.) Press and hold opens the glass where the press lands: on the selected option the
// lens opens in place; on another, glass grows out of the press while the highlight fades,
// and settles there when the press is let go (a quick click still travels). Drag it and
// release to select. While the lens is visible the container carries:
//   data-glass-moving     — hide the flat highlight:  [[data-glass-moving]_&]:opacity-0
//   data-glass-traveling  — paint the selected label as unselected, so it reads under clear glass
// Without WebGL2 or with reduced motion the highlight simply jumps. COPY VERBATIM. MIT.
//
// Graphisual fork of bd3f621 (each change is marked "(Graphisual fork)"; no constant changed):
// the options can be other elements than radios and tabs (`options`, a CSS selector), for a
// toggle group whose one pressed toggle is the choice. Its slide and press run at the page's tempo
// (`paced`, QUICK_PACE in engine.ts).

import { useEffect, useRef } from 'react'

import { drawAround } from './dom-snapshot'
import { tallyUp } from './lane/tally'
import { GlassStyles } from './glass-layer'
import { QUICK_PACE, SPRINGS, clamp, getGlassEngine, glassSurface, lerp, paced, stepSpring, surfaceColorOf, type GlassView, type Rgb, type Spring } from './engine'

/** One option is designed 80 units tall; the optics are scaled to the slider's 120-unit lens. */
const OPTION_UNITS = 80
const OPTICS = (OPTION_UNITS * 1.35) / 120
/** The lens swells while it travels: width +12 %, height +35 %. */
const TRAVEL_W = 0.12
const TRAVEL_H = 0.35
/** A press on another option is held this long (ms) before glass appears under it; a quicker click sends the lens travelling. */
const HOLD = 100
/** The click that chooses comes right after the press is let go: this long (ms) without one, and the glass that appeared goes out. */
const GRACE = 80

/** An option's centre and size; `r` = its corner radius in px, null for a pill. */
type Box = { x: number; y: number; w: number; h: number; r: number | null }

/** The corner radius of `el` in px (`rounded-lg`, `50%`) on a w × h box. */
function cornerOf(el: Element, w: number, h: number) {
  const v = getComputedStyle(el).borderTopLeftRadius
  return v.endsWith('%') ? (Math.min(w, h) * parseFloat(v)) / 100 : parseFloat(v) || 0
}

const svgCache = new WeakMap<Element, Map<string, HTMLImageElement>>()
/** (Graphisual fork) A number for each icon painted, for `paintOptions` to say which it painted. */
const svgIds = new WeakMap<Element, number>()
let svgCount = 0
const svgId = (el: Element) => {
  let id = svgIds.get(el)
  if (!id) svgIds.set(el, (id = ++svgCount))
  return id
}

function drawSvg(ctx: CanvasRenderingContext2D, el: SVGSVGElement, color: string, x: number, y: number, w: number, h: number, redraw: () => void) {
  let byColor = svgCache.get(el)
  if (!byColor) svgCache.set(el, (byColor = new Map()))
  let img = byColor.get(color)
  if (!img) {
    const clone = el.cloneNode(true) as SVGSVGElement
    clone.removeAttribute('class')
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
    clone.setAttribute('width', String(w))
    clone.setAttribute('height', String(h))
    clone.style.color = color
    img = new Image()
    img.onload = redraw
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`
    byColor.set(color, img)
  }
  if (img.complete && img.naturalWidth) ctx.drawImage(img, x, y, w, h)
  return img.complete && !!img.naturalWidth
}

const visible = (c: string) => !!c && c !== 'transparent' && !/rgba\(.*,\s*0\)$/.test(c) && !/\/\s*0\)$/.test(c)

/**
 * (Graphisual fork) What `paintOptions` paints, measured once in the container's own px (unscaled):
 * the page's styles and boxes are read when the options change, not on every frame the lens shows.
 */
type OptionMark =
  | { k: 'svg'; el: SVGSVGElement; color: string; x: number; y: number; w: number; h: number }
  | { k: 'fill'; color: string; x: number; y: number; w: number; h: number; radius: string }
  | { k: 'line'; color: string; bw: number; x: number; y: number; w: number; h: number; radius: string }
  | { k: 'text'; text: string; font: [string, string, string, string]; spacing: string; color: string; x: number; y: number; w: number; h: number }
type OptionMarks = { w: number; h: number; kx: number; ky: number; marks: OptionMark[] }

/** (Graphisual fork) Measures what `paintOptions` paints (see `OptionMark`). */
function measureOptions(root: HTMLElement): OptionMarks {
  const o = root.getBoundingClientRect()
  const w = root.offsetWidth
  const h = root.offsetHeight
  // The container's scale on screen (its bar swelling under a press, stretched by a pull), each way.
  const kx = w > 0 ? o.width / w : 1
  const ky = h > 0 ? o.height / h : 1
  const marks: OptionMark[] = []
  let lang: string | undefined
  try {
    lang = Intl.getCanonicalLocales(document.documentElement.lang)[0]
  } catch {
    // Not a language tag: the default locale's rules apply.
  }
  const walk = (el: Element) => {
    if (el instanceof HTMLCanvasElement || el.hasAttribute('data-glass-highlight')) return
    const st = getComputedStyle(el)
    if (st.display === 'none' || st.visibility === 'hidden') return
    const r = el.getBoundingClientRect()
    const x = (r.left - o.left) / kx
    const y = (r.top - o.top) / ky
    const rw = r.width / kx
    const rh = r.height / ky
    if (el instanceof SVGSVGElement) {
      marks.push({ k: 'svg', el, color: st.color, x, y, w: rw, h: rh })
      return
    }
    if (st.display !== 'contents') {
      if (visible(st.backgroundColor)) marks.push({ k: 'fill', color: st.backgroundColor, x, y, w: rw, h: rh, radius: st.borderTopLeftRadius })
      const bw = parseFloat(st.borderTopWidth) || 0
      if (bw > 0 && st.borderTopStyle !== 'none' && visible(st.borderTopColor)) marks.push({ k: 'line', color: st.borderTopColor, bw, x, y, w: rw, h: rh, radius: st.borderTopLeftRadius })
    }
    for (const n of el.childNodes) {
      if (n instanceof Element) walk(n)
      else if (n.nodeType === Node.TEXT_NODE && n.textContent?.trim()) {
        const range = document.createRange()
        range.selectNodeContents(n)
        const m = range.getBoundingClientRect()
        // Labels are drawn as the page shows them (`uppercase` tabs).
        const raw = n.textContent.trim()
        const text = st.textTransform === 'uppercase' ? raw.toLocaleUpperCase(lang) : st.textTransform === 'lowercase' ? raw.toLocaleLowerCase(lang) : raw
        marks.push({ k: 'text', text, font: [st.fontStyle, st.fontWeight, st.fontSize, st.fontFamily], spacing: st.letterSpacing, color: st.color, x: (m.left - o.left) / kx, y: (m.top - o.top) / ky, w: m.width / kx, h: m.height / ky })
      }
    }
  }
  walk(root)
  return { w, h, kx, ky, marks }
}

/**
 * (Graphisual fork) A place or size as `drew` says it: to a hundredth of a px, so that the same
 * picture painted again from marks measured again (divided by the scale, then multiplied by it),
 * or as the bar's swell comes to rest (its scale still changing by a ten-thousandth), says the
 * same, and is not handed to the worker again: the kit's own readings of the page stayed the same
 * there.
 */
const inWords = (n: number) => Math.round(n * 100) / 100

/**
 * Paints the container into `back` (everything beneath the lens) and the labels into `front` in
 * the selected colour. `through` is the colour a label has beneath the clear lens.
 * (Graphisual fork) `drew` gets what was painted, in words: two paintings that say the same are the same picture.
 * From the marks measured once (`measureOptions`), as the kit painted them from the page with the
 * container scaled on screen by `kx`, `ky`: boxes, icons and where each label sits as the screen has
 * them, the labels' own type at the page's size (the canvas, inside the container, then shows it all
 * scaled once more).
 */
function paintOptions(
  back: CanvasRenderingContext2D,
  front: CanvasRenderingContext2D,
  options: OptionMarks,
  kx: number,
  ky: number,
  selectedColor: string,
  through: (own: string) => string,
  redraw: () => void,
  drew: (string | number | boolean)[],
) {
  for (const m of options.marks) {
    const x = m.x * kx
    const y = m.y * ky
    if (m.k === 'svg') {
      const w = m.w * kx
      const h = m.h * ky
      if (w < 1 || h < 1) continue
      const under = through(m.color)
      const a = drawSvg(back, m.el, under, x, y, w, h, redraw)
      const b = drawSvg(front, m.el, selectedColor, x, y, w, h, redraw)
      drew.push('svg', svgId(m.el), under, inWords(x), inWords(y), inWords(w), inWords(h), a, b)
    } else if (m.k === 'fill' || m.k === 'line') {
      const w = m.w * kx
      const h = m.h * ky
      if (w <= 1 || h <= 1) continue
      const radius = Math.min(parseFloat(m.radius) || 0, w / 2, h / 2)
      back.beginPath()
      if (m.k === 'fill') {
        back.roundRect(x, y, w, h, radius)
        back.fillStyle = m.color
        back.fill()
        drew.push('fill', m.color, inWords(x), inWords(y), inWords(w), inWords(h), inWords(radius))
      } else {
        back.roundRect(x + m.bw / 2, y + m.bw / 2, w - m.bw, h - m.bw, Math.max(0, radius - m.bw / 2))
        back.lineWidth = m.bw
        back.strokeStyle = m.color
        back.stroke()
        drew.push('line', m.color, m.bw, inWords(x), inWords(y), inWords(w), inWords(h), inWords(radius))
      }
    } else {
      if (m.w * kx < 1) continue
      const h = m.h * ky
      const [fontStyle, fontWeight, fontSize, fontFamily] = m.font
      drew.push('text', m.text, fontStyle, fontWeight, fontSize, fontFamily, m.spacing, through(m.color), inWords(x), inWords(y), inWords(h))
      for (const [ctx, color] of [
        [back, through(m.color)],
        [front, selectedColor],
      ] as const) {
        ctx.font = `${fontStyle} ${fontWeight} ${fontSize} ${fontFamily}`
        ctx.letterSpacing = m.spacing === 'normal' ? '0px' : m.spacing
        ctx.textAlign = 'left'
        ctx.textBaseline = 'alphabetic'
        const mt = ctx.measureText(m.text)
        ctx.fillStyle = color
        ctx.fillText(m.text, x, y + (h - mt.fontBoundingBoxAscent - mt.fontBoundingBoxDescent) / 2 + mt.fontBoundingBoxAscent)
      }
    }
  }
}

export type GlassLensProps = {
  /** The selected value (any change slides the lens). `null` = nothing selected. */
  value: string | number | null
  /** Drag axis. Omit to follow `aria-orientation` / `data-orientation` on the container, or the options' layout. */
  orientation?: 'horizontal' | 'vertical'
  disabled?: boolean
  /** (Graphisual fork) The options, as a CSS selector (default: radios and tabs). */
  options?: string
}

/** (Graphisual fork) The options the lens travels between, unless `options` says otherwise. */
const OPTIONS = '[role="radio"], [role="tab"]'

export function GlassLens({ value, orientation, disabled = false, options: optionSelector = OPTIONS }: GlassLensProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const syncRef = useRef<((slide: boolean) => void) | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const root = canvas?.parentElement
    const ctx = glassSurface(canvas) // (Graphisual fork) Its 2D context, or its stand-in in the glass's lane (engine.ts).
    const engine = disabled ? null : getGlassEngine()
    if (!canvas || !root || !ctx || !engine) return
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')

    let target: Box | null = null
    let active = false
    let vertical = false
    let pressed = false
    /** The one pointer a press follows: a second finger on the options changes nothing. */
    let finger = -1
    /** Whether the selection last changed by a key (an arrow): the lens is there at once then, as a key is pressed often. */
    let byKey = false
    /** Drag coordinates along the container; after `appear()`, the cross-axis coordinate stays where the press landed. */
    let dragX: number | null = null
    let dragY: number | null = null
    /** Glass that appeared under a press on another option, apart from the selection: nothing is chosen yet. */
    let apart = false
    /** That glass going out again: the press ended and chose nothing. */
    let leaving = false
    let holdTimer = 0
    let graceTimer = 0
    /** The selected highlight, faded out while the glass is apart from it. */
    let fade: Animation | null = null
    let color: Rgb = [0, 0, 0]
    let surface: Rgb = [1, 1, 1]
    let selectedColor = 'white'
    /** The track the options sit on, as the clear lens shows it. */
    let track: Rgb = [1, 1, 1]
    const luminance = (c: readonly number[]) => {
      const [r, g, b] = c.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
      return 0.2126 * r + 0.7152 * g + 0.0722 * b
    }
    /** How well a colour reads on the track: its contrast with it, 1 to 21. */
    const reads = (css: string) => {
      const c = engine.resolveColor(css)
      const a = luminance([0, 1, 2].map((i) => lerp(track[i], c[i], c[3])))
      const b = luminance(track)
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
    }
    // Beneath the clear lens a label takes the selected colour too, so the colour changes at the
    // lens's edge. Not where the label would be lost on the track: there it keeps its own.
    const through = (own: string) => (reads(selectedColor) >= reads(own) ? selectedColor : own)
    const mx: Spring = { x: 0, v: 0 }
    const my: Spring = { x: 0, v: 0 }
    const mw: Spring = { x: 0, v: 0 }
    const mh: Spring = { x: 0, v: 0 }
    /** Corner radius (px) of a rounded-rectangle lens; it travels with the size. */
    const mr: Spring = { x: 0, v: 0 }
    const press: Spring = { x: 0, v: 0 }
    /** The size of glass that appears apart from the selection: it grows out of the press, 0 to 1. */
    const bud: Spring = { x: 1, v: 0 }
    const place = (b: Box) => {
      mx.x = b.x
      my.x = b.y
      mw.x = b.w
      mh.x = b.h
      mr.x = b.r ?? Math.min(b.w, b.h) / 2
      mx.v = my.v = mw.v = mh.v = mr.v = 0
    }
    const options = () =>
      [...root.querySelectorAll<HTMLElement>(optionSelector) /* (Graphisual fork) */].map((el) => {
        const a = root.getBoundingClientRect()
        const b = el.getBoundingClientRect()
        return { el, x: b.left - a.left + b.width / 2, y: b.top - a.top + b.height / 2, w: b.width, h: b.height }
      })
    const isColumn = (list: ReturnType<typeof options>) =>
      list.length >= 2 &&
      Math.min(...list.map((o) => o.x + o.w / 2)) > Math.max(...list.map((o) => o.x - o.w / 2)) &&
      Math.max(...list.map((o) => o.y)) - Math.min(...list.map((o) => o.y)) > 0.5
    const syncOrientation = () => {
      if (orientation === 'vertical' || orientation === 'horizontal') vertical = orientation === 'vertical'
      else {
        const attr = root.getAttribute('aria-orientation') ?? root.getAttribute('data-orientation')
        vertical = attr === 'vertical' || attr === 'horizontal' ? attr === 'vertical' : isColumn(options())
      }
      root.style.touchAction = vertical ? 'pan-x' : 'pan-y'
    }
    const clampGoal = (x: number, y: number, all: ReturnType<typeof options>, near: ReturnType<typeof options>[number], r: number | null): Box => {
      if (vertical) {
        const ys = all.map((o) => o.y)
        return { x: near.x, y: clamp(y, Math.min(...ys), Math.max(...ys)), w: near.w, h: near.h, r }
      }
      const xs = all.map((o) => o.x)
      return { x: clamp(x, Math.min(...xs), Math.max(...xs)), y: near.y, w: near.w, h: near.h, r }
    }
    const nearest = (x: number, y: number, list = options()) => {
      const col = vertical && isColumn(list)
      let best: ReturnType<typeof options>[number] | null = null
      let d = Infinity
      for (const o of list) {
        const dd = vertical
          ? Math.abs(o.y - y) + (col ? 0 : Math.max(0, Math.abs(o.x - x) - o.w / 2) * 4)
          : Math.abs(o.x - x) + Math.abs(o.y - y) * 4
        if (dd < d) {
          d = dd
          best = o
        }
      }
      return best
    }
    /** (Graphisual fork: named, for `sync` too.) The selected option's colour, read once it has arrived (its CSS transition is over). */
    const recolour = () => {
      const el = root.querySelector('[data-glass-highlight]')?.parentElement
      if (!active && el) selectedColor = getComputedStyle(el).color
    }
    const stop = () => {
      active = false
      press.x = press.v = 0
      apart = leaving = false
      bud.x = 1
      bud.v = 0
      fade?.cancel()
      fade = null
      if (target) place(target)
      delete root.dataset.glassMoving
      delete root.dataset.glassTraveling
      view.dirty = true
      setTimeout(recolour, 400)
    }
    let wasTraveling = false
    /** (Graphisual fork) What the lens last painted of its options, in words (`paintOptions`). */
    let painted = ''
    /**
     * (Graphisual fork) The options as last measured (`measureOptions`), the container's scale they
     * were last painted at, and whether only that scale has changed since (painted again from the
     * same marks: nothing of the page is read).
     */
    let marks: OptionMarks | null = null
    let paintedKx = 1
    let paintedKy = 1
    let scaleOnly = false
    /** The container's scale on screen on this frame, from the engine's measurement of it (no read). */
    const scaleNow = (m: OptionMarks): [number, number] => {
      const r = engine.lastRectOf(view)
      return r && m.w > 0 && m.h > 0 ? [r.width / m.w, r.height / m.h] : [m.kx, m.ky]
    }
    const start = () => {
      if (active || !target) return
      place(target)
      active = true
      // (Graphisual fork) The options are measured and painted afresh as the lens shows (see `steady`).
      marks = null
      view.repaint = true
    }

    const view: GlassView = {
      canvas,
      ctx,
      dirty: false,
      // (Graphisual fork) What the lens paints (the options) does not move with it: painted again
      // when it starts, when the options change (`repaints`, below), on a frame it moves only if
      // the container's scale on screen changed (`view.step`, below), and as its layers age.
      steady: true,
      visible: false,
      step: (dt, still) => {
        if (!active || !target) return false
        if (still) {
          stop()
          return false
        }
        let goal: Box = target
        const dragging = dragX !== null || dragY !== null
        if (dragging) {
          const all = options()
          const px = dragX ?? mx.x
          const py = dragY ?? my.x
          const near = nearest(px, py, all)
          if (near && all.length) goal = clampGoal(px, py, all, near, target.r)
        } else if (apart) goal = { x: mx.x, y: my.x, w: mw.x, h: mh.x, r: target.r } // Let go, it stays where it appeared.
        // (Graphisual fork) The slide (not a finger's drag) at the page's tempo (QUICK_PACE.slide).
        const spring = dragging ? SPRINGS.drag : paced(SPRINGS.slide, QUICK_PACE.slide)
        const a = stepSpring(mx, goal.x, spring, dt)
        const b = stepSpring(my, goal.y, spring, dt)
        const c = stepSpring(mw, goal.w, spring, dt)
        const d = stepSpring(mh, goal.h, spring, dt)
        const f = goal.r !== null && stepSpring(mr, goal.r, spring, dt)
        // The lens stays clear until it is within 6 % of an option's size along its axis from its target.
        const traveling = !dragging && Math.hypot(mx.x - goal.x, my.x - goal.y) > (vertical ? target.h : target.w) * 0.06
        // A lens that arrives by itself is lit softly as it lands (the engine's rule, above GLOW).
        if (wasTraveling && !traveling && !pressed && !apart && !leaving) engine.light(view, { brief: true })
        wasTraveling = traveling
        // Glass apart from the selection stays clear, on its way out too.
        const open = pressed || traveling || apart
        if (!open || leaving) delete root.dataset.glassTraveling
        else if ('glassMoving' in root.dataset) root.dataset.glassTraveling = ''
        // (Graphisual fork) At the page's tempo, as its slide (QUICK_PACE.slide): it lifts as it travels.
        const e = stepSpring(press, open ? 1 : 0, paced(SPRINGS.press, QUICK_PACE.slide), dt)
        const g = stepSpring(bud, leaving ? 0 : 1, paced(SPRINGS.press, QUICK_PACE.slide), dt)
        if (leaving && bud.x < 0.02) {
          stop()
          return false
        }
        const moving = a || b || c || d || e || f || g
        // The lens has landed, and stays for as long as its light does: handed back to the flat
        // highlight sooner, the rest of the light would go out in one frame.
        if (!moving && !pressed && !apart && !engine.lit(view)) stop()
        return moving
      },
      lens: () => {
        if (!active || !target) return null
        // Glass that appears apart from the selection grows out of the press, whole and already
        // clear: the open lens, scaled about its centre.
        const s = clamp(bud.x, 0, 1.15)
        if (s < 0.02) return null
        const p = clamp(press.x, -0.12, 1.15)
        const pc = clamp(press.x)
        const frost = 1 - pc
        const padX = 16
        // Room for the larger of the lens and its target: it may travel between sizes.
        const tall = Math.max(target.h, mh.x)
        const padTop = Math.round(tall * 0.3 + 6)
        const padBottom = Math.round(tall * 1.1 + 8)
        const box = root.getBoundingClientRect()
        // The optics follow the lens's own height, so they scale as it changes size.
        const unit = (mh.x / OPTION_UNITS) * s
        const swell = 1 + TRAVEL_H * p
        const hx = (mw.x / 2) * (1 + TRAVEL_W * p) * s
        const hy = (mh.x / 2) * swell * s
        const bevel = lerp(OPTION_UNITS * 0.42, 62 * OPTICS, pc)
        const pill = target.r === null
        // The highlight's corners, growing with the glass; a pill stays a pill.
        const radius = pill ? 999 : Math.min(mr.x * swell * s, hx, hy)
        return {
          left: -padX,
          top: -padTop,
          width: root.offsetWidth + 2 * padX,
          height: root.offsetHeight + padTop + padBottom,
          unit,
          cx: padX + mx.x,
          cy: padTop + my.x,
          hx,
          hy,
          radius,
          bodyX: 0,
          // Shading deeper than a square corner would meet in diagonal seams: the bevel stays
          // within the corner, and the bend keeps the depth it has on a pill.
          bevel: pill ? bevel : Math.min(bevel, (radius / unit) * 1.2),
          band: pill ? undefined : bevel * 0.35,
          shadow: 0.12 * lerp(0.55, 1, pc),
          shadowSoftness: 34 * OPTICS * lerp(0.6, 1, pc),
          shadowOffset: 22 * OPTICS * lerp(0.5, 1, pc),
          strength: pc,
          color,
          surface,
          edgeClear: 0,
          refraction: {
            paint: (back, front) => {
              back.translate(padX, padTop)
              front.translate(padX, padTop)
              tallyUp('lens')
              // (Graphisual fork) The same painting as the last one this lens made: the pictures the
              // GPU has of it are kept (the engine takes `false` so, where it still has them).
              const drew: (string | number | boolean)[] = [padX, padTop, selectedColor]
              // (Graphisual fork) Measured again unless only the container's scale has changed.
              if (!marks || !scaleOnly) marks = measureOptions(root)
              scaleOnly = false
              ;[paintedKx, paintedKy] = scaleNow(marks)
              paintOptions(back, front, marks, paintedKx, paintedKy, selectedColor, through, () => {
                view.dirty = true
                engine.wake()
              }, drew)
              const said = drew.join('|')
              const again = said !== painted
              painted = said
              return again
            },
            refract: lerp(6, 37, pc) * OPTICS * lerp(0.06, 1, pc),
            magnify: 0.12 * pc,
            dispersion: 0.12 * pc,
            blurCenter: lerp(0.35, 4, frost),
            blurEdge: lerp(2.2, 4, frost),
            frost,
          },
          cursorLight: true,
          pointerLight: true,
          // What the lens's rim mirrors while it travels (clear): the page around the options.
          reflection: {
            height: tall,
            paint: (around, reach) => {
              drawAround(around, document.body, { left: box.left - padX, top: box.top - padTop, width: root.offsetWidth + 2 * padX, height: root.offsetHeight + padTop + padBottom }, reach, {
                skip: (el) => el === canvas || el.hasAttribute('data-glass-skip'),
                onStale: () => {
                  view.dirty = true
                  engine.wake()
                },
              })
            },
          },
          screenX: box.left + mx.x,
          screenY: box.top + my.x,
        }
      },
      // The flat highlight hides only once the lens has drawn its first frame.
      drawn: () => {
        if (!active || 'glassMoving' in root.dataset) return
        root.dataset.glassMoving = ''
        root.dataset.glassTraveling = ''
      },
      lost: () => {
        clearTimeout(holdTimer)
        clearTimeout(graceTimer)
        pressed = false
        finger = -1
        dragX = dragY = null
        stop()
      },
    }

    const measure = (): Box | null => {
      const hl = root.querySelector<HTMLElement>('[data-glass-highlight]')
      const el = hl?.parentElement
      if (!hl || !el) return null
      const a = root.getBoundingClientRect()
      const b = el.getBoundingClientRect()
      if (b.width < 2 || b.height < 2) return null
      const c = engine.resolveColor(getComputedStyle(hl).backgroundColor)
      color = [c[0], c[1], c[2]]
      const s = engine.resolveColor(surfaceColorOf(root.parentElement))
      surface = [s[0], s[1], s[2]]
      const t = engine.resolveColor(getComputedStyle(root).backgroundColor)
      track = [lerp(s[0], t[0], t[3]), lerp(s[1], t[1], t[3]), lerp(s[2], t[2], t[3])]
      const st = getComputedStyle(el)
      if (!active) selectedColor = st.color
      // The corners the highlight shows: its own, or its option's when the option clips it.
      let r = cornerOf(hl, b.width, b.height)
      if (st.overflowX !== 'visible' || st.overflowY !== 'visible') r = Math.max(r, cornerOf(el, b.width, b.height))
      const w = b.width
      const h = b.height
      return { x: b.left - a.left + w / 2, y: b.top - a.top + h / 2, w, h, r: r >= Math.min(w, h) / 2 - 0.5 ? null : r }
    }
    const sync = (slide: boolean) => {
      const keepColor = selectedColor
      const old = target
      const next = measure()
      const same =
        !!next &&
        !!old &&
        Math.abs(next.x - old.x) < 0.5 &&
        Math.abs(next.y - old.y) < 0.5 &&
        Math.abs(next.w - old.w) < 0.5 &&
        Math.abs(next.h - old.h) < 0.5 &&
        next.r === old.r
      if (same) return
      // Glass that appeared under the press is the selection's lens from here on: it settles.
      if (apart) {
        apart = leaving = false
        clearTimeout(graceTimer)
        fade?.cancel()
        fade = null
      }
      if (!slide || byKey || !next || !old || !view.visible || reduced.matches) {
        target = next
        if (active && !pressed) stop()
        // (Graphisual fork) A selection that changes without a slide (unseen, or by key) was measured
        // with its colour still on the way: it is read again once there, as after a slide.
        else setTimeout(recolour, 400)
        return
      }
      selectedColor = keepColor
      start()
      target = next
      engine.wake()
    }
    syncRef.current = sync
    sync(false)

    // Press, drag, release. The pointer is not captured: a tap still clicks the option.
    let downX = 0
    let downY = 0
    /** (Graphisual fork) Where the press landed in the window, and whether `downX`, `downY` are known yet (see `onDown`). */
    let downAtX = 0
    let downAtY = 0
    let downKnown = false
    let moved = false
    const localX = (e: PointerEvent) => e.clientX - root.getBoundingClientRect().left
    const localY = (e: PointerEvent) => e.clientY - root.getBoundingClientRect().top
    // Glass appears under a press held on another option: it grows out of the press, already
    // clear, while the selected highlight fades. Nothing is chosen until the press is let go.
    /** (Graphisual fork) Where the press landed, in the container, when the engine had not measured it (see `onDown`). */
    const landed = () => {
      if (downKnown) return
      const r = root.getBoundingClientRect()
      downX = downAtX - r.left
      downY = downAtY - r.top
      downKnown = true
    }
    const appear = () => {
      holdTimer = 0
      if (!pressed || active || !target || !view.visible) return
      landed()
      const all = options()
      if (!all.length) return
      const x = dragX ?? downX
      const y = dragY ?? downY
      const near = nearest(x, y, all)
      if (!near) return
      place(clampGoal(x, y, all, near, target.r))
      bud.x = bud.v = 0
      press.x = 1
      press.v = 0
      apart = active = true
      dragX = x
      dragY = y
      // 140 ms: the highlight is gone, and on the way out back, before the glass has grown or gone.
      const hl = root.querySelector('[data-glass-highlight]')
      fade = hl?.animate([{ opacity: getComputedStyle(hl).opacity }, { opacity: 0 }], { duration: 140, easing: 'ease-out', fill: 'both' }) ?? null
      engine.wake()
    }
    // The press chose nothing: the glass goes back into the point it grew from, and the highlight returns.
    const leave = () => {
      graceTimer = 0
      if (!apart || pressed) return
      leaving = true
      fade?.reverse()
      engine.wake()
    }
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== finger) return
      const x = localX(e)
      const y = localY(e)
      // (Graphisual fork) Where the press landed in the container, if not yet known (see `onDown`).
      landed()
      if (!moved && Math.abs(vertical ? y - downY : x - downX) < 4) return
      moved = true
      if (vertical) dragY = y
      else dragX = x
      // Dragged before it was held long enough: the glass appears now.
      if (holdTimer) {
        clearTimeout(holdTimer)
        appear()
      }
      engine.wake()
    }
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== finger) return
      finger = -1
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onUp)
      clearTimeout(holdTimer)
      holdTimer = 0
      pressed = false
      if (moved && (dragX !== null || dragY !== null) && e.type === 'pointerup') {
        const near = nearest(dragX ?? mx.x, dragY ?? my.x)
        if (near && !near.el.querySelector('[data-glass-highlight]')) {
          near.el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, button: 0 }))
          near.el.click()
        } else apart = false // Dragged back over the selected option, the glass settles on it like any dragged lens.
      }
      // Let go where it appeared: the click that follows chooses the option. A press that is
      // cancelled, or one no click follows, chooses nothing.
      if (apart) {
        if (e.type === 'pointercancel') leave()
        else graceTimer = window.setTimeout(leave, GRACE)
      }
      dragX = dragY = null
      engine.wake()
    }
    const onDown = (e: PointerEvent) => {
      byKey = false
      if (e.button !== 0 || finger !== -1 || reduced.matches || !target || !view.visible) return
      const option = e.target instanceof Element ? e.target.closest(optionSelector) /* (Graphisual fork) */ : null
      if (!option) return
      clearTimeout(holdTimer)
      clearTimeout(graceTimer)
      // A new press ends glass that was on its way out.
      if (leaving) stop()
      // (Graphisual fork) Nothing of the page's layout is read in a press (it made the browser lay the
      // page out before the press could go on): the orientation as last worked out (on every resize
      // and change of the container's orientation), unless the container names it; where the press
      // landed in the container, from where the engine last measured it (`lastRectOf`), else when it
      // is needed (`landed`).
      if (orientation || root.hasAttribute('aria-orientation') || root.hasAttribute('data-orientation')) syncOrientation()
      pressed = true
      finger = e.pointerId
      moved = false
      downAtX = e.clientX
      downAtY = e.clientY
      const was = engine.lastRectOf(view)
      downKnown = !!was
      if (was) {
        downX = e.clientX - was.left
        downY = e.clientY - was.top
      }
      // The glass opens where the press lands. On the selected option the lens opens in place,
      // at once. On another, a quick click sends the lens travelling as ever; held (HOLD) or
      // dragged, the press has glass appear under it.
      const other = !active && !option.querySelector('[data-glass-highlight]') && !option.matches(':disabled, [aria-disabled="true"], [data-disabled]')
      if (other) holdTimer = window.setTimeout(appear, HOLD)
      else start()
      addEventListener('pointermove', onMove)
      addEventListener('pointerup', onUp)
      addEventListener('pointercancel', onUp)
      engine.wake()
    }
    const onKey = () => {
      byKey = true
    }
    const onDragStart = (e: DragEvent) => {
      if (finger !== -1) e.preventDefault()
    }
    root.addEventListener('pointerdown', onDown)
    root.addEventListener('keydown', onKey, { capture: true })
    root.addEventListener('dragstart', onDragStart)
    const touchAction = root.style.touchAction
    syncOrientation()
    const mo = new MutationObserver(() => syncOrientation())
    mo.observe(root, { attributes: true, attributeFilter: ['aria-orientation', 'data-orientation'] })
    // (Graphisual fork) While the lens shows, what it paints is measured again when the options
    // change on the page (`steady`): a label, its colour as the lens travels (`data-glass-traveling`,
    // set as its frame shows), the selection, a tooltip; and as the pointer comes onto or leaves one
    // (`:hover`, no transition while the lens moves). Not for the container's own style (the bar's
    // sway is written there), the canvas's box, or a mark written again as it was (the lens's own,
    // on every frame it travels, or changed and changed back before the lens looks: a roving
    // `tabindex`). Measured and painted on its next frame that moves (`view.step`, below), or as its
    // layers age: when the kit read the page again.
    const changed = (r: MutationRecord) =>
      r.target !== canvas &&
      !(r.target === root && r.attributeName === 'style') &&
      !(r.type === 'attributes' && r.target instanceof Element && r.target.getAttribute(r.attributeName!) === r.oldValue)
    const repaints = new MutationObserver((records) => {
      if (!active) return
      // (An attribute is judged by its first record of the batch: the value it had before them all.)
      const seen = new Map<Node, Set<string>>()
      const first = (r: MutationRecord) => {
        if (r.type !== 'attributes') return true
        let names = seen.get(r.target)
        if (!names) seen.set(r.target, (names = new Set()))
        if (names.has(r.attributeName!)) return false
        names.add(r.attributeName!)
        return true
      }
      if (records.some((r) => first(r) && changed(r))) marks = null
    })
    repaints.observe(root, { attributes: true, attributeOldValue: true, childList: true, characterData: true, subtree: true })
    const onHover = () => {
      if (active) marks = null
    }
    root.addEventListener('pointerover', onHover)
    root.addEventListener('pointerout', onHover)
    // (Graphisual fork) On a frame the lens moves, the kit painted it again from the page: what it
    // painted changed only if an option did (`repaints`, above: measured again) or the container's
    // scale on screen did (its bar swelling under a press, a pull: painted again from the same
    // marks, nothing of the page read). (Its layers are also painted again from the page as they
    // age, as the kit's were: `REPAINT_EVERY`.)
    const stepLens = view.step
    view.step = (dt, still) => {
      const moving = stepLens(dt, still)
      if (moving && active && !view.dirty && !view.repaint) {
        if (!marks) view.repaint = true
        else {
          const [kx, ky] = scaleNow(marks)
          if (Math.abs(kx - paintedKx) > 1e-5 || Math.abs(ky - paintedKy) > 1e-5) {
            view.repaint = true
            scaleOnly = true
          }
        }
      }
      return moving
    }
    const io = new IntersectionObserver(([entry]) => {
      view.visible = entry.isIntersecting
    })
    io.observe(root)
    const ro = new ResizeObserver(() => {
      syncOrientation()
      if (!active) sync(false)
    })
    ro.observe(root)
    engine.add(view)

    return () => {
      engine.remove(view)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      io.disconnect()
      ro.disconnect()
      mo.disconnect()
      repaints.disconnect()
      root.removeEventListener('pointerover', onHover)
      root.removeEventListener('pointerout', onHover)
      root.removeEventListener('pointerdown', onDown)
      root.removeEventListener('keydown', onKey, { capture: true })
      root.removeEventListener('dragstart', onDragStart)
      removeEventListener('pointermove', onMove)
      removeEventListener('pointerup', onUp)
      removeEventListener('pointercancel', onUp)
      clearTimeout(holdTimer)
      clearTimeout(graceTimer)
      fade?.cancel()
      root.style.touchAction = touchAction
      syncRef.current = null
      delete root.dataset.glassMoving
      delete root.dataset.glassTraveling
    }
  }, [disabled, orientation, optionSelector]) // (Graphisual fork) `optionSelector`

  useEffect(() => {
    syncRef.current?.(true)
  }, [value])

  return (
    <>
      <GlassStyles />
      <canvas
        ref={canvasRef}
        aria-hidden
        style={{ position: 'absolute', zIndex: 30, maxWidth: 'none', pointerEvents: 'none', width: 0, height: 0 }}
      />
    </>
  )
}

export default GlassLens

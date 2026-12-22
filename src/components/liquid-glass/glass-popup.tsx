'use client'

// GlassPopup — the gooey popup, as a building block. A surface (a select's list, a menu, a
// popover) and the control that opens it are one body of liquid glass: the surface swells out of
// the whole anchor, a neck gathers between them, thins and snaps, both halves take the jolt, and
// the options come in one after another. Closing is the same motion played backwards.
//
//   const popup = useGlassPopup()
//   <button data-glass-host className="rounded-full …">     // the anchor: any positioned control
//     <GlassPopupAnchor popup={popup} />                     //   first child
//     Open
//   </button>
//   <Content data-glass-popup data-glass-skip className="rounded-3xl …">   // the popup's content
//     <GlassPopupSurface popup={popup} />                                   //   first child
//     <div role="menu">
//       <div role="menuitem" style={{ '--glass-i': 0 }}>…</div>          // --glass-i: its place in the queue
//     </div>
//   </Content>
//
// Contract (what UI SDK's popups do; any headless library that does the same works): the content
// carries `data-open` while open and `data-ending-style` while it closes, and stays mounted
// until every animation inside it has finished. An empty element (`data-glass-hold`) runs a
// long transition while closing and is finished the moment the glass is back inside the anchor:
// the WebGL exit decides when the popup leaves. Items are `role="option"`, `role="menuitem"` or
// `data-glass-item`, inside `role="listbox"`, `role="menu"` or `data-glass-list`. A press on one
// lights the surface where it lands; `data-glass-pick` gives that light to any other control inside.
// (Graphisual fork) `data-glass-row` marks content that is no item (a popover's tab row, its cards):
// it takes its place in the queue and arrives as an item does, but a press on it lights nothing.
// (Graphisual fork) While the popup is open its control says `lightless`: no light of a press (LIGHT) on it;
// and the shape growing out of it never takes its light (`lightOf`).
// One shape, two canvases: the part inside the anchor's box is drawn beneath its label, the rest
// in the popup's layer (the top layer included). Both draw the same field, so the seam cannot show.
// `useGlassPopup({ opening: 'morph' })` is the other way out: the control itself becomes the
// surface. The same two glasses as above (Button's on the control, Card's on the surface) and
// the same light, with the surface coming out over the control: it grows from the control's box
// to its own (round all the way, a little past it, then settled), the control's label softens
// and goes, its glass gives way to the card and the list comes into focus inside. The surface
// lies over the control then: give the content `sideOffset={-<the control's height>}`. One
// canvas, the surface's, draws both glasses while it is out. It closes by a calmer motion of its
// own: the content goes first, the surface slides back into the control and slows as it lands.
// `useGlassPopup({ opening: 'grow' })` is the third way: the control's glass is the surface.
// One shape on one spring: the control's outline grows into the surface's, wherever the surface
// lies (below, above or beside the control: no negative `sideOffset`), and shrinks back along the
// same path. The side the surface lies on runs ahead, the other follows. The control's label
// goes as the glass leaves it, and the surface's content stays in place while the glass opens
// over it. Reversed half way, it carries on from where it is. The press that opens it lights the
// glass where it landed, and that light fades in its place: it does not widen with the glass as
// the others' does, and nothing spills past its edge.
// GlassMenu is built on it.
// The light of a press follows the kit's rule (above GLOW in engine.ts): the control is a button
// and takes the flash of a press, which here goes on to open the surface; the surface is a
// surface, and a press in it is lit by the engine's own light (LIGHT), where it lands. The list
// of a stretching or a morphing surface keeps its choice light on top of that.
// Shut, the control is a button: held, it stays shut, swells and is pulled after the pointer
// (PULL in engine.ts), and the surface opens when the press is let go on it, from wherever the
// pull has the glass. Let go away from the control, nothing opens.
// A label that comes back letter by letter: the label of a morphing control goes in
// <GlassPopupText> (GlassPopover and GlassDropdownMenu do it for their own triggers). The moment
// its surface is back in, the label returns letter by letter,
// out of a blur and the dark.
// Without WebGL2 the surface is a plain frosted panel and the anchor keeps its CSS look.
// COPY VERBATIM. MIT — https://github.com/bilalgursen/liquid-glass
// Graphisual fork of bd3f621 (each change is marked "(Graphisual fork)"; no constant changed):
// a popup whose surface is written inside its anchor (a menu out of a bar of glass, which UI SDK
// shows in the top layer from inside the bar) is not part of the anchor: a press in it does not
// press the anchor and the pointer on it has left the anchor, as the kit's own popup, lying
// outside its button or group, never is and always has (`pressIn` in engine.ts);
// the control's press and hover swell runs at the page's tempo (`paced`, QUICK_PACE in engine.ts);
// at `quick`, a stretching surface closes from the moment it starts to and is gone by 200 ms
// (QUICK_CLOSE_BY), the opening's frames played backwards, skipping only what no longer shows;
// an anchor that leaves its control takes its `ready` with it, so the control is marked drawn
// again when the same popup's anchor comes back to it;
// at `quick`, a stretching or growing surface closes back into the key that opened it (HOME_CLOSE,
// owner's decision 2026-12-18, in place of the rewind above), shut by a key too, and one whose bar's
// glass is handed to another key's popup on the way goes on into its key alone (`ghost`).

import { Children, createContext, useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react'

import { onAnchoredPixels } from './anchored-pixels'
import { holdGlassFrame } from './lane/lane' // (Graphisual fork)
import { watchSizeHold } from './lane/size-hold' // (Graphisual fork)
import { drawAround, drawDom } from './dom-snapshot'
import { readStyle, writeStyle } from './lane/hold'
import { tallyUp } from './lane/tally'
import { GLOW, GLOW_ON, GLOW_SMALL, GOOEY, HANDED_ON, MENU, MORPH, MORPH_GLOW, MORPH_GLOW_SMALL, QUICK, QUICK_PACE, SPRINGS, TEMPO_CSS, clamp, getGlassEngine, inView, undrawn, glassSurface, lerp, mixRgb, paced, pressIn, rgbCss, smooth, stepSpring, surfaceColorOf, tempoOf, type GlassEngine, type GlassTempo, type GlassLens, type GlassView, type Rgb, type Spring } from './engine'
import { EDGED, GlassStyles, hostChanged, pageReader, watchBackdrop, whenSettled, type GlassOptics } from './glass-layer'

const DESIGN_HEIGHT = 120
/** The control is GlassButton's glass: its tint, no frost, its light and shadow. */
const TINT = 0.6
/**
 * The surface wears the glass of everything that opens over the page (a dialog's pane has the same
 * values, glass-dialog.tsx), from the moment it leaves the control. It is tuned over a page of
 * text: a 60% tint, white on a light page and black on a dark one, a 10.25 px frost that lets
 * 11% of the sharp page through and is a little heavier at the rim, what shows through 1.5 times
 * as vivid, and a bend that stays close to the edge.
 */
const CARD = { tint: 0.6, darkTint: 0.6, dark: [0, 0, 0] as Rgb, blur: 10.25, frostMix: 0.89, frostEdge: 1.15, saturation: 1.5, bendCurve: 12, bendDepth: 0.7 }
/** Under a control painted in its own colour, the surface's tint covers this much. */
const FILLED = 0.92
/** The surface has no light of its own: this 0.3 px line draws its edge (black at 8% on light glass, white at 79% on dark), a soft CSS shadow lifts it. */
const LINE = { alpha: 0.08, darkAlpha: 0.79, width: 0.3 }
/**
 * The same glass as a GlassCard's props, for a card that belongs to a surface and lies beside it
 * (a menu's submenu): `<GlassCard {...SURFACE_CARD} />`.
 */
export const SURFACE_CARD: { tint: number; blur: number; optics: GlassOptics } = {
  tint: CARD.tint,
  blur: CARD.blur,
  optics: {
    borderColor: '#000000',
    borderAlpha: LINE.alpha,
    borderWidth: LINE.width,
    frostMix: CARD.frostMix,
    frostEdge: CARD.frostEdge,
    saturation: CARD.saturation,
    bendDepth: CARD.bendDepth,
    bendCurve: CARD.bendCurve,
    dark: { tintColor: '#000000', borderColor: '#ffffff', borderAlpha: LINE.darkAlpha },
  },
}
/** Room around the trigger's own canvas, and around the popup's. */
const TRIGGER_PAD = 16
/** How far (px) the control's canvas reaches past the seam, under the popup's, so no line shows where they meet. */
const SEAM_OVERLAP = 1
const PAD = 28
const PAD_BOTTOM = 56
const TUNE = GOOEY
/**
 * (Graphisual fork) At `quick`, a stretching surface (a select, a menu out of a toolbar) is back
 * in by this many seconds after it starts closing: the kit's quick close (QUICK.stretch.close)
 * where that is soon enough, else the same frames played faster. Owner's decision, 2026-12-11:
 * the menus start shrinking at once and are gone by 200 ms (a little under it here, for the last frame).
 */
const QUICK_CLOSE_BY = 0.18
/**
 * (Graphisual fork) At `quick`, a surface that stretches or grows out of a control closes back into
 * the key that opened it, as iOS menus do (owner's decision, 2026-12-18, in place of the rewind
 * above): its glass goes from the surface's box to the key's on one curve (`homeEase`) in this many
 * seconds from the frame after the close, and its words are gone in HOME_WORDS (by the third frame),
 * before the glass's edge reaches them. A stretching surface comes out of a whole bar of keys: it closes into
 * the key it came out of (`keyEl`), not into the bar's middle; a growing one into its own control.
 */
const HOME_CLOSE = 0.17
const HOME_WORDS = 0.04
/** (Graphisual fork) How far (0–1) a close into the key has gone, `f` of its time: slow while the words go, then quick, and slowing as it lands. */
const homeEase = (f: number) => (f < 0.5 ? 4 * f * f * f : 1 - (2 - 2 * f) ** 3 / 2)
/** (Graphisual fork) Its pace there (d/df), for the speed a reopening carries on with. */
const homeSlope = (f: number) => (f < 0.5 ? 12 * f * f : 3 * (2 - 2 * f) ** 2)
const ITEMS =':is([role=option],[role=menuitem],[data-glass-item])'
/** (Graphisual fork) What arrives in the queue as the surface opens: the items, and the rows of content that is no item. */
const QUEUED = ':is([role=option],[role=menuitem],[data-glass-item],[data-glass-row])'
/** What lights the surface where it is pressed: the items, and anything marked `data-glass-pick` (a popover's Close). */
const PICKS = ':is([role=option],[role=menuitem],[data-glass-item],[data-glass-pick])'
const LIST = ':is([role=listbox],[role=menu],[data-glass-list])'
/** Closing, a stretching surface's list is gone this long (seconds) after the close begins, ahead of the glass. */
const LIST_OUT = 0.07
/** What a morphing surface writes on its content for the list: where it is, how large, its cut and its focus. */
/**
 * What a surface writes on its list, on every frame of its motion: where it is, how large, its
 * cut, its focus and its light. Written on the list itself and registered as not inherited
 * (CSS below), so a frame restyles the list alone, not every item and label inside it.
 */
const RIDE = ['--glass-ride-x', '--glass-ride-y', '--glass-zoom', '--glass-clip', '--glass-soft']
// (Graphisual fork) What the control carries for its label (the sag, the throw, the squash, the
// light and the label's going): read by the host's own children only, and written on each of them
// (`carry`). Not inherited, so a write restyles those children and not the whole of a toolbar
// beneath. (Not written once on the host and taken by the children with `inherit`: WebKit does not
// restyle a child that inherits a value the parent does not pass down when only that value changes.)
// (Graphisual fork) The sag, the throw and the squash now go on each child as its own `translate`
// and `scale` (`carry`): their three names stay here for the CSS below, at rest, and are cleared
// from children that still carry them.
const CARRIED = ['--glass-sway-y', '--glass-sway-sx', '--glass-sway-sy', '--glass-label', '--glass-label-blur', '--glass-lit']
/** (Graphisual fork) How far (CSS px) the sway must have moved some point of a host's children before it is written again (see `carry`). */
const SWAY_STEP = 0.05
/** (Graphisual fork) How far (CSS px) a surface may grow while open (a row ticked in, a fuller tab) on the canvas it has (`room` in engine.ts). */
const ROOM = 120
/** (Graphisual fork) A host's children that do not sway with it (liquid.css): a popup or a card written inside it. */
const UNSWAYED = ':is([data-glass-popup],[data-glass-card])'
/** (Graphisual fork) A control whose surface is open. */
const OPENED = '[aria-expanded=true]'
/** The bridge forms fast; once the thread has broken, what is left of the tension lets go at once. */
const ATTACH = { omega: 28, zeta: 1 }
const LET_GO = { omega: 16, zeta: 1 }
/** How far through the opening the near edge has crossed the gap, and the list shows. */
const NEAR_EDGE = 0.3
/** Closed, the control answers the pointer as GlassButton does (GlassLayer's own values). */
const PRESS_SCALE = 1.08
const HOVER_SCALE = 1.04
const HOVER_GROW = 0.08
const MAX_GROW_PX = 6
/** Once the popup is back inside it, the control swells as if hovered for this long (seconds), then lets go. */
const SETTLE = 0.16
/**
 * (Graphisual fork) A spring of the swell with less left of its swing than this moves the glass (in
 * device pixels: a tenth of one) is at rest (see `rests`). The kit's own rest (in `stepSpring`)
 * came half a second later on a hover's bounce, every frame of it drawn and none of it seen.
 */
const REST_PX = 0.1
/**
 * (Graphisual fork) The same for the neck's jolt (device pixels: a quarter of one). As a menu opens
 * out of the bar, the jolt squeezes the control by up to about a pixel and eases it back over
 * seconds; its last 0.6 s or so moved it by less than a quarter of a pixel, every frame drawn. Owner
 * decision (2026-12-19): it stops once what is left is under a quarter of a pixel.
 */
const JOLT_REST_PX = 0.25
/**
 * (Graphisual fork) Puts a spring at its target once all that is left of its swing moves the glass
 * by less than `limit` device px (REST_PX unless given; `px`: CSS px one unit of the spring moves
 * it; `slack`: units the spring may be off by as drawn, such as a rounding). The swing left is
 * bounded from where the spring is and how fast it goes.
 */
const rests = (s: Spring, target: number, { omega, zeta }: { omega: number; zeta: number }, px: () => number, limit = REST_PX, slack = 0) => {
  const d = s.x - target
  // (Its way from here: e^(-zeta omega t) times d cos + (b / wd) sin, with b = v + zeta omega d, and
  // |sin(wd t) / wd| at most 1 / wd and at most t.)
  const z = Math.min(zeta, 1)
  const wd = omega * Math.sqrt(1 - z * z)
  const reach = Math.min(wd > 0 ? 1 / wd : Infinity, 1 / (z * omega * Math.E))
  const left = Math.abs(d) + slack + Math.abs(s.v + z * omega * d) * reach
  if (left * px() * (window.devicePixelRatio || 1) >= limit) return false
  s.x = target
  s.v = 0
  return true
}
/** A morphing control lights up as it takes its surface back: this much of a press, at its middle. */
const SETTLE_GLOW = 0.7
/** What a morphing popup's light does to the content on it: how much it brightens it (× the light there), and the soft white bloom it leaves around it (px, alpha). */
const CONTENT_GLOW = { lift: 0.55, bloom: 7, alpha: 0.65 }
/** Each letter of it: how long it takes (seconds), how long after the one before it starts, how soft it starts (CSS px). */
const LETTER = { duration: 0.4, gap: 0.01, blur: 10 }
/** A morphing surface's content follows each side of the glass, at most this much (×) off its even size: past it, text would look stretched. */
const MAX_STRETCH = 1.06
/**
 * The content's blur ends at this many device px instead of thinning to nothing: under about one and
 * a half, WebKit (iOS Safari) draws the clipped list with a magenta line down its side.
 */
const SOFT_MIN = 2
/** The content's blur (`soft`, CSS px) as a filter, or none once it is under SOFT_MIN. */
const softBlur = (soft: number, digits: number) => (soft * (window.devicePixelRatio || 1) >= SOFT_MIN ? `blur(${soft.toFixed(digits)}px)` : '')

/**
 * How much (0–1) a box `ox, oy` off the glass's middle, `w × h` half its size, must shrink to lie
 * inside the rounded glass `g` (half sizes `hx, hy`, corner radius `r`).
 */
function fitIn(g: { hx: number; hy: number; r: number }, ox: number, oy: number, w: number, h: number) {
  const r = Math.min(g.r, g.hx, g.hy)
  const inside = (k: number) => {
    const dx = Math.abs(ox * k) + w * k
    const dy = Math.abs(oy * k) + h * k
    if (dx > g.hx + 0.5 || dy > g.hy + 0.5) return false
    const qx = dx - (g.hx - r)
    const qy = dy - (g.hy - r)
    return qx <= 0 || qy <= 0 || qx * qx + qy * qy <= (r + 0.5) * (r + 0.5)
  }
  if (inside(1)) return 1
  let lo = 0.2
  let hi = 1
  for (let i = 0; i < 12; i++) {
    const mid = (lo + hi) / 2
    if (inside(mid)) lo = mid
    else hi = mid
  }
  return lo
}

const CSS = `
${TEMPO_CSS}
${[...RIDE, '--glass-list-lit', '--glass-in', '--glass-list-out', ...CARRIED, '--glass-cut'].map((name) => `@property ${name}{syntax:'*';inherits:false}`).join('\n')}
[data-glass-popup]{isolation:isolate;overflow:visible!important;background:transparent}
/* (Graphisual fork) A surface that changes size while open is cut to the size the page shows (lane/size-hold.ts). */
[data-glass-popup]:not([data-glass-off]){clip-path:var(--glass-cut,none)}
/* (Graphisual fork) And where its old glass, bigger, is cut to its new size until the new glass shows, the rim the cut took off is drawn on the cut edge (--glass-cut-rim: its sides). */
[data-glass-popup]:not([data-glass-off])::after{content:'';position:absolute;inset:0;z-index:-1;border-radius:inherit;pointer-events:none;border-color:rgb(0 0 0 / .1);border-style:var(--glass-cut-rim-on,none);border-width:var(--glass-cut-rim,0)}
[data-glass-popup][data-glass-tone=dark]:not([data-glass-off])::after{border-color:rgb(255 255 255 / .25)}
[data-glass-popup][data-glass-off]{background:rgb(255 255 255 / .86);border:1px solid rgb(0 0 0 / .1);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px)}
:is(.dark,[data-theme=dark]) [data-glass-popup][data-glass-off]{background:rgb(23 23 23 / .86);border-color:rgb(255 255 255 / .14)}
[data-glass-popup]:not([data-glass-off]) :is([role=listbox],[role=menu],[data-glass-list]){opacity:var(--glass-list-out,var(--glass-out,0))}
[data-glass-popup]:not([data-glass-off]) :is([role=option],[role=menuitem],[data-glass-item],[data-glass-row]){--glass-in:clamp(0,calc((var(--glass-items,0) - var(--glass-i,0) * var(--glass-gap)) / var(--glass-fade)),1);opacity:calc(var(--glass-base,1) * var(--glass-in));translate:0 calc((1 - var(--glass-in)) * 6px)}
[data-glass-popup] :is([role=option],[role=menuitem],[data-glass-item])[data-disabled]{--glass-base:.4}
[data-glass-popup][data-glass-arriving] :is([role=listbox],[role=menu],[data-glass-list]){overflow:hidden}
[data-glass-popup][data-glass-off] :is([role=listbox],[role=menu],[data-glass-list]){transition:opacity .16s ease}
[data-glass-popup][data-glass-off]:is([data-starting-style],[data-ending-style]) :is([role=listbox],[role=menu],[data-glass-list]){opacity:0}
[data-glass-anchor]>:not(canvas){translate:0 var(--glass-sway-y,0px);scale:var(--glass-sway-sx,1) var(--glass-sway-sy,1);filter:var(--glass-lit,none)}
[data-glass-popup]:not([data-glass-off]) :is([role=listbox],[role=menu],[data-glass-list]){translate:var(--glass-ride-x,0px) var(--glass-ride-y,0px);scale:var(--glass-zoom,1);clip-path:var(--glass-clip,none);filter:var(--glass-list-lit,) var(--glass-soft,)}
[data-glass-anchor][data-glass-morphing]>:not(canvas){filter:var(--glass-lit,) blur(var(--glass-label-blur,0px)) opacity(var(--glass-label,1))}
[data-glass-hold]{position:absolute;width:0;height:0;opacity:1;pointer-events:none}
[data-glass-card-shadow]{position:absolute;inset:0;z-index:-2;border-radius:inherit;pointer-events:none;opacity:0;box-shadow:0 20px 48px oklch(0 0 0 / .105),0 3px 10px oklch(0 0 0 / .045)}
[data-glass-popup][data-glass-tone=dark]>[data-glass-card-shadow]{box-shadow:0 22px 55px oklch(0 0 0 / .34)}
[data-glass-popup][data-glass-off]>[data-glass-card-shadow]{opacity:1!important}
[data-glass-anchor][data-glass-label=in] :is([data-glass-char],svg){animation:glass-char var(--glass-letter-time,${LETTER.duration}s) var(--glass-letter-ease,ease-out) both;animation-delay:calc(var(--glass-at,0s) + var(--glass-c,0) * ${LETTER.gap}s)}
[data-glass-anchor][data-glass-morphing] :is([data-glass-char],svg){opacity:0}
@keyframes glass-char{from{opacity:0;filter:blur(${LETTER.blur}px) brightness(0)}to{opacity:1;filter:blur(0) brightness(1)}}
@keyframes glass-char-fade{from{opacity:0}}
@keyframes glass-hold{to{opacity:0}}
[data-glass-popup]:not([data-glass-off])[data-ending-style]>[data-glass-hold]{animation:glass-hold 60s linear forwards}
@media (prefers-reduced-motion:reduce){
[data-glass-anchor]:not([data-glass-label=in]) :is([data-glass-char],svg){opacity:1!important;animation:none!important}
[data-glass-anchor][data-glass-label=in] :is([data-glass-char],svg){animation:glass-char-fade .15s ease-out both!important}
[data-glass-popup]:not([data-glass-off])[data-ending-style]>[data-glass-hold]{animation:none}
}
`

type Box = { L: number; T: number; W: number; H: number }
type Page = {
  canvas: HTMLCanvasElement
  ctx: CanvasRenderingContext2D | null
  key: string
  at: number
  stale: boolean
  fill: string
  // Where the glass and the page were when the picture was taken, and what the walk found:
  // elements pinned to the viewport, and whether everything else scrolls as one piece.
  size: string
  left: number
  top: number
  sx: number
  sy: number
  pinned: Element[]
  rigid: boolean
  /** A scroll of the page asked for the frame being drawn, and the timer of the picture taken once it has ended. */
  scrolled: boolean
  timer: number
  /** (Graphisual fork) Its glass's reading of the shared picture of the page, where there is one (`pageReader` in glass-layer.tsx). */
  reader: ReturnType<typeof pageReader> | null
}

const newPage = (): Page => ({ canvas: document.createElement('canvas'), ctx: null, key: '', at: 0, stale: true, fill: '', size: '', left: 0, top: 0, sx: 0, sy: 0, pinned: [], rigid: false, scrolled: false, timer: 0, reader: null })

/** The shared physics and shape of one popup: the anchor's canvas and the surface's both draw it. */
function createMorph(matchWidth: boolean, opening: GlassPopupOpening, from: GlassPopupFrom) {
  /** Its own tempo (the `tempo` prop), if it has one; else the page's (see GlassTempo in engine.ts). */
  let tempo: GlassTempo | undefined
  const quick = () => tempoOf(tempo) === 'quick'
  const morphs = opening === 'morph'
  /** `opening: 'grow'`: one shape, the control's outline growing into the surface's, on `open` alone. */
  const grows = opening === 'grow'
  /** Which way a morphing surface comes into place: 1 from above (the control is thrown down), -1 from below. */
  const way = from === 'bottom' ? -1 : 1
  let engine: GlassEngine | null = null
  let host: HTMLElement | null = null
  let content: HTMLElement | null = null
  let holdEl: HTMLElement | null = null
  let triggerView: GlassView | null = null
  let panelView: GlassView | null = null

  const open: Spring = { x: 0, v: 0 }
  const bridge: Spring = { x: 0, v: 0 }
  const recoil: Spring = { x: 0, v: 0 }
  // `opening: 'morph'`: the control becomes the surface. `open` is the side that grows the most,
  // `cross` the other one, and `calm` what follows without a bounce (corners, frost, focus).
  const cross: Spring = { x: 0, v: 0 }
  const calm: Spring = { x: 0, v: 0 }
  /** Seconds since a morphing control was pressed open: its surface comes out after the throw. */
  let waited = 0
  /** The surface's way into place: it comes down from above on a soft spring of its own (0 = still up, 1 = in place). */
  const drop: Spring = { x: 0, v: 0 }
  /** And seconds since it was asked to close: it may stay out a moment first. */
  let lingered = 0
  /**
   * A surface that grows or morphs is back in its control and has said so: its animations are
   * finished and its glass is read again once, on the frame it lands. Said again on every frame
   * it rests, it kept the engine's loop running for as long as the popup was on the page.
   */
  let landed = false
  // The control's own swell under the pointer, while the popup is shut.
  const swPress: Spring = { x: 0, v: 0 }
  const swX: Spring = { x: 0, v: 0 }
  const swY: Spring = { x: 0, v: 0 }
  const swScale: Spring = { x: 1, v: 0 }
  // The light a press lets in: how bright, how far it has spread, where it landed (from the
  // control's centre, px) and how long it still holds.
  const glow: Spring = { x: 0, v: 0 }
  const glowSpread: Spring = { x: 0, v: 0 }
  const glowAt = { x: 0, y: 0 }
  let glowHold = 0
  /** This light opens the surface: it grows with it. */
  let glowWide = false
  /** This light is a choice in the list: it stays around the choice and leaves with the surface. */
  let glowList = false
  /** A morphing control's label, once its surface is back in: '' as it is, 'in' coming back letter by letter. */
  let label: '' | 'in' = ''
  const setLabel = (next: typeof label) => {
    if (label === next) return
    label = next
    if (!host) return
    if (next) host.dataset.glassLabel = next
    else delete host.dataset.glassLabel
  }
  /** How small the control is, 0–1 (as the bridge reads it): which set of light values it takes. */
  let glowSmall = 0
  const smallness = (width: number, height: number) => 1 - smooth(2, 2.4, width / Math.max(height, 1))
  /** The light's values for this control: the wide set, the small set on a small one, a blend in between. A morphing control has its own pair. */
  const glowTune = (): typeof GLOW => {
    const wideSet = morphs ? MORPH_GLOW : GLOW
    const smallSet = morphs ? MORPH_GLOW_SMALL : GLOW_SMALL
    if (glowSmall <= 0) return wideSet
    if (glowSmall >= 1) return smallSet
    const mixed = { ...wideSet }
    for (const key of Object.keys(mixed) as (keyof typeof GLOW)[]) mixed[key] = lerp(wideSet[key], smallSet[key], glowSmall)
    return mixed
  }
  /** How many presses' worth of light is asked for: each adds to what is still lit (a choice in the list adds GLOW.select of one). */
  let glowLevel = 0
  let hovered = false
  let pressed = false
  /**
   * Opened or shut from the keyboard (Enter, Space, an arrow, Escape, a choice made with Enter),
   * the surface is there or gone at once, with no motion: a key is pressed many times a day and
   * motion would only make it feel slow. A pointer keeps the whole motion. `byKey` is whether the
   * last press anywhere was a key; `wasOpen` the state the popup was last seen in.
   */
  let byKey = false
  let wasOpen = false
  /** The swell that greets the popup's return: seconds of it left, and whether the popup was shut a frame ago. */
  let settle = 0
  let wasShut = true
  let moving = false
  let joined = false
  let wasJoined = false
  let pushed = false
  let snapped = false
  /** The opening as it played, frame by frame; and where a rewind of it has got to (seconds, or null). */
  let rec: { t: number; open: number; bridge: number; rc: number; reveal: number; snapped: boolean; cross: number; calm: number; drop: number }[] = []
  let recT = 0
  let rewind: number | null = null
  /** (Graphisual fork) How much faster than the kit's own pace the rewind plays (1: as the kit; see QUICK_CLOSE_BY). */
  let rewindPace = 1
  /**
   * (Graphisual fork) A close into the key (HOME_CLOSE): seconds since it began, and how far open the
   * surface was then. `homing`: a stretching surface's glass takes the way between the key and the
   * surface while it is on it (closing, or opened again from there), until it is open and still.
   * `homed`: it has landed in the key, and draws nothing more of itself until it opens again.
   */
  let home: { t: number; from: number } | null = null
  let homing = false
  let homed = false
  /** (Graphisual fork) The key the surface came out of: a key of a bar, or the control itself. */
  let keyEl: HTMLElement | null = null
  /**
   * (Graphisual fork) A stretching surface on its way into its key when its control's glass went (a
   * bar's glass, given to another key's popup as that one opens): the bar, which the surface's own
   * canvas then closes into alone.
   */
  let ghost: HTMLElement | null = null
  let panelDrawn = false
  let ready = false
  let dir = 1
  let surface: Rgb = [1, 1, 1]
  let tint: Rgb = [1, 1, 1]
  /** How much of the tint covers the control: Button's, or all of it on a control painted in its own colour. */
  let cover = TINT
  /** And how much covers the surface: the card's, or nearly all of it under a painted control, so the list keeps its colour. */
  let cardCover = CARD.tint
  /** The surface's own tint colour: Card's, or the control's on a control painted in its own colour. */
  let cardTint: Rgb = [1, 1, 1]
  /** (Graphisual fork) × the control's rim light: the theme's (`--glass-rim-light`), 1 without one. */
  let rimLight = 1
  /** (Graphisual fork) The theme's line inside the control's rim (`--glass-edge`), null without one. */
  let edgeLine: { color: Rgb; alpha: number; width: number } | null = null
  /** The glass reads as light (dark text on it, a black hairline) or dark. */
  let lightTone = true
  let panelRadius = 24

  const isOpen = () => !!content && content.hasAttribute('data-open') && !content.hasAttribute('data-ending-style')
  // The closing popup leaves the moment the glass is back inside the trigger.
  const release = () => holdEl?.getAnimations().forEach((a) => a.finish())
  // The list comes in once the panel is open, one option after another (`reveal` = seconds since
  // the first one started); closing fades them out together.
  let reveal = 0
  let out = 0
  let lastPlace = -1
  let placed = -1
  /** (Graphisual fork) Each option's place in the queue (--glass-i), and how far in it was last written to be. */
  let places = new WeakMap<HTMLElement, number>()
  const cameIn = new WeakMap<HTMLElement, string>()
  /** (Graphisual fork) The options whose fade and rise are written on them, part way in (see `stepItems`). */
  const midway = new WeakSet<HTMLElement>()
  /** (Graphisual fork) How far each list was last written to show (`--glass-list-out`). */
  const listOut = new WeakMap<HTMLElement, string>()
  const placeOf = (el: HTMLElement) => {
    let place = places.get(el)
    if (place === undefined) places.set(el, (place = parseFloat(el.style.getPropertyValue('--glass-i') || getComputedStyle(el).getPropertyValue('--glass-i')) || 0))
    return place
  }
  // (Graphisual fork) `goneIn`: how long the list takes to go while the surface closes (rewinding, LIST_OUT).
  const stepItems = (goal: number, dt: number, still: boolean, fixed?: number, goneIn = LIST_OUT) => {
    if (!content) return false
    if (grows) {
      // The whole list is in its place from the start: it shows as the glass opens over it, and goes as the glass closes.
      const follows = still ? goal : smooth(MENU.contentFrom, Math.max(MENU.contentTo, MENU.contentFrom + 0.01), clamp(open.x))
      // Closing, the content goes ahead of the glass, in MENU.closeFade seconds.
      // (Graphisual fork) At `quick`, in HOME_WORDS: gone before the glass's edge reaches them.
      out = !still && !goal ? Math.min(follows, Math.max(0, out - dt / Math.max(quick() ? HOME_WORDS : MENU.closeFade, 0.01))) : follows
      reveal = out > 0 ? 99 : 0
    } else if (morphs) {
      // The whole list is there from the start, inside the growing glass: it fades up as it comes into focus, not in a queue.
      const follows = still ? goal : smooth(0, Math.max(MORPH.contentFade, 0.01), clamp(calm.x))
      // (A soft close lets the content go ahead of the glass, in MORPH.closeFade seconds.)
      out = !still && !goal && MORPH.closeSoft > 0.5 ? Math.min(follows, Math.max(0, out - dt / Math.max(MORPH.closeFade, 0.01))) : follows
      reveal = out > 0 ? 99 : 0
    } else if (fixed !== undefined) {
      // Rewinding: the list is wherever it was at that moment of the opening, and fades ahead of the glass.
      reveal = fixed
      out = Math.max(0, out - dt / goneIn)
    } else if (still) {
      reveal = goal ? 99 : 0
      out = goal
    } else if (goal) {
      out = 1
      if (open.x > TUNE.itemsAt) reveal = Math.min(reveal + dt, 99)
    } else {
      out = Math.max(0, out - dt / LIST_OUT)
      if (!out) reveal = 0
    }
    // Written only when a value changes: each write restyles the whole list.
    const st = content.style
    const put = (name: string, value: string) => {
      if (st.getPropertyValue(name) !== value) st.setProperty(name, value)
    }
    const items = content.querySelectorAll<HTMLElement>(QUEUED)
    const count = items.length
    // The last place in the queue (--glass-i), read once per opening: past it the list is all
    // in, and the value stops changing. Every change of it restyles the whole list.
    if (reveal === 0) lastPlace = -1
    else if (lastPlace < 0 || count !== placed) {
      lastPlace = 0
      placed = count
      places = new WeakMap()
      for (const el of items) lastPlace = Math.max(lastPlace, placeOf(el))
    }
    const fade = Math.max(TUNE.itemsFade, 0.01)
    const end = Math.max(lastPlace, count) * TUNE.itemsGap + fade
    const queue = (lastPlace < 0 ? reveal : Math.min(reveal, end)).toFixed(3)
    // (Graphisual fork) While the options come in, each option is told how far in it is
    // (`--glass-in`, what the CSS below works out from the list's `--glass-items`), so a frame
    // restyles the options alone, not everything inside the list. The list's own value is written
    // at either end of the queue, for an option that comes later (a tab of the menu chosen).
    const at = parseFloat(queue)
    // (Graphisual fork) Gone, on its way out, the list hides its options: they are not each told
    // so as well (a restyle of every option, and of the whole list for `--glass-items`, on the frame
    // the list has just faded). They are put back at the start of the queue when it opens again.
    const hidden = !goal && out <= 0
    if (!hidden) {
      for (const el of items) {
        const value = at <= 0 ? '0' : clamp((at - placeOf(el) * TUNE.itemsGap) / fade, 0, 1).toFixed(4)
        if (cameIn.get(el) !== value) {
          cameIn.set(el, value)
          // (Graphisual fork) On its way in, an option's fade and rise are written on it as the
          // CSS below works them out from `--glass-in`: a change of `--glass-in` itself, a custom
          // property, restyled everything inside the option on every frame of it. Out or all in,
          // `--glass-in` is written (once), and the option's CSS takes over again.
          const between = value !== '0' && value !== '0.0000' && value !== '1.0000'
          if (between) {
            midway.add(el)
            writeStyle(el.style, 'opacity', `calc(var(--glass-base,1) * ${value})`, true)
            writeStyle(el.style, 'translate', `0 calc((1 - ${value}) * 6px)`, true)
            continue
          }
          writeStyle(el.style, '--glass-in', value)
          if (midway.delete(el)) {
            writeStyle(el.style, 'opacity', '', true)
            writeStyle(el.style, 'translate', '', true)
          }
        }
      }
      if (at <= 0 || (lastPlace >= 0 && at >= +end.toFixed(3))) put('--glass-items', queue)
    }
    // (Graphisual fork) How far the list shows (`--glass-list-out`), written on each list itself
    // and not inherited: a frame of a fade restyles the lists alone, not every option and label in
    // them. The surface's own `--glass-out` (inherited) is written once the list is all in, for a
    // list that comes later (a tab of the menu chosen), and is not written again as it goes.
    const shown = out.toFixed(3)
    for (const list of content.querySelectorAll<HTMLElement>(LIST)) {
      if (listOut.get(list) === shown) continue
      listOut.set(list, shown)
      writeStyle(list.style, '--glass-list-out', shown)
    }
    if (out >= 1) put('--glass-out', shown)
    put('--glass-gap', String(TUNE.itemsGap))
    put('--glass-fade', String(fade))
    const arriving = !morphs && !grows && (!!goal || fixed !== undefined) && reveal < count * TUNE.itemsGap + TUNE.itemsFade
    // Options rise into place: until they have, their offset must not count as scrollable overflow.
    if (arriving !== 'glassArriving' in content.dataset) {
      if (arriving) content.dataset.glassArriving = ''
      else delete content.dataset.glassArriving
    }
    return morphs || grows ? false : goal ? arriving : out > 0
  }
  // A style is written only when it changes: a write between two measurements makes the
  // browser lay the page out again, on every frame of an opening.
  const written = new WeakMap<HTMLElement, Record<string, string>>()
  const write = (el: HTMLElement, name: string, value: string) => {
    let last = written.get(el)
    if (!last) written.set(el, (last = {}))
    if (last[name] === value) return
    last[name] = value
    el.style.setProperty(name, value)
  }
  let listEl: HTMLElement | null = null
  const listOf = () => (listEl?.isConnected && content?.contains(listEl) ? listEl : (listEl = content?.querySelector<HTMLElement>(LIST) ?? null))
  const panelRect = () => {
    const c = content?.getBoundingClientRect()
    return c && c.width > 2 && c.height > 2 ? c : null
  }
  /**
   * The reaction: a morphing surface has just gone back in, and its way in carries the control on.
   * The same throw as the opening's, the other way: along the surface's return, or up from the middle.
   */
  let rebounding = false
  const rebound = () => {
    // (A soft close ends quietly: the control is not thrown.)
    if (!morphs || !host || MORPH.closeSoft > 0.5) return
    const c = panelRect()
    const a = host.getBoundingClientRect()
    const from = c ? c.top + c.height / 2 - (a.top + a.height / 2) : 0
    recoil.x = 0
    recoil.v = ((from < -4 ? 1 : -1) * MORPH.kick * MORPH.closeKick) / Math.max(MORPH.weight, 0.1)
    rebounding = recoil.v !== 0
  }
  /** A stretching surface's jolt dying out: whether it still moves. (Graphisual fork: out of `advance`, unchanged, for `stepHome` too.) */
  const settleRecoil = (dt: number) => {
    const weight = Math.max(TUNE.weight, 0.1)
    const recoiling = { omega: TUNE.recoilSpeed / Math.sqrt(weight), zeta: Math.min(TUNE.recoilDamping, 0.999) }
    let m3 = stepSpring(recoil, 0, recoiling, dt)
    // The jolt dies out slowly: for its last seconds it moves the glass by less than a
    // fiftieth of a pixel. That is rest, and the loop may stop.
    if (m3 && Math.abs(recoil.x) < 0.006 && Math.abs(recoil.v) < 0.02) {
      recoil.x = recoil.v = 0
      m3 = false
    }
    // (Graphisual fork) Or once what is left of it moves nothing by JOLT_REST_PX: one unit squashes
    // the control by 3.2 px across and 2 px down (its corners the most), throws it by its jolt and
    // the panel by its own (see `measure`); it is drawn to the nearest 1/128 of a unit. The keys'
    // sway is written in steps (SWAY_STEP), so it waits too until what was last written on them
    // is that close to rest: glass and keys land together, each by less than JOLT_REST_PX.
    if (m3 && swayLeft() * (window.devicePixelRatio || 1) < JOLT_REST_PX && rests(recoil, 0, recoiling, () => Math.hypot(3.2, 2 + Math.abs(TUNE.triggerJolt)) + Math.abs(TUNE.panelJolt), JOLT_REST_PX, 1 / 256)) m3 = false
    return m3
  }
  /** (Graphisual fork) How far the options had come in when the surface began to close into its key. */
  let homeReveal = 0
  /**
   * (Graphisual fork) One frame of a stretching surface's way into its key (HOME_CLOSE): whether
   * anything still moves. Its list goes first (HOME_WORDS); landed, it leaves the page.
   */
  const stepHome = (dt: number) => {
    if (!home) return false
    home.t += dt
    const f = clamp(home.t / HOME_CLOSE)
    // (The bar's jolt dies out as it would have, at the close's own pace.)
    if (host) settleRecoil(dt * QUICK.stretch.close)
    if (f < 1) {
      open.x = home.from * (1 - homeEase(f))
      open.v = (-home.from * homeSlope(f)) / HOME_CLOSE
      stepItems(0, dt, false, homeReveal, HOME_WORDS)
      return true
    }
    home = null
    homing = false
    homed = true
    // Everything at rest, as when the opening played backwards ends: the next opening starts as any other.
    rec = []
    open.x = open.v = cross.x = cross.v = calm.x = calm.v = drop.x = drop.v = bridge.x = bridge.v = recoil.x = recoil.v = 0
    pushed = snapped = wasJoined = false
    stepItems(0, dt, true)
    release()
    dirty()
    return false
  }
  const dirty = () => {
    if (triggerView) triggerView.dirty = true
    if (panelView) panelView.dirty = true
    engine?.wake()
  }

  /**
   * Light at this point (viewport px), or at the control's centre. `gain` dims it; a point in the
   * list is not held to the control's box, and its light stays around it. `wide`: the press that
   * opens the surface, whose light grows with the surface until it covers it. Any other press on
   * the control (the one that closes the surface) lights the control alone.
   */
  const light = (x?: number, y?: number, gain = 1, inList = false, wide = !inList && !isOpen()) => {
    if (!GLOW_ON) return // (Graphisual fork) No glow: see GLOW_ON in engine.ts.
    // The rule (see GLOW in engine.ts): this light is a button's, so it is the control's. The
    // surface that opens is a surface, lit by the engine's own light (LIGHT) where it is pressed.
    // A choice in a list lights the list around itself (GLOW.select): a list that stretches or
    // morphs out does it here, where that light can leave with the surface; a growing one
    // (a menu) leaves it to the engine, as every other surface does.
    if (!host || (grows && inList)) return
    // A growing surface takes no more of this light than the press: it stays at its point and
    // fades, without widening with the surface.
    if (grows) wide = false
    const r = host.getBoundingClientRect()
    // A light that is still bright keeps spreading from where it is: only a fresh one starts small.
    if (glow.x < 0.08) glowSpread.x = glowSpread.v = 0
    // A press on the control stays in its box; a choice in the list lands where it is.
    const reach = inList ? Infinity : 0.5
    glowAt.x = x === undefined ? 0 : clamp(x - (r.left + r.width / 2), -r.width * reach, r.width * reach)
    glowAt.y = y === undefined ? 0 : clamp(y - (r.top + r.height / 2), -r.height * reach, r.height * reach)
    glowSmall = smallness(host.offsetWidth, host.offsetHeight)
    const tune = glowTune()
    glowLevel = Math.min(Math.max(glow.x, 0) + gain * (inList ? tune.select : 1), tune.stack)
    glowWide = wide
    glowList = inList
    glowHold = tune.hold
  }
  const stepGlow = (dt: number) => {
    // The light that opens the surface is a flash: it lets go once the surface is part of the
    // way out, however long the press is held, and fades faster than a press on its own.
    const opening = glowWide && isOpen()
    const tune = glowTune()
    const on = opening ? open.x < tune.coverUntil : pressed || triggerView?.held === true || glowHold > 0
    glowHold = Math.max(0, glowHold - dt)
    const a = stepSpring(glow, on ? glowLevel : 0, { omega: on ? tune.riseSpeed : opening ? tune.coverFadeSpeed : tune.fadeSpeed, zeta: 1 }, dt)
    const b = stepSpring(glowSpread, on || glow.x > 0.004 ? 1 : 0, { omega: tune.spreadSpeed, zeta: 1 }, dt)
    // A press held still changes nothing: the loop rests until the hold runs out or the press ends.
    return glowHold > 0 || a || (b && glow.x > 0.004)
  }

  const maxScale = () => 1 + (2 * MAX_GROW_PX) / Math.max(host?.offsetWidth ?? 1, 1)
  /** Hover swells the control and press grows it, as GlassLayer does; an open popup holds it still. */
  const stepSwell = (dt: number, still: boolean) => {
    if (!host) return false
    const shut = !isOpen() && open.x < 0.004
    if (still) {
      swPress.x = swX.x = swY.x = swPress.v = swX.v = swY.v = swScale.v = 0
      swScale.x = 1
      glow.x = glow.v = glowSpread.x = glowSpread.v = glowHold = 0
      if (triggerView) triggerView.grow = 1
      settle = 0
      wasShut = shut
      setLabel('')
      return false
    }
    // The popup has just gone back in: the control takes it like a hover, and lets go again.
    // (Not after a soft close, which lands slowing down and ends still.)
    if (shut && !wasShut) {
      // A menu its control grew into takes it the same way, the moment the glass is a button again.
      if (!(morphs && MORPH.closeSoft > 0.5)) settle = SETTLE
      // A morphing control lights up with that swell. A press still lit is topped up, never added to.
      // (Not after a soft close, which ends without a light.)
      if (morphs && MORPH.closeSoft <= 0.5 && glow.x < SETTLE_GLOW) light(undefined, undefined, SETTLE_GLOW - Math.max(glow.x, 0), false, false)
      // A label that comes back letter by letter (GlassPopupText) does so at that moment, at once.
      if (morphs) setLabel('in')
    }
    if (!shut) setLabel('')
    wasShut = shut
    const greeting = settle > 0
    settle = Math.max(0, settle - dt)
    const hov = (hovered || greeting) && shut ? 1 : 0
    // Shut, the control is a button: a pointer that holds it pulls it (PULL in engine.ts), and
    // keeps it pressed outside it too. Open, its glass is the surface's, and stays where it is.
    if (triggerView) triggerView.pull = shut
    const down = (pressed || triggerView?.held === true) && shut
    const target = down ? Math.min(PRESS_SCALE, maxScale()) : hov ? Math.min(HOVER_SCALE, maxScale()) : 1
    // (Graphisual fork) The swell at the page's tempo (QUICK_PACE.swell).
    const press = paced(SPRINGS.press, QUICK_PACE.swell)
    const hoverX = paced(SPRINGS.hoverX, QUICK_PACE.swell)
    const hoverY = paced(SPRINGS.hoverY, QUICK_PACE.swell)
    // (Graphisual fork) How far one unit of each moves the glass's edge (CSS px; see `measure`), for `rests`.
    const el = host
    const half = () => Math.max(el.offsetWidth, el.offsetHeight) / 2
    const grow = () => el.offsetHeight * HOVER_GROW
    const a = stepSpring(swPress, down ? 1 : 0, press, dt) && !rests(swPress, down ? 1 : 0, press, () => (Math.min(PRESS_SCALE, maxScale()) - 1) * half())
    const b = stepSpring(swX, hov, hoverX, dt) && !rests(swX, hov, hoverX, grow)
    const c = stepSpring(swY, hov, hoverY, dt) && !rests(swY, hov, hoverY, grow)
    const d = stepSpring(swScale, target, press, dt) && !rests(swScale, target, press, half)
    // The engine writes the host's scale: this, times the stretch of a pull.
    if (triggerView) triggerView.grow = swScale.x
    const e = stepGlow(dt)
    return a || b || c || d || e || greeting
  }

  /** The surface's glass, whichever way it comes out: Card's tint, frost, colour and bend, and the hairline at its edge. */
  const surfaceGlass = () => ({
    frost: cardCover,
    blur: CARD.blur,
    bendCurve: CARD.bendCurve,
    bendDepth: CARD.bendDepth,
    borderAlpha: lightTone ? LINE.alpha : LINE.darkAlpha,
    borderWidth: LINE.width,
    color: cardTint,
    saturation: CARD.saturation,
    borderShade: lightTone ? 0 : 1,
  })

  /** (Graphisual fork) The key that opened the surface: the control itself, or the key of the bar whose popup this is. */
  const findKey = () => {
    if (!host) return null
    const id = content?.id
    const named = id ? `[aria-controls="${globalThis.CSS.escape(id)}"]` : null
    if (host.matches(OPENED) || (named && host.matches(named))) return host
    return (named ? host.querySelector<HTMLElement>(named) : null) ?? host.querySelector<HTMLElement>(OPENED)
  }
  /** (Graphisual fork) The key as it lies now (see `keyEl`), or the whole control `a` when it has none. */
  const keyBox = (a: DOMRect) => {
    const bar = host ?? ghost
    const k = keyEl?.isConnected && bar?.contains(keyEl) ? keyEl.getBoundingClientRect() : null
    return k && k.width >= 1 && k.height >= 1 ? k : a
  }
  /** Everything both canvases need, in viewport px. */
  const measure = () => {
    // (Graphisual fork) Or the bar a surface closes into alone (`ghost`), as it is.
    const el = host ?? ghost
    if (!el) return null
    // The control itself is scaled while it swells: measure it unscaled. Its canvas undoes that
    // scale (see the trigger's lens), so both canvases draw in the page's own space.
    // A pull moves the control (its box comes with it) and stretches it: the stretch is undone on
    // the canvas with the swell, and drawn here instead, so the glass is still a pill, as long
    // and as thin as the pull makes it, bending what really lies behind it.
    const r = el.getBoundingClientRect()
    const sc = host ? Math.max(0.5, Number(swScale.x.toFixed(4))) : 1
    const stretch = { x: triggerView?.pulled?.sx ?? 1, y: triggerView?.pulled?.sy ?? 1 }
    const a = sc === 1 && stretch.x === 1 && stretch.y === 1 ? r : new DOMRect(r.left + (r.width - el.offsetWidth) / 2, r.top + (r.height - el.offsetHeight) / 2, el.offsetWidth, el.offsetHeight)
    if (a.width < 2 || a.height < 2) return null
    glowSmall = smallness(a.width, a.height)
    const sk = lerp(1, Math.min(PRESS_SCALE, maxScale()), clamp(swPress.x, -0.12, 1.15))
    const grow = a.height * HOVER_GROW
    const c = panelRect()
    const b = clamp(bridge.x, 0, 1.1)
    // The jolt in steps of 1/128 (a fortieth of a pixel on the glass): its long, slow tail
    // gives the same frame many times over, and the engine draws a frame once.
    const thrown = Math.round(recoil.x * 128) / 128
    // (A morphing control is thrown as a whole, below: it is not squeezed.)
    const rc = morphs ? 0 : thrown
    if (c) dir = c.top < a.top ? -1 : 1
    // The trigger: it sags towards the panel while they hold on, and jolts away when they part.
    // The pull on it grows as the panel comes out and eases off as it goes back in, so the
    // trigger is already at rest when the popup leaves.
    const hold = c ? b * smooth(0, 0.6, clamp(open.x)) : 0
    const body = {
      cx: a.left + a.width / 2,
      // (A morphing control is thrown down by its own weight at the press, before its surface comes out.)
      cy: a.top + a.height / 2 + dir * (TUNE.triggerSag * hold - TUNE.triggerJolt * rc) + (morphs ? way * MORPH.throw * thrown : 0),
      hx: ((a.width / 2) * sk + grow * swX.x) * stretch.x - 1.5 * hold + 3.2 * rc,
      hy: ((a.height / 2) * sk + grow * swY.x) * stretch.y + hold - 2 * rc,
    }
    let blob: GlassLens['blob']
    /** How far the surface sticks out of the control, 0–1: its shadow comes with it. */
    let out = 0
    joined = false
    /** (Graphisual fork) On its way into its key, the surface draws alone while it lies apart from the bar. */
    let apart = false
    if (c && !morphs && !grows && homing) {
      // (Graphisual fork) On its way into its key (see HOME_CLOSE), or out of it again: the surface's
      // box and the key's, `open` of the way from one to the other, its corners from the key's
      // (round) to its own. No neck and no jolt: it goes into the key, and lies in the bar at the end.
      const k = keyBox(a)
      const p = clamp(open.x, -0.04, 1.08)
      const left = lerp(k.left, c.left, p)
      const right = lerp(k.right, c.right, p)
      const top = lerp(k.top, c.top, p)
      const bottom = lerp(k.bottom, c.bottom, p)
      const hx = Math.max((right - left) / 2, 0.5)
      const hy = Math.max((bottom - top) / 2, 0.5)
      const edge = dir < 0 ? a.top : a.bottom
      // How far its far side is out of the bar (its shadow comes with it), and its near side.
      out = smooth(0, 48, dir * ((dir < 0 ? top : bottom) - edge))
      apart = dir * ((dir < 0 ? bottom : top) - edge) > 0.5 || !host
      blob = {
        x: (left + right) / 2 - body.cx,
        y: (top + bottom) / 2 - body.cy,
        hx,
        hy,
        r: Math.min(lerp(Math.min(k.width, k.height) / 2, panelRadius, clamp(p)), hx, hy),
        k: 0.05,
        material: surfaceGlass(),
      }
    } else if (c && !morphs && !grows && !(homed && !isOpen())) {
      const y = clamp(open.x, -0.04, 1.08)
      const t = clamp(y)
      const edge = dir < 0 ? a.top : a.bottom
      const panelNear = dir < 0 ? c.bottom : c.top
      const panelFar = dir < 0 ? c.top : c.bottom
      // The panel starts inside the trigger. Its near edge crosses the gap first and leans back
      // towards the trigger while the bridge holds; a jolt throws it the other way.
      // (A panel still inside the trigger has nowhere to be thrown.)
      const jolt = dir * TUNE.panelJolt * rc * smooth(0, 0.35, t)
      const near = lerp(edge - dir * 6, panelNear - dir * TUNE.neckPull * b, smooth(0, NEAR_EDGE, t)) + jolt
      const far = lerp(edge - dir, panelFar, y) + jolt * 0.5
      const hx = lerp(a.width * 0.3, c.width / 2, y) * (1 - 0.012 * rc)
      const hy = Math.max(Math.abs(far - near) / 2, 0.5)
      out = smooth(0, 48, dir * (far - edge))
      // The softness follows how far the panel sticks out: at full strength a panel still inside
      // the trigger would swell it, and with none the two bodies would meet in a visible crease.
      // How small the control is: 1 for a single icon or about five letters (up to twice as wide
      // as it is tall), 0 from 2.4 times as wide (seven letters).
      const small = 1 - smooth(2, 2.4, a.width / a.height)
      const k = Math.max(lerp(TUNE.neckSoftness, TUNE.smallNeckSoftness, small) * b * smooth(0, 90, dir * (far - edge)), 0.05)
      // Two facing edges stay bridged while the softness is over twice the gap between them.
      joined = k > 2 * Math.max(dir * (near - (body.cy + dir * body.hy)), 0)
      blob = {
        x: lerp(body.cx, c.left + c.width / 2, t) - body.cx,
        y: (near + far) / 2 - body.cy,
        hx,
        hy,
        // Still attached, the panel is rounder: surface tension lets go as the neck does.
        r: Math.min(lerp(panelRadius, panelRadius * 1.8, b), hx, hy),
        k,
        // The bridge spans the whole trigger at first and gathers into a neck at its middle. On a
        // small control a neck that narrow would stand out as a ridge: there it is no thinner
        // than the control's height allows, and the softness fades towards its far edge.
        neck: { x: 0, w: Math.max(a.width * lerp(0.2, 0.6, clamp(b)), small * a.height * lerp(TUNE.smallNeck, TUNE.smallNeckWide, clamp(b))) },
        fade: { amount: clamp(TUNE.smallEdgeFade) * small, reach: TUNE.smallEdgeReach },
        // One surface from start to finish: the card's glass, melted into the control's at the neck.
        material: surfaceGlass(),
      }
    }
    // `opening: 'morph'`: the same two glasses, the surface coming out over the control itself. It
    // grows from the control's box to its own, in the card's glass from the first frame, while the
    // control under it keeps Button's glass until it gives way (`card`, below).
    let morph: { cx: number; cy: number; hx: number; hy: number; r: number; zoomX: number; zoomY: number; list: Box | null } | undefined
    if (c && morphs && content) {
      // The side that has further to go leads, on `open`; the other follows on `cross`.
      const tall = Math.abs(c.height - a.height) >= Math.abs(c.width - a.width)
      const lead = open.x
      const follow = cross.x
      // Thinner across while the first side is ahead, wider once the other has passed it.
      const lean = clamp(1 - MORPH.pinch * (lead - follow), 0.5, 1.3)
      // It starts round, in the control's middle (MORPH.seed: 0 = a circle as tall as the control, 1 = the control's own box).
      const hx = Math.max(lerp(lerp(Math.min(body.hx, body.hy), body.hx, clamp(MORPH.seed)), c.width / 2, tall ? follow : lead) * (tall ? lean : 1), 1)
      const hy = Math.max(lerp(body.hy, c.height / 2, tall ? lead : follow) * (tall ? 1 : lean), 1)
      const cx = lerp(body.cx, c.left + c.width / 2, tall ? follow : lead)
      // It comes out of the control where the throw has taken it, and opens towards its own middle.
      // As it grows it is carried MORPH.drop px above its place (below it, coming from below), and comes into it on a soft spring of its own.
      const cy = lerp(body.cy, c.top + c.height / 2, tall ? lead : follow) - way * MORPH.drop * (clamp(lead) - Math.min(drop.x, clamp(lead)))
      // Round all the way while it grows; the surface's own corners as it settles.
      const r = Math.min(lerp(Math.min(hx, hy), panelRadius, smooth(Math.min(MORPH.cornersFrom, 0.99), 1, clamp(calm.x))), hx, hy)
      const list = listOf()
      // How far the surface sticks out of the control, as the stretch counts it: its shadow comes with it.
      out = smooth(0, 48, 2 * Math.max(hx - body.hx, hy - body.hy))
      // Two shapes laid over each other, with a clean edge where they meet; gooey only if asked for.
      blob = { x: cx - body.cx, y: cy - body.cy, hx, hy, r, k: MORPH.gooey > 0.5 ? Math.max(MORPH.softness, 0.05) : 0.05, material: surfaceGlass() }
      const fx = hx / (c.width / 2)
      const fy = hy / (c.height / 2)
      const even = Math.sqrt(fx * fy)
      morph = {
        cx,
        cy,
        hx,
        hy,
        r,
        // The content is as large as the glass is far along (MORPH.zoom of that: 0 keeps it full size),
        // side by side: it takes the swing of each, as far as its text can stretch without showing it.
        zoomX: lerp(1, clamp(even * clamp(fx / even, 1 / MAX_STRETCH, MAX_STRETCH), 0.1, 1.5), clamp(MORPH.zoom)),
        zoomY: lerp(1, clamp(even * clamp(fy / even, 1 / MAX_STRETCH, MAX_STRETCH), 0.1, 1.5), clamp(MORPH.zoom)),
        list: list && { L: c.left + content.clientLeft + list.offsetLeft, T: c.top + content.clientTop + list.offsetTop, W: list.offsetWidth, H: list.offsetHeight },
      }
    }
    // `opening: 'grow'`: one shape. The control's outline (as it is right now, swollen under the
    // pointer or not) grows into the surface's box, the side the surface lies on ahead of the other.
    let grown: { cx: number; cy: number; hx: number; hy: number; r: number; list: Box | null } | undefined
    if (c && grows && content) {
      const p = open.x
      // Which side leads: the one the surface lies on. Below or above the control, it pours down or up first.
      const apartY = c.top >= a.bottom - 0.5 || c.bottom <= a.top + 0.5
      const apartX = c.left >= a.right - 0.5 || c.right <= a.left + 0.5
      const offX = Math.abs(c.left + c.width / 2 - body.cx) / Math.max(c.width, 1)
      const offY = Math.abs(c.top + c.height / 2 - body.cy) / Math.max(c.height, 1)
      const alongY = apartY === apartX ? offY >= offX : apartY
      // (Past the end the spring is followed as it is: the shape lands a little past its box and comes back.)
      const ease = (leads: boolean) => (p >= 1 ? p : leads ? 1 - (1 - Math.max(p, 0)) ** MENU.lead : Math.max(p, 0) ** MENU.follow)
      const px = ease(!alongY)
      const py = ease(alongY)
      const hx = Math.max(lerp(body.hx, c.width / 2, px), 0.5)
      const hy = Math.max(lerp(body.hy, c.height / 2, py), 0.5)
      const cx = lerp(body.cx, c.left + c.width / 2, px)
      const cy = lerp(body.cy, c.top + c.height / 2, py)
      // Corners: from the control's (a pill) to the surface's own, and no tighter than MENU.round of the shorter side on the way.
      const half = Math.min(hx, hy)
      const far = clamp(p)
      const own = lerp(Math.min(body.hx, body.hy), Math.min(panelRadius, half), far)
      const round = Math.min(half, Math.max(own, 2 * MENU.round * half))
      const r = Math.min(half, lerp(own, round, 1 - smooth(MENU.roundFrom, Math.max(MENU.roundUntil, MENU.roundFrom + 0.01), far)))
      const list = listOf()
      out = smooth(0, 48, 2 * Math.max(hx - body.hx, hy - body.hy))
      // The same shape as a blob of the control's, for what follows the surface: its light and its CSS shadow.
      blob = { x: cx - body.cx, y: cy - body.cy, hx, hy, r, k: 0.05, material: surfaceGlass() }
      grown = { cx, cy, hx, hy, r, list: list && { L: c.left + content.clientLeft + list.offsetLeft, T: c.top + content.clientTop + list.offsetTop, W: list.offsetWidth, H: list.offsetHeight } }
    }
    const t = clamp(open.x)
    // The surface turns into the card as the neck lets go, and back before it forms again. A
    // morphing control gives way to the card under it as the surface settles. A growing one, early on the way.
    const card = !c ? 0 : grows ? smooth(MENU.frostFrom, Math.max(MENU.frostTo, MENU.frostFrom + 0.01), t) : morphs ? smooth(MORPH.frostFrom, Math.max(MORPH.frostTo, MORPH.frostFrom + 0.01), clamp(calm.x)) : (1 - smooth(0, 0.35, clamp(b))) * smooth(0.35, 0.8, t)
    // Parted: the control draws itself alone, with its own shadow, whatever the card does.
    // What the control's own content takes of all this: the sag and the throw, and the squash.
    const sway = { y: body.cy - (a.top + a.height / 2), sx: 1 + (3.2 * rc - 1.5 * hold) / (a.width / 2), sy: 1 + (hold - 2 * rc) / (a.height / 2) }
    // The list rides the panel the same way (its near edge is thrown twice as far as its far one).
    const ride = c ? 0.75 * dir * TUNE.panelJolt * rc * smooth(0, 0.35, clamp(open.x)) : 0
    // The light: around where the press landed, a little wider as it fades. The light that opens
    // the surface moves to the surface's middle and widens with it, until it covers it whole.
    // A choice in the list keeps its light around itself, and the light leaves with the surface:
    // a surface on its way back in is never lit whole. A press on the control while the surface
    // is out (the one that closes it) lights the control alone.
    const tune = glowTune()
    const wide = glowWide && blob && tune.cover > 0 ? smooth(0, 1, t) : 0
    const spreading = clamp(glowSpread.x)
    // A soft close takes a choice's light along: it slides into the control with the surface and
    // fades there in its own time, where the opening played backwards puts it out as it leaves.
    const carried = morphs && glowList && MORPH.closeSoft > 0.5 && !isOpen()
    const home = carried ? 1 - smooth(0, 1, t) : 0
    const reach = a.height * sc * (glowList ? tune.selectReach + tune.selectSpread * spreading : tune.reach + tune.spread * spreading)
    const lit =
      glow.x > 0.004
        ? {
            x: lerp(lerp(glowAt.x, 0, home), blob?.x ?? 0, wide),
            y: lerp(lerp(glowAt.y - sway.y, 0, home), blob?.y ?? 0, wide),
            r: lerp(lerp(reach, Math.min(reach, a.height * sc * MORPH.closeGlowReach), home), Math.max(reach, 2 * tune.cover * Math.hypot(blob?.hx ?? 0, blob?.hy ?? 0)), wide),
            amount: Math.max(0, glow.x) * tune.amount * (glowList && !carried ? smooth(Math.min(tune.selectLeave, 0.99), 1, t) : 1),
            blob: glowWide || glowList ? 1 : 0,
            spill: tune.halo,
          }
        : undefined
    // Borders, read here with the rest: after this, a frame only writes.
    // (Graphisual fork) And the surface's height, for a surface standing on its bottom edge (`fromBottom` in engine.ts).
    const edge = { hostLeft: el.clientLeft, hostTop: el.clientTop, left: content?.clientLeft ?? 0, top: content?.clientTop ?? 0, height: content?.getAttribute('data-side') === 'top' ? content.clientHeight : undefined }
    // Once the surface's canvas has drawn, it carries the whole body: the control's own canvas rests.
    const onPanel = !!morph && panelDrawn && (t >= 0.004 || isOpen())
    // Where the two canvases meet: the control's box, on whole device pixels. One draws inside
    // it and the other outside, with nothing drawn twice: a shadow drawn twice shows as a square.
    const dpr = window.devicePixelRatio || 1
    const snap = (v: number) => Math.round(v * dpr) / dpr
    const seam = { left: snap(a.left), top: snap(a.top), right: snap(a.right), bottom: snap(a.bottom) }
    // A growing shape is drawn by both canvases, each on its side of the control's box, while the
    // label is still there to lie on the glass. Once the label has gone and the glass is the card's,
    // the surface's canvas draws it whole and the control's rests.
    const whole = !!grown && card >= 0.999 && t >= MENU.labelTo
    return { a, c, sc, stretch, seam, body, blob, t, card, out, sway, ride, lit, edge, morph, grow: grown, onPanel, parted: grows ? whole : morphs ? !!blob && card >= 0.999 : homing ? apart : card > 0 && !joined }
  }
  // One measurement per frame. Both canvases draw the same shape, and each writes styles as
  // it draws: a second measurement after those writes would lay the page out again.
  let measured: ReturnType<typeof measure> = null
  let fresh = false
  const shape = () => {
    if (!fresh) {
      fresh = true
      measured = measure()
      queueMicrotask(() => (fresh = false))
    }
    return measured
  }

  /** (Graphisual fork) The host's children that carry the sway as a move and a scale of their own (see `carry`). */
  const swayed = new WeakMap<HTMLElement, { value: string; now: boolean }>()
  /** (Graphisual fork) The sway last written on them, and as what. */
  let swayAt = { y: 0, sx: 1, sy: 1 }
  /** (Graphisual fork) How far (CSS px) the sway last written on the host's children holds some point of them off rest. */
  const swayLeft = () => (host ? Math.max((Math.abs(swayAt.sx - 1) * host.offsetWidth) / 2, Math.abs(swayAt.y) + (Math.abs(swayAt.sy - 1) * host.offsetHeight) / 2) : 0)
  let swayText = ''
  /** (Graphisual fork) The sway as last worked out, to the digit (see `carry`). */
  let swaySeen = '0.00px 1.0000 1.0000'
  /** The content moves with its glass: the control's label and the list take the sag, the throw and the squash. */
  const carry = (s: NonNullable<ReturnType<typeof shape>>) => {
    const set = (el: HTMLElement | null, name: string, value: string, rest: string) => {
      if (!el) return
      // (Graphisual fork) (Not taken off again on every frame it is at rest.)
      if (value === rest) {
        if (el.style.getPropertyValue(name)) el.style.removeProperty(name)
      } else if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value)
    }
    // (Graphisual fork) On each of the host's children that lie on the glass: `CARRIED`. Held with
    // the frame, as what is written on the host is (`writeStyle`): shown with its glass, not ahead of
    // it. One that is hidden (a tooltip, a menu kept for later) is left at rest, and takes them as it
    // shows. An open surface, and the child its control is in, take them at once: UI SDK places the
    // surface against its control by script, as both stand when it reads them, and a value that
    // reached one of them only later left the surface a pixel or two off its control for a frame.
    const kids = host ? [...host.children].filter((kid): kid is HTMLElement => kid instanceof HTMLElement && kid.localName !== 'canvas') : []
    const placed = kids.filter((kid) => kid.hasAttribute('data-glass-popup') || kid.matches(OPENED) || !!kid.querySelector(OPENED))
    const carried = (name: string, value: string, rest: string) => {
      const next = value === rest ? '' : value
      for (const kid of kids) {
        const want = kid.hidden ? '' : next
        if (placed.includes(kid)) {
          if (kid.style.getPropertyValue(name) !== want || readStyle(kid.style, name) !== want) writeStyle(kid.style, name, want, false, true)
        } else if (readStyle(kid.style, name) !== want) writeStyle(kid.style, name, want)
      }
    }
    const list = listOf()
    // (Graphisual fork) The sag, the throw and the squash, written on each child that moves with
    // them as the very `translate` and `scale` the CSS above works out from them (and nothing
    // else: a `transform` instead also changed how the glass's own picture of the page stacks the
    // child): not three values copied onto every child for its CSS to work out, each of which
    // restyled the child and everything inside it. A popup or a card written inside its anchor
    // does not sway (liquid.css), and is left alone.
    // Its long tail (the jolt dying out over seconds) moves them by a fiftieth of a pixel at a
    // time: they are written again once that would move some point of them by SWAY_STEP, and the
    // moment the sway is back at rest.
    const swayY = `${s.sway.y.toFixed(2)}px`
    const swaySx = s.sway.sx.toFixed(4)
    const swaySy = s.sway.sy.toFixed(4)
    const next = swayY === '0.00px' && swaySx === '1.0000' && swaySy === '1.0000' ? '' : `0px ${swayY}|${swaySx} ${swaySy}`
    // A surface written inside the host is drawn again whenever the sway changes, as it was when the
    // sway was also written on it (its watcher, in `setPanel`, read that as the surface moving).
    const swayKey = `${swayY} ${swaySx} ${swaySy}`
    if (swayKey !== swaySeen) {
      swaySeen = swayKey
      if (kids.some((kid) => !kid.hidden && kid.hasAttribute('data-glass-popup'))) queueMicrotask(repaintSoon)
    }
    const off = Math.max((Math.abs(s.sway.sx - swayAt.sx) * s.a.width) / 2, Math.abs(s.sway.y - swayAt.y) + (Math.abs(s.sway.sy - swayAt.sy) * s.a.height) / 2)
    if (!next || off >= SWAY_STEP) {
      swayAt = { ...s.sway }
      swayText = next
    }
    const sway = swayText
    for (const kid of kids) {
      if (kid.matches(UNSWAYED)) continue
      const want = kid.hidden ? '' : sway
      // (What was last asked of it, and whether it went on the page at once: the page gives the
      // values back in its own words, so it is not compared with that.)
      const last = swayed.get(kid)
      if (!want && !last) continue
      const now = placed.includes(kid)
      if (last?.value === want && (!now || last.now)) continue
      const [move = '', size = ''] = want.split('|')
      writeStyle(kid.style, 'translate', move, false, now)
      writeStyle(kid.style, 'scale', size, false, now)
      if (want) swayed.set(kid, { value: want, now })
      else swayed.delete(kid)
    }
    if (grows) {
      // The control's label goes as the glass leaves it, and is back as the glass lands on it.
      const away = s.grow ? smooth(MENU.labelFrom, Math.max(MENU.labelTo, MENU.labelFrom + 0.01), s.t) : 0
      if (host && away > 0 !== 'glassMorphing' in host.dataset) {
        if (away > 0) host.dataset.glassMorphing = ''
        else delete host.dataset.glassMorphing
      }
      carried('--glass-label', (1 - away).toFixed(3), '1.000')
      carried('--glass-label-blur', `${(MENU.labelBlur * away).toFixed(2)}px`, '0.00px')
      // The content stays in its place: the glass opens over it. It is cut to the glass only while
      // it shows and the glass is still smaller than it on some side, and softened only while it fades.
      const g = s.grow
      const l = g?.list
      const inset = g && l ? [g.cy - g.hy - l.T, l.L + l.W - (g.cx + g.hx), l.T + l.H - (g.cy + g.hy), g.cx - g.hx - l.L] : null
      const cut = !!g && !!inset && out > 0 && inset.some((v) => v > 0.5)
      set(list, '--glass-clip', cut ? `inset(${inset.map((v) => `${v.toFixed(1)}px`).join(' ')} round ${g.r.toFixed(1)}px)` : '', '')
      const soft = out > 0 && out < 1 ? MENU.contentBlur * (1 - out) : 0
      set(list, '--glass-soft', softBlur(soft, 1), '')
      return
    }
    if (!morphs) return set(list, '--glass-ride-y', `${s.ride.toFixed(2)}px`, '0.00px')
    // The control's label leaves as its glass does: softer, then gone.
    const gone = smooth(0, MORPH.labelOut, s.t)
    if (host && gone > 0 !== 'glassMorphing' in host.dataset) {
      if (gone > 0) host.dataset.glassMorphing = ''
      else delete host.dataset.glassMorphing
    }
    carried('--glass-label', (1 - gone).toFixed(3), '1.000')
    carried('--glass-label-blur', `${(MORPH.labelBlur * gone).toFixed(2)}px`, '0.00px')
    // The list rides the glass: as large as the glass is far along, cut to its shape, coming into focus.
    const m = s.morph
    const l = m?.list
    // The light reaches what lies on the glass too, as strong as it is there (x, y: from the control's centre).
    const litAt = (x: number, y: number) => {
      if (!s.lit) return ''
      const d = Math.hypot(x - s.lit.x, y - s.lit.y) / Math.max(s.lit.r, 1)
      const a = s.lit.amount * Math.exp(-d * d)
      if (a < 0.02) return ''
      return `brightness(${(1 + a * CONTENT_GLOW.lift).toFixed(3)}) drop-shadow(0 0 ${(CONTENT_GLOW.bloom * Math.min(a, 1)).toFixed(1)}px rgb(255 255 255 / ${(CONTENT_GLOW.alpha * Math.min(a / 2, 1)).toFixed(3)}))`
    }
    carried('--glass-lit', litAt(0, 0), '')
    // (A light kept to the control never reaches the surface's content.)
    set(list, '--glass-list-lit', m && s.lit?.blob ? litAt(m.cx - s.body.cx, m.cy - s.body.cy) : '', '')
    if (!m || !l || !s.c || (Math.abs(open.x - 1) < 1e-3 && Math.abs(cross.x - 1) < 1e-3 && calm.x > 0.999 && drop.x > 0.9995)) {
      for (const name of RIDE) set(list, name, '', '')
      return
    }
    // While the glass is still round, the list's corners would stick out of it and be cut: the
    // list shrinks a little more, as much as its box needs to lie inside the rounded glass.
    const fit = fitIn(m, (l.L + l.W / 2 - (s.c.left + s.c.width / 2)) * m.zoomX, (l.T + l.H / 2 - (s.c.top + s.c.height / 2)) * m.zoomY, (l.W / 2) * m.zoomX, (l.H / 2) * m.zoomY)
    const kx = m.zoomX * fit
    const ky = m.zoomY * fit
    const lx = l.L + l.W / 2
    const ly = l.T + l.H / 2
    // Where the list's middle is on the glass, and from there the glass's box in the list's own space (before its zoom).
    const x = m.cx + (lx - (s.c.left + s.c.width / 2)) * kx
    const y = m.cy + (ly - (s.c.top + s.c.height / 2)) * ky
    const inset = [l.H / 2 + (m.cy - m.hy - y) / ky, l.W / 2 - (m.cx + m.hx - x) / kx, l.H / 2 - (m.cy + m.hy - y) / ky, l.W / 2 + (m.cx - m.hx - x) / kx]
    const soft = MORPH.contentBlur * (1 - smooth(0, 1, clamp(calm.x)))
    set(list, '--glass-ride-x', `${(x - lx).toFixed(2)}px`, '')
    set(list, '--glass-ride-y', `${(y - ly).toFixed(2)}px`, '')
    set(list, '--glass-zoom', `${kx.toFixed(4)} ${ky.toFixed(4)}`, '')
    set(list, '--glass-clip', `inset(${inset.map((v) => `${v.toFixed(1)}px`).join(' ')} round ${(m.r / kx).toFixed(1)}px / ${(m.r / ky).toFixed(1)}px)`, '')
    set(list, '--glass-soft', softBlur(soft, 2), '')
  }

  /** `card`: 0 draws the control's glass (the surface melted into it wears its own), 1 the surface alone. */
  const lensFor = (box: Box, s: NonNullable<ReturnType<typeof shape>>, page: Page, repaint: () => void, card = 0): Omit<GlassLens, 'left' | 'top'> => {
    // A swollen control's bevel and shadow swell with it, on both canvases alike.
    const unit = (s.a.height * s.sc) / DESIGN_HEIGHT
    return {
      width: box.W,
      height: box.H,
      unit,
      cx: s.body.cx - box.L,
      cy: s.body.cy - box.T,
      hx: s.body.hx,
      hy: s.body.hy,
      radius: 999,
      bodyX: 0,
      blob: s.blob,
      bevel: DESIGN_HEIGHT * 0.42,
      // The engine scales the shadow with `strength`, so both leave together as the card arrives.
      shadow: 0.12 * lerp(0.55, 1, s.t),
      shadowSoftness: 34 * lerp(0.6, 1, s.t),
      shadowOffset: 22 * lerp(0.5, 1, s.t),
      strength: 1 - card,
      // (Only the surface is frosted, so its rim's frost can be set for the whole lens.)
      tune: { bendCurve: lerp(1.6, CARD.bendCurve, card), bendDepth: lerp(1, CARD.bendDepth, card), saturation: lerp(1, CARD.saturation, card), frostEdge: CARD.frostEdge, fresnel: 1 - card, rim: lerp(rimLight, 1, card) /* (Graphisual fork) */ },
      color: card > 0 ? mixRgb(tint, cardTint, card) : tint,
      border: edgeLine ? mixRgb(edgeLine.color, [1, 1, 1], card) : card > 0 ? (lightTone ? [0, 0, 0] : [1, 1, 1]) : undefined,
      borderAlpha: edgeLine ? lerp(edgeLine.alpha, LINE.darkAlpha, card) : card > 0 ? card * (lightTone ? LINE.alpha : LINE.darkAlpha) : undefined,
      borderWidth: edgeLine ? lerp(edgeLine.width, LINE.width, card) : card > 0 ? LINE.width : undefined,
      surface,
      edgeClear: 0.2,
      cursorLight: card < 0.5,
      // The light may spill past the surface's edge, never past the control's.
      glow: s.lit && (s.blob && !s.parted && s.lit.blob ? { ...s.lit, halo: { around: 'blob' as const, amount: s.out * s.lit.spill } } : s.lit),
      refraction: {
        paint: (back) => {
          const fill = rgbCss(surface)
          const recoloured = fill !== page.fill
          page.fill = fill
          back.fillStyle = fill
          back.fillRect(0, 0, box.W, box.H)
          const target = back.canvas
          const key = `${target.width}:${target.height}:${box.L}:${box.T}:${Math.round(scrollX)}:${Math.round(scrollY)}`
          const now = performance.now()
          if (!page.ctx) page.ctx = page.canvas.getContext('2d')
          const region = { left: box.L, top: box.T, right: box.L + box.W, bottom: box.T + box.H }
          // Scrolling with the page, the glass keeps the same page behind it (as in GlassLayer): the
          // picture it has is still right. Not when something in it moves by itself, or is pinned to
          // the viewport (a sticky header) and touches the glass, now or when it was painted.
          const rides =
            page.rigid &&
            page.size === `${target.width}:${target.height}` &&
            Math.abs(box.L - page.left + scrollX - page.sx) < 0.05 &&
            Math.abs(box.T - page.top + scrollY - page.sy) < 0.05 &&
            !page.pinned.some((el) => {
              const b = el.getBoundingClientRect()
              return b.width > 0 && b.height > 0 && b.right > region.left && b.left < region.right && b.bottom > region.top && b.top < region.bottom
            })
          // Never re-read the page mid-flight: that would drop frames. Nor for its age while the
          // page scrolls and the glass rides along (as in GlassLayer): nothing behind it changes
          // then, and it takes one picture once the scroll has ended, in its turn.
          const aged = now - page.at > 120
          const carried = rides && page.scrolled
          page.scrolled = false
          const again = !!page.ctx && (page.stale || (key !== page.key && !rides) || (!moving && aged && !carried))
          clearTimeout(page.timer)
          page.timer = 0
          if (carried && aged && !again && !moving) {
            whenSettled(
              (timer) => (page.timer = timer),
              () => {
                // (The page behind is looked at again, not the glass: no size or colour is re-read,
                // and no new picture of the surroundings is taken for the mirror.)
                page.stale = true
                if (triggerView) triggerView.repaint = true
                if (panelView) panelView.repaint = true
                engine?.wake()
              },
            )
          }
          if (page.ctx && again) {
            page.stale = false
            page.key = key
            page.at = now
            page.size = `${target.width}:${target.height}`
            page.left = box.L
            page.top = box.T
            page.sx = scrollX
            page.sy = scrollY
            if (page.canvas.width !== target.width || page.canvas.height !== target.height) {
              page.canvas.width = target.width
              page.canvas.height = target.height
            }
            page.ctx.setTransform(1, 0, 0, 1, 0, 0)
            page.ctx.clearRect(0, 0, target.width, target.height)
            page.ctx.setTransform(back.getTransform())
            const found = { pinned: [] as Element[], touched: false, loose: false }
            tallyUp('popup')
            drawDom(page.ctx, document.body, {
              origin: { left: box.L, top: box.T },
              region,
              skip: (el) => el === host || el === content || el.hasAttribute('data-glass-skip'),
              onStale: () => {
                page.stale = true
                repaint()
              },
              found,
            })
            page.pinned = found.pinned
            page.rigid = !found.loose && !found.touched
          }
          back.save()
          back.setTransform(1, 0, 0, 1, 0, 0)
          back.drawImage(page.canvas, 0, 0)
          back.restore()
          // The same picture of the page as last time: the engine keeps its texture, so an
          // opening uploads the page once and not on every frame.
          return again || recoloured
        },
        // (Graphisual fork) The shared picture of the page, where there is one: nothing is painted for this glass then.
        picture: page.reader ? (dpr: number, reads: { left: number; top: number; width: number; height: number } | null) => page.reader!.read({ left: box.L, top: box.T, width: box.W, height: box.H }, dpr, reads) : undefined,
        refract: 44,
        magnify: 0,
        dispersion: lerp(0.12, 0, card),
        blurCenter: 0.35,
        blurEdge: 2.2,
        frost: lerp(cover, cardCover, card),
        blur: CARD.blur * card,
        blurMix: CARD.frostMix,
      },
      screenX: s.body.cx,
      screenY: s.body.cy,
    }
  }

  /** What a rim mirrors of the page around its canvas (`height`: the control's own). */
  const mirrorOf = (box: Box, height: number): NonNullable<GlassLens['reflection']> => ({
    height,
    paint: (around, reach) => {
      drawAround(around, document.body, { left: box.L, top: box.T, width: box.W, height: box.H }, reach, {
        skip: (el) => el === host || el === content || undrawn(el) /* (Graphisual fork) */ || el.hasAttribute('data-glass-skip'),
        onStale: dirty,
      })
    },
  })
  /** A growing shape is the whole lens, on either canvas: no control beside it, and the light seen from its own centre. */
  const single = (s: NonNullable<ReturnType<typeof shape>>, box: Box) =>
    s.grow && s.blob
      ? {
          cx: s.grow.cx - box.L,
          cy: s.grow.cy - box.T,
          hx: s.grow.hx,
          hy: s.grow.hy,
          radius: s.grow.r,
          blob: undefined,
          // (Kept inside the glass: a growing surface has no halo.)
          glow: s.lit && { ...s.lit, x: s.lit.x - s.blob.x, y: s.lit.y - s.blob.y, halo: undefined },
          // Where this lens is on screen: the engine's light of a press (LIGHT) is measured from here.
          screenX: s.grow.cx,
          screenY: s.grow.cy,
        }
      : null

  const readColours = () => {
    if (!host || !engine) return
    const s = engine.resolveColor(surfaceColorOf(host.parentElement))
    surface = [s[0], s[1], s[2]]
    let light = 0.2126 * s[0] + 0.7152 * s[1] + 0.0722 * s[2] > 0.5
    // (Graphisual fork) On a dark page the control and its surface take the theme's tint colour
    // (`--glass-tint`, as GlassLayer's clear glass does), so a surface is the same glass as the bar
    // it grows out of; without it, black as the kit's. And the theme's rim light (`--glass-rim-light`, × 1).
    const hostStyle = getComputedStyle(host)
    const own = light ? '' : hostStyle.getPropertyValue('--glass-tint').trim()
    const t = own ? engine.resolveColor(own) : null
    const dark: Rgb = t ? [t[0], t[1], t[2]] : [0, 0, 0]
    rimLight = parseFloat(hostStyle.getPropertyValue('--glass-rim-light')) || 1
    // ...and, on a bar or a glass button, the theme's line just inside the control's rim (`--glass-edge`,
    // `--glass-edge-width` in CSS px, as GlassLayer's), which gives way to the surface's own line as the surface comes.
    const lc = light || !host.matches(EDGED) ? '' : hostStyle.getPropertyValue('--glass-edge').trim()
    const l = lc ? engine.resolveColor(lc) : null
    edgeLine = l && l[3] > 0 ? { color: [l[0], l[1], l[2]], alpha: l[3], width: parseFloat(hostStyle.getPropertyValue('--glass-edge-width')) || 1 } : null
    tint = light ? [1, 1, 1] : dark
    cover = TINT
    cardCover = light ? CARD.tint : CARD.darkTint
    cardTint = light ? [1, 1, 1] : t ? dark : CARD.dark
    if ('glassFill' in host.dataset) {
      // A control painted in its own CSS background (`data-glass-fill`, as a tinted
      // GlassButtonGroup is): the glass takes that colour whole, and the surface follows it.
      // Read with the glass briefly lifted, as GlassLayer does.
      const had = 'glassReady' in host.dataset
      if (had) delete host.dataset.glassReady
      const fill = engine.resolveColor(getComputedStyle(host).backgroundColor)
      if (had) host.dataset.glassReady = ''
      if (fill[3] > 0.02) {
        tint = [fill[0], fill[1], fill[2]]
        cover = 1
        cardCover = FILLED
        cardTint = tint
        light = 0.2126 * tint[0] + 0.7152 * tint[1] + 0.0722 * tint[2] > 0.5
      }
    }
    lightTone = light
    if (light) edgeLine = null
    const tone = light ? 'light' : 'dark'
    if (host.dataset.glassTone !== tone) host.dataset.glassTone = tone
    if (content) {
      if (content.dataset.glassTone !== tone) content.dataset.glassTone = tone
      panelRadius = parseFloat(getComputedStyle(content).borderTopLeftRadius) || 24
      // The layout width, not --anchor-width: the surface is exactly as wide as its anchor.
      const width = `${host.offsetWidth}px`
      if (matchWidth && content.style.width !== width) content.style.width = width
    }
  }

  const setTrigger = (canvas: HTMLCanvasElement | null) => {
    const el = canvas?.parentElement
    const ctx = glassSurface(canvas) // (Graphisual fork) Its 2D context, or its stand-in in the glass's lane (engine.ts).
    engine = getGlassEngine()
    if (!canvas || !el || !ctx || !engine) return () => {}
    const e = engine
    host = el
    // (Graphisual fork) The canvas may have been another popup's (a toolbar's glass, given from one
    // key's popup to another's): what this popup last wrote on it says nothing of what it holds now,
    // so its first frame writes all of it again. Skipped as already written, a scale another popup
    // left there (written while the toolbar swelled under the pointer) stayed after the menu closed,
    // and the toolbar's glass stood smaller than its keys until the pointer came back.
    written.delete(canvas)
    // (Graphisual fork) A surface closing into its key alone (`ghost`) has its control's glass again.
    ghost = null
    el.dataset.glassAnchor = ''
    if (tempo) el.dataset.glassTempo = tempo
    const page = newPage()
    const pages = [page]
    const advance = (dt: number, still: boolean): boolean => {
      const goal = isOpen() ? 1 : 0
      const live = !!panelRect()
      if (still) {
        open.x = cross.x = calm.x = drop.x = goal
        open.v = cross.v = calm.v = drop.v = bridge.x = bridge.v = recoil.x = recoil.v = 0
        rebounding = false
        stepItems(goal, dt, true)
        rec = []
        rewind = null
        home = null // (Graphisual fork)
        homing = false
        if (!goal) release()
        return (moving = false)
      }
      if (goal && open.x === 0 && !pushed) {
        // Opened without a press (the keyboard): the light starts at the control's centre.
        if (!pressed && !glowHold && glow.x < 0.08) light(undefined, undefined, 1, false, true)
        for (const p of [...pages, panelPage]) if (p) p.stale = true
        rec = []
        recT = 0
      }
      if (goal) homed = false // (Graphisual fork)
      if (grows) {
        pushed = !!goal
        // The surface has no box yet (it is still being placed): the glass waits for it.
        if (goal && !live) return (moving = true)
        // One spring, both ways: turned round half way, it carries on from where it is at the speed it has.
        const spring = goal
          ? { omega: (2 * Math.PI) / Math.max(quick() ? QUICK.menu.open : MENU.open, 0.05), zeta: 1 - clamp(MENU.openBounce, 0, 0.95) }
          : { omega: (2 * Math.PI) / Math.max(quick() ? QUICK.menu.close : MENU.close, 0.05), zeta: 1 - clamp(MENU.closeBounce, 0, 0.95) }
        // (Graphisual fork) At `quick` it closes on HOME_CLOSE's curve instead (the same path, into the
        // control), from wherever it is; opened again on the way, the spring takes it on from there.
        if (!goal && quick() && (home || open.x > 0.004)) {
          home ??= { t: 0, from: open.x }
          home.t += dt
          const f = clamp(home.t / HOME_CLOSE)
          open.x = home.from * (1 - homeEase(f))
          open.v = (-home.from * homeSlope(f)) / HOME_CLOSE
          if (f >= 1) open.x = open.v = 0
          moving = f < 1
        } else {
          home = null
          moving = stepSpring(open, goal, spring, dt)
        }
        stepItems(goal, dt, false)
        // Back on the control, as good as still: the popup leaves.
        if (!goal && open.x <= 0.012 && Math.abs(open.v) <= 0.15) {
          open.x = open.v = 0
          if (!landed) {
            landed = true
            stepItems(0, dt, true)
            release()
            dirty()
          }
          moving = false
        } else landed = false
        return moving
      }
      // (Graphisual fork) At `quick`, a stretching surface closes into its key (HOME_CLOSE).
      if (quick() && !morphs) {
        if (!goal && !home && open.x > 0.004 && live) {
          home = { t: 0, from: open.x }
          homing = true
          // The key it came out of (looked up only now: the opening is left exactly as it was).
          keyEl = findKey()
          rewind = null
          bridge.x = bridge.v = 0
          wasJoined = false
          homeReveal = reveal
        }
        if (goal && home) {
          // Opened again on its way in: the opening carries on from where it is, along the same way,
          // its options coming in again in their turn as it opens (none of them shows at once).
          home = null
          open.v = 0
          reveal = 0
          pushed = true
        }
        if (home) return (moving = stepHome(dt))
      }
      // Quick (QUICK in engine.ts): the same motion played faster, in place by 250 ms and gone by 200.
      if (quick()) {
        const pace = morphs ? QUICK.morph : QUICK.stretch
        dt *= goal ? pace.open : pace.close
      }
      // A morphing surface may stay as it is for a moment before it goes back in (MORPH.closeDelay).
      if (goal) lingered = 0, (rebounding = false)
      else if (morphs && rewind === null && open.x > 0.004 && lingered < MORPH.closeDelay) {
        lingered += dt
        return (moving = true)
      }
      // Closing is the opening played backwards: the same frames, in reverse.
      // (MORPH.closeSoft: a morphing surface goes back in on a spring of its own instead, below.)
      const soft = morphs && MORPH.closeSoft > 0.5
      if (!goal && rewind === null && rec.length > 1 && open.x > 0.004 && !soft) {
        // Skip the settled tail, where nothing visible is left to undo.
        const shown = (content?.querySelectorAll(ITEMS).length ?? 0) * TUNE.itemsGap + TUNE.itemsFade
        let i = rec.length - 1
        // (A morph landed past the surface and came back: that swell is undone too, only its rest is skipped.)
        const rested = (f: (typeof rec)[number]) =>
          morphs ? Math.abs(f.open - 1) < 0.012 && Math.abs(f.cross - 1) < 0.012 && f.calm > 0.95 && Math.abs(f.rc) < 0.01 && f.drop > 0.995 : f.open >= 0.995 && f.bridge <= 0.02 && f.reveal >= shown
        // (Graphisual fork) At `quick`, a stretching surface's rest begins where nothing visible is
        // left to undo: its outline within half a pixel of open. The kit waits for the neck's last
        // softness and every item's turn as well, which play back as a still pause before the
        // surface moves (measured: about 250 ms in a menu out of a toolbar).
        const quickRest = quick() && !morphs
        const size = quickRest ? Math.max(panelRect()?.width ?? 0, panelRect()?.height ?? 0, 1) : 1
        const unseen = (f: (typeof rec)[number]) => (1 - f.open) * size < 0.5
        while (i > 0 && (quickRest ? unseen(rec[i]) : rested(rec[i]))) i--
        rewind = rec[Math.min(i + 1, rec.length - 1)].t
        // (Graphisual fork) And it is back in by QUICK_CLOSE_BY, the same frames played faster if need be.
        rewindPace = quickRest ? Math.max(1, rewind / (QUICK_CLOSE_BY * QUICK.stretch.close * (TUNE.closeSpeed / Math.max(TUNE.openSpeed, 0.1)))) : 1
      }
      if (goal && rewind !== null) {
        // Reopened on the way back: the opening carries on from this very frame.
        const at = rewind
        rec = rec.filter((f) => f.t <= at)
        recT = at
        rewind = null
        open.v = cross.v = calm.v = bridge.v = recoil.v = 0
        pushed = open.x > 0.02
      }
      if (rewind !== null) {
        rewind -= dt * (morphs ? MORPH.closePace : (TUNE.closeSpeed / Math.max(TUNE.openSpeed, 0.1)) * rewindPace)
        if (rewind <= 0) {
          rewind = null
          rec = []
          open.x = open.v = cross.x = cross.v = calm.x = calm.v = drop.x = drop.v = bridge.x = bridge.v = recoil.x = recoil.v = 0
          pushed = snapped = wasJoined = false
          stepItems(0, dt, true)
          rebound()
          release()
          dirty()
          return (moving = rebounding)
        }
        let j = rec.length - 2
        while (j > 0 && rec[j].t > rewind) j--
        const f0 = rec[j]
        const f1 = rec[j + 1]
        const u = clamp((rewind - f0.t) / Math.max(f1.t - f0.t, 1e-4))
        open.x = lerp(f0.open, f1.open, u)
        bridge.x = lerp(f0.bridge, f1.bridge, u)
        recoil.x = lerp(f0.rc, f1.rc, u)
        cross.x = lerp(f0.cross, f1.cross, u)
        calm.x = lerp(f0.calm, f1.calm, u)
        drop.x = lerp(f0.drop, f1.drop, u)
        drop.v = 0
        open.v = cross.v = calm.v = bridge.v = recoil.v = 0
        snapped = f0.snapped
        wasJoined = joined
        stepItems(0, dt, false, lerp(f0.reveal, f1.reveal, u))
        return (moving = true)
      }
      if (morphs) {
        // The control becomes the surface: two sides on two springs, and what follows calmly.
        // (Shut with no opening to play back, it goes in at once and without a bounce.)
        // (Or asked to close softly: one spring for every side, so it lands slowing down.)
        const back = { omega: soft ? MORPH.closeSpeed : MORPH.openSpeed * 1.5, zeta: 1 }
        // Its weight: the press throws the control down (by MORPH.throw) and it swings back.
        // Heavier glass is thrown less and swings slower, as in the stretch.
        const heavy = Math.max(MORPH.weight, 0.1)
        if (goal && !pushed) {
          pushed = true
          // (Reopened on its way back in: it carries on from where it is, with no throw and no wait.)
          if (open.x > 0.02) waited = Math.max(MORPH.openDelay, MORPH.dropDelay)
          else {
            waited = 0
            recoil.v += MORPH.kick / heavy
          }
        }
        if (!goal) pushed = false
        // The surface waits for the throw (MORPH.openDelay), then opens out of the control.
        const held = goal === 1 && waited < MORPH.openDelay
        if (goal) waited += dt
        const m1 = held || stepSpring(open, goal, goal ? { omega: MORPH.openSpeed, zeta: MORPH.openDamping } : back, dt)
        const m2 = held || stepSpring(cross, goal, goal ? { omega: MORPH.crossSpeed, zeta: MORPH.crossDamping } : back, dt)
        const m3 = held || stepSpring(calm, goal, goal ? { omega: MORPH.calmSpeed, zeta: 1 } : back, dt)
        // The surface comes down into place on a soft spring of its own, MORPH.dropDelay after the press.
        const falls = goal === 1 && waited >= MORPH.dropDelay
        const m5 = (goal === 1 && !falls) || stepSpring(drop, falls ? 1 : goal, goal ? { omega: MORPH.dropSpeed, zeta: Math.min(MORPH.dropDamping, 1) } : back, dt)
        let m4 = stepSpring(recoil, 0, goal || rebounding ? { omega: MORPH.swingSpeed / Math.sqrt(heavy), zeta: Math.min(MORPH.swingDamping, 0.999) } : back, dt)
        if (m4 && Math.abs(recoil.x) < 0.006 && Math.abs(recoil.v) < 0.02) {
          recoil.x = recoil.v = 0
          m4 = false
        }
        stepItems(goal, dt, false)
        if (!goal && Math.max(open.x, cross.x, calm.x) < 0.004) {
          // Gone in on its spring, with no opening to play back: the same reaction.
          if (open.x || cross.x || calm.x) {
            rebound()
            m4 = rebounding
          }
          open.x = open.v = cross.x = cross.v = calm.x = calm.v = drop.x = drop.v = 0
          if (!m4) {
            recoil.x = recoil.v = 0
            rebounding = false
          }
          // On every frame of the reaction, and once more as it comes to rest (see `landed`).
          if (rebounding || !landed) {
            release()
            dirty()
          }
          landed = !rebounding
          return (moving = rebounding)
        }
        landed = false
        moving = m1 || m2 || m3 || m4 || m5
        if (goal && moving && rec.length < 1500) {
          recT += dt
          rec.push({ t: recT, open: open.x, bridge: 0, rc: recoil.x, reveal, snapped: false, cross: cross.x, calm: calm.x, drop: drop.x })
        }
        return moving
      }
      const weight = Math.max(TUNE.weight, 0.1)
      const kick = TUNE.kick / weight
      const m1 = stepSpring(open, goal, goal ? { omega: TUNE.openSpeed, zeta: TUNE.openDamping } : { omega: TUNE.closeSpeed, zeta: 0.7 }, dt)
      const attached = live && (goal ? open.x < TUNE.detachAt : true)
      const m2 = stepSpring(bridge, attached ? 1 : 0, attached || !goal ? ATTACH : snapped ? LET_GO : { omega: TUNE.snapSpeed, zeta: 1 }, dt)
      // Jolts: the panel pushing out, the neck snapping, the panel bumping back in.
      if (goal && !pushed && open.x > 0.02) {
        pushed = true
        recoil.v += kick * 0.5
      }
      if (!goal) pushed = snapped = false
      if (wasJoined && !joined && goal && !snapped) {
        snapped = true
        recoil.v += kick
      }
      // (Graphisual fork) Only while the panel is still on its way back in: once it is in (the opening
      // played backwards has ended, open.x 0), a panel that has yet to leave the page still measures as
      // joined to the trigger, and that bump came after the close, at random (half the closes), with a
      // tail of some 3 seconds of frames for a squash of a third of a pixel at most.
      if (!wasJoined && joined && !goal && open.x > 0.004) recoil.v += kick * 0.5
      wasJoined = joined
      const m3 = settleRecoil(dt) // (Graphisual fork) (Moved, unchanged: see `settleRecoil`.)
      const m4 = stepItems(goal, dt, false)
      // Only once nothing of the panel shows outside the trigger.
      if (!goal && open.x < 0.004) release()
      moving = m1 || m2 || m3 || m4
      // (Graphisual fork) Opened again on its way into its key and now still: drawn once more, its own
      // way from here on (the outline it rests in when opened as usual).
      if (homing && goal && !moving) {
        homing = false
        dirty()
        moving = true
      }
      if (goal && moving && rec.length < 1500) {
        recT += dt
        rec.push({ t: recT, open: open.x, bridge: bridge.x, rc: recoil.x, reveal, snapped, cross: 0, calm: 0, drop: 0 })
      }
      return moving
    }
    const view: GlassView = {
      canvas,
      ctx,
      dirty: true,
      visible: false,
      // The light around a choice is the engine's on a growing surface; the others bring their own (see `light`).
      choices: grows,
      // Shut, the control is a button, pulled after the pointer that holds it (see stepSwell).
      pull: true,
      grow: 1,
      // (Graphisual fork) Open, a press on the control only closes its popup: no light of a press (see `lightless` in engine.ts).
      lightless: () => isOpen() && !!content?.isConnected,
      // The one place the springs advance; the popup's view reports the same answer.
      step: (dt, still) => {
        // Turned by a key: this one frame takes the still path, which puts everything where it ends.
        const now = isOpen()
        // (Graphisual fork) At `quick`, shut by a key it goes back into its key as a press shuts it (HOME_CLOSE).
        const snap = still || (now !== wasOpen && byKey && (now || !quick() || morphs))
        wasOpen = now
        // The popup first: the control's swell reads where it has got to.
        const morphing = advance(dt, snap)
        return stepSwell(dt, snap) || morphing
      },
      lens: (refresh) => {
        if (refresh) readColours()
        const s = shape()
        if (!s) return null
        carry(s)
        if (s.onPanel || (s.grow && s.parted && panelDrawn)) return null
        const { a } = s
        // A morphing control is thrown up when its surface comes back (or goes out, thrown the other way): its canvas leaves room for the furthest that throw can go.
        const thrownUp = morphs ? Math.ceil((Math.abs(MORPH.throw) * MORPH.kick) / (Math.sqrt(Math.max(MORPH.weight, 0.1)) * Math.max(MORPH.swingSpeed, 1))) : 0
        // (And for a pull, which makes the control longer one way.)
        const longX = Math.ceil(Math.max(0, s.stretch.x - 1) * a.width * 0.5)
        const longY = Math.ceil(Math.max(0, s.stretch.y - 1) * a.height * 0.5)
        const box = {
          L: Math.floor(a.left - TRIGGER_PAD - longX),
          T: Math.floor(a.top - TRIGGER_PAD - thrownUp - longY),
          W: Math.ceil(a.width + 2 * (TRIGGER_PAD + longX)) + 1,
          H: Math.ceil(a.height * 1.8 + 2 * (TRIGGER_PAD + longY) + thrownUp) + 1,
        }
        // The control scales under a hover and a press, and stretches under a pull, and this canvas
        // with it: undo that here, around the control's centre, so it lies on the page exactly as
        // the popup's canvas does.
        const kx = s.sc * s.stretch.x
        const ky = s.sc * s.stretch.y
        write(canvas, 'transform-origin', `${a.left + a.width / 2 - box.L}px ${a.top + a.height / 2 - box.T}px`)
        write(canvas, 'scale', kx === 1 && ky === 1 ? '' : kx === ky ? (1 / kx).toFixed(6) : `${(1 / kx).toFixed(6)} ${(1 / ky).toFixed(6)}`)
        // While the popup's canvas draws the rest, this one keeps to the trigger's own box, and a
        // hair past it (SEAM_OVERLAP), under the popup's canvas: two edges cut at the same line are
        // each half drawn where they meet (this canvas is scaled with its swollen control, so its
        // edge seldom lies on whole pixels), and the page showed through between them as a dark line.
        const o = SEAM_OVERLAP
        write(
          canvas,
          'clip-path',
          s.c && panelDrawn && !s.parted
            ? `inset(${s.seam.top - box.T - o}px ${box.L + box.W - s.seam.right - o}px ${box.T + box.H - s.seam.bottom - o}px ${s.seam.left - box.L - o}px)`
            : '',
        )
        return {
          ...lensFor(box, s, page, dirty, s.grow ? s.card : 0),
          // What the control's rim mirrors while it is clear glass: the page around it. (Painted in its own fill it mirrors nothing, and neither does the surface: it is unlit.)
          reflection: mirrorOf(box, a.height),
          blob: s.parted ? undefined : s.blob,
          ...single(s, box),
          left: box.L - a.left - s.edge.hostLeft,
          top: box.T - a.top - s.edge.hostTop,
        }
      },
      drawn: () => {
        // (Graphisual fork) (A frame the lane drew after this glass had left its control says
        // nothing of the glass the control has now.)
        if (ready || triggerView !== view) return
        ready = true
        el.dataset.glassReady = ''
        // (Graphisual fork) The plain look under it goes: glass that drew this control in its copy
        // copies again, and a rim that mirrored that look pictures its surroundings again.
        hostChanged(el)
        getGlassEngine()?.drawnFirst(el)
      },
      lost: () => {
        ready = false
        delete el.dataset.glassReady
        view.grow = 1
        delete el.dataset.glassMorphing
        if (content) content.dataset.glassOff = ''
        release()
      },
    }
    triggerView = view
    // (Graphisual fork) The control's glass reads the bars' shared picture of the page.
    // (Graphisual fork, "every component in Liquid") An anchor that lies on other glass (the link key's strip on the frosted Notebook) has that glass in its picture, all but itself.
    page.reader = pageReader(e, () => view, { skip: (other) => other === el, changed: dirty, later: repaintSoon })
    const off = () => el.matches(":disabled, [aria-disabled='true']")
    const onDown = (ev: PointerEvent) => {
      if (off() || ev.button > 0 || HANDED_ON.has(ev)) return
      // (Graphisual fork) A press in a surface written inside the anchor is that surface's.
      if (!(ev.target instanceof Node) || !pressIn(el, ev.target)) return
      pressed = true
      light(ev.clientX, ev.clientY)
      dirty()
    }
    const onUp = () => {
      pressed = false
      dirty()
    }
    // The surface opens when the press is let go, not when it lands: held, the control is a
    // button under the pointer, pressed and pulled about, and the opening starts from wherever the
    // pull has it. The behaviour underneath (UI SDK) opens a menu or a list on the press itself,
    // so a mouse press that would open one stops here, on its way down to the control, and is
    // handed on when it is let go on the control: the surface opens then, exactly as a press
    // opens it. Let go away from the control, nothing opens. A press on an open control (the one
    // that closes it) goes straight through, and so does a touch, which opens on its tap anyway.
    let waiting: { id: number; control: Element } | null = null
    const onGate = (ev: PointerEvent) => {
      if (HANDED_ON.has(ev) || ev.button !== 0 || ev.pointerType === 'touch' || !(ev.target instanceof Element)) return
      const control = ev.target.closest('[aria-haspopup]')
      if (!control || !pressIn(el, control) /* (Graphisual fork) */ || control.matches(":disabled, [data-disabled], [aria-disabled='true']")) return
      // (Graphisual fork) Nor a press that found another popup open on the page (this anchor's,
      // out of another of its controls: a toolbar's key, where the anchor is the whole bar; or
      // any other's): the behaviour underneath closes that one for the press and opens nothing,
      // as a press beside an open popup does everywhere else. Handed on when let go, the press
      // came after that and opened this control's popup, over the one still on its way back in.
      // (Asked twice: on the window, before that behaviour has heard of the press, and here,
      // after it has: which of the two finds the popup open, or just shut, depends on the popup.)
      if (control.getAttribute('aria-expanded') === 'true' || isOpen() || openAtPress || document.querySelector(OPEN_OR_SHUTTING)) return
      ev.stopPropagation()
      waiting = { id: ev.pointerId, control }
      onDown(ev)
    }
    const onRelease = (ev: PointerEvent) => {
      const held = waiting
      if (!held || ev.pointerId !== held.id) return
      waiting = null
      // (Let go anywhere: a pointer that left the control while the pull held it never comes back to say so.)
      pressed = false
      dirty()
      if (ev.type !== 'pointerup' || !(ev.target instanceof Node) || !held.control.contains(ev.target)) return
      const press = new PointerEvent('pointerdown', {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: window,
        pointerId: ev.pointerId,
        pointerType: ev.pointerType,
        isPrimary: ev.isPrimary,
        button: 0,
        buttons: 1,
        // (As a mouse reports a press: one with no pressure reads as an assistive tool's.)
        pressure: 0.5,
        width: ev.width,
        height: ev.height,
        clientX: ev.clientX,
        clientY: ev.clientY,
        screenX: ev.screenX,
        screenY: ev.screenY,
        ctrlKey: ev.ctrlKey,
        shiftKey: ev.shiftKey,
        altKey: ev.altKey,
        metaKey: ev.metaKey,
      })
      // (This press holds nothing and lights nothing: the engine is told so.)
      HANDED_ON.add(press)
      held.control.dispatchEvent(press)
      dirty()
    }
    const onEnter = (ev: PointerEvent) => {
      if (ev.pointerType !== 'mouse' || off()) return
      hovered = true
      dirty()
    }
    const onLeave = () => {
      pressed = hovered = false
      dirty()
    }
    // (Graphisual fork) Onto a surface written inside the anchor, the pointer has left the anchor
    // (no `pointerleave` says so: it is still inside the element); back off it, it has come in.
    const onOver = (ev: PointerEvent) => {
      if (!(ev.target instanceof Node)) return
      const on = pressIn(el, ev.target)
      if (on && !hovered) onEnter(ev)
      else if (!on && (hovered || pressed)) onLeave()
    }
    // What last pressed anything on the page: a key or a pointer (see `byKey`).
    const onKey = () => {
      byKey = true
    }
    // (Graphisual fork) And whether it found a popup open (asked here, on the window, before the
    // behaviour underneath has closed it for the press).
    let openAtPress = false
    const onPointer = () => {
      byKey = false
      openAtPress = !!document.querySelector(OPEN_OR_SHUTTING)
    }
    addEventListener('keydown', onKey, { capture: true })
    addEventListener('pointerdown', onPointer, { capture: true })
    el.addEventListener('pointerdown', onGate, { capture: true })
    addEventListener('pointerup', onRelease, { capture: true })
    addEventListener('pointercancel', onRelease, { capture: true })
    el.addEventListener('pointerdown', onDown)
    el.addEventListener('pointerup', onUp)
    el.addEventListener('pointercancel', onUp)
    el.addEventListener('pointerenter', onEnter)
    el.addEventListener('pointerleave', onLeave)
    el.addEventListener('pointerover', onOver) // (Graphisual fork)
    const io = new IntersectionObserver(([entry]) => {
      view.visible = entry.isIntersecting
      dirty()
    })
    io.observe(el)
    // (Graphisual fork) Until the observer first answers (see `inView` in engine.ts).
    view.visible = inView(el)
    const ro = new ResizeObserver(dirty)
    ro.observe(el)
    // A scroll changes what lies behind, never the glass: colours and sizes are not read again.
    // (When it is the page that scrolls, the glass and what is behind it go by together.)
    const onScroll = (ev: Event) => {
      if (!(ev.target instanceof Element)) for (const p of [...pages, panelPage]) if (p) p.scrolled = true
      if (triggerView) triggerView.repaint = true
      if (panelView) panelView.repaint = true
      e.wake()
    }
    addEventListener('scroll', onScroll, { passive: true, capture: true })
    // (Graphisual fork) The backdrop changed by itself (`backdropChanged`: the board zoomed, tidied,
    // a node moved): this glass pictures the page again on its next frame, as a GlassLayer's does.
    // It heard of none of it before, and showed the board as it was until something else drew it.
    const unwatch = watchBackdrop(() => {
      for (const p of [...pages, panelPage]) if (p) p.stale = true
      if (!view.visible) return
      repaintSoon()
    })
    e.add(view)
    return () => {
      removeEventListener('keydown', onKey, { capture: true })
      removeEventListener('pointerdown', onPointer, { capture: true })
      el.removeEventListener('pointerdown', onGate, { capture: true })
      removeEventListener('pointerup', onRelease, { capture: true })
      removeEventListener('pointercancel', onRelease, { capture: true })
      el.removeEventListener('pointerdown', onDown)
      el.removeEventListener('pointerup', onUp)
      el.removeEventListener('pointercancel', onUp)
      el.removeEventListener('pointerenter', onEnter)
      el.removeEventListener('pointerleave', onLeave)
      el.removeEventListener('pointerover', onOver) // (Graphisual fork)
      // (Graphisual fork) The control's glass goes while the surface is still on the page (a
      // toolbar's glass is given to another key's popup as that one opens): nothing steps this
      // surface's way back in from here on, so it is back in at once, its list gone with it,
      // and it leaves the page (it stayed there, its words over the page, for as long as it is held: `glass-hold`).
      // (Graphisual fork) Unless it is on its way into its key (HOME_CLOSE): it goes on there alone,
      // on its own canvas (`ghost`), while the bar's glass opens the other key's popup.
      if (content && home && !grows && !isOpen()) ghost = el
      else if (content) orphaned()
      for (const name of CARRIED) for (const kid of el.children) if (kid instanceof HTMLElement) writeStyle(kid.style, name, '') // (Graphisual fork)
      // (Graphisual fork) And the sway, on the children it was written on.
      for (const kid of el.children) {
        if (!(kid instanceof HTMLElement) || !swayed.has(kid)) continue
        swayed.delete(kid)
        writeStyle(kid.style, 'translate', '')
        writeStyle(kid.style, 'scale', '')
      }
      swayAt = { y: 0, sx: 1, sy: 1 }
      swayText = ''
      swaySeen = '0.00px 1.0000 1.0000'
      delete el.dataset.glassAnchor
      delete el.dataset.glassMorphing
      setLabel('')
      pressed = hovered = false
      e.remove(view)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      io.disconnect()
      ro.disconnect()
      unwatch()
      removeEventListener('scroll', onScroll, { capture: true })
      for (const p of pages) clearTimeout(p.timer)
      for (const p of pages) p.reader?.dispose()
      delete el.dataset.glassReady
      // (Graphisual fork) The mark goes with the glass: a popup whose control takes its glass a
      // second time (a toolbar's, given to another key's popup and back) marks it drawn again.
      // Left set, the control was never marked again, kept its CSS look under the glass, and
      // glass inside it (a field, a lens) read that look's white veil as a light surface.
      ready = false
      delete el.dataset.glassTone
      triggerView = null
      host = null
    }
  }

  /** (Graphisual fork) A control whose popup is open, or a popup on its way out. */
  const OPEN_OR_SHUTTING = '[aria-haspopup][aria-expanded="true"], :is([data-glass-popup], [data-glass-card], [role="menu"], [role="listbox"], [role="dialog"])[data-ending-style]'
  /**
   * (Graphisual fork) A surface on the page whose control has no glass (any more): shut, it is back
   * in at once, with no motion, as under reduced motion, and leaves the page.
   */
  const orphaned = () => {
    if (isOpen()) return
    open.x = cross.x = calm.x = drop.x = 0
    open.v = cross.v = calm.v = drop.v = bridge.x = bridge.v = recoil.x = recoil.v = 0
    stepItems(0, 0, true)
    rec = []
    rewind = null
    home = null // (Graphisual fork)
    homing = false
    ghost = null
    moving = false
    release()
  }
  /** (Graphisual fork) Both canvases are drawn again on the next frame, nothing read again (`pageReader`'s `later`). */
  const repaintSoon = () => {
    if (triggerView) triggerView.repaint = true
    if (panelView) panelView.repaint = true
    engine?.wake()
  }
  let panelPage: Page | null = null
  let panelReader: ReturnType<typeof pageReader> | null = null
  const setPanel = (canvas: HTMLCanvasElement | null, hold: HTMLElement | null, cardShadow: HTMLElement | null) => {
    const el = canvas?.parentElement
    const ctx = glassSurface(canvas) // (Graphisual fork) Its 2D context, or its stand-in in the glass's lane (engine.ts).
    if (!canvas || !el || !ctx) return () => {}
    // (Graphisual fork) When the surface came (`hostChanged` as it leaves).
    const cameAt = performance.now()
    const e = getGlassEngine()
    if (!e) {
      el.dataset.glassOff = ''
      return () => {}
    }
    engine = e
    content = el
    holdEl = hold
    const page = (panelPage = newPage())
    // (Graphisual fork) The surface's glass reads a shared picture of the page of its own group, kept
    // from one opening to the next (`panelReader`): its control, and the glass in it, are no part of it.
    panelReader ??= pageReader(e, () => panelView, { group: 'popup', leaveOut: (other) => !!host && (other === host || host.contains(other)), changed: dirty, later: repaintSoon })
    page.reader = panelReader
    const view: GlassView = {
      canvas,
      ctx,
      dirty: true,
      // An open surface is drawn from its first frame: the observer below answers a frame late,
      // and a morphing surface is the only canvas its control has by then.
      visible: el.hasAttribute('data-open'),
      // The light around a choice is the engine's on a growing surface; the others bring their own (see `light`).
      choices: grows,
      // (Graphisual fork) Closing into its key alone (`ghost`), the surface steps its own way there.
      step: (dt, still) => {
        if (triggerView || !ghost) return moving
        if (still || !home) {
          orphaned()
          return false
        }
        return (moving = stepHome(dt))
      },
      lens: (refresh) => {
        if (refresh) readColours()
        const s = shape()
        if (!s?.c || (s.t < 0.004 && !isOpen())) {
          panelDrawn = false
          return null
        }
        const { a, c } = s
        // (Graphisual fork) A surface that changed size while it rests: this frame of its glass is drawn
        // ahead, and the page shows the surface as it was until it shows (lane/size-hold.ts).
        const sized = sizeHold.measured(c.width, c.height)
        if (sized && !holdGlassFrame(canvas, sized)) sizeHold.notHeld()
        const L = Math.floor(Math.min(a.left, c.left) - PAD)
        // A morphing surface is carried MORPH.drop px off its place on the way out: its canvas leaves room for that.
        const carried = morphs ? way * MORPH.drop : 0
        const T = Math.floor(Math.min(a.top, c.top) - PAD - Math.max(carried, 0))
        const box = { L, T, W: Math.ceil(Math.max(a.right, c.right) + PAD - L), H: Math.ceil(Math.max(a.bottom, c.bottom) + PAD_BOTTOM + Math.max(-carried, 0) - T) }
        // Everything but the trigger's box, which its own canvas draws beneath the label.
        const x0 = s.seam.left - L
        const y0 = s.seam.top - T
        // (A morphing surface lies over the control and draws it too: nothing is cut out.)
        // (Graphisual fork) Closing into its key alone (`ghost`), it is cut out of the bar too: it goes
        // in under the keys, as it does with its bar's glass, not over them.
        write(canvas, 'clip-path', (s.parted && !ghost) || s.morph ? '' : `path(evenodd,"M0 0H${box.W}V${box.H}H0Z M${x0} ${y0}H${s.seam.right - L}V${s.seam.bottom - T}H${x0}Z")`)
        // The surface's drop shadow is CSS, the card's own from the start: it follows the surface
        // as it swells out of the control.
        if (cardShadow && s.blob) {
          const bx = s.body.cx + s.blob.x
          const by = s.body.cy + s.blob.y
          write(
            cardShadow,
            'inset',
            `${(by - s.blob.hy - c.top - s.edge.top).toFixed(1)}px ${(c.right - bx - s.blob.hx - s.edge.left).toFixed(1)}px ${(c.bottom - by - s.blob.hy - s.edge.top).toFixed(1)}px ${(bx - s.blob.hx - c.left - s.edge.left).toFixed(1)}px`,
          )
          write(cardShadow, 'border-radius', `${s.blob.r.toFixed(1)}px`)
          write(cardShadow, 'opacity', s.out.toFixed(3))
        }
        // Parted, this canvas (above the control) draws the card alone: a control thrown past its
        // own box by the jolt must not show up here, on top of its glass.
        const alone =
          s.parted && s.blob && !s.grow
            ? {
                cx: s.body.cx + s.blob.x - box.L,
                cy: s.body.cy + s.blob.y - box.T,
                hx: s.blob.hx,
                hy: s.blob.hy,
                radius: s.blob.r,
                blob: undefined,
                // The same light, seen from the surface's own centre.
                // (A light kept to the control never reaches it.)
                glow: s.lit && s.lit.blob ? { ...s.lit, x: s.lit.x - s.blob.x, y: s.lit.y - s.blob.y, halo: { around: 'body' as const, amount: s.out * s.lit.spill } } : undefined,
                // Where this lens is on screen: the engine's light of a press (LIGHT) is measured from here.
                screenX: s.body.cx + s.blob.x,
                screenY: s.body.cy + s.blob.y,
              }
            : {}
        // Joined, the engine draws the surface's glass on the blob; alone, the same glass is the
        // whole lens. Nothing changes as the neck lets go.
        // (A growing shape is one lens from its first frame. While the control's canvas still draws
        // its share, this one mirrors what that one does, so the rim is the same on both sides of the seam.)
        // While the two canvases draw one shape, this one takes the control's light of a press
        // (LIGHT) rather than none of its own: lit on one side of the seam only, the control's box showed as a lighter square.
        // (Graphisual fork) None: the light of a press stays on the bar, and never shows on the shape
        // growing out of it (the owner's decision of 2026-12-20). The kit's: `!s.parted && !s.morph && triggerView ? triggerView : undefined`.
        const lightOf = undefined
        if (s.grow) return { ...lensFor(box, s, page, dirty, s.card), ...single(s, box), reflection: s.parted ? undefined : mirrorOf(box, a.height), lightOf, left: L - c.left - s.edge.left, top: T - c.top - s.edge.top, fromBottom: s.edge.height, room: ROOM }
        return { ...lensFor(box, s, page, dirty, s.parted ? 1 : s.morph ? s.card : 0), ...alone, lightOf, left: L - c.left - s.edge.left, top: T - c.top - s.edge.top, fromBottom: s.edge.height, room: ROOM }
      },
      drawn: () => {
        if (panelDrawn) return
        panelDrawn = true
        if (triggerView) triggerView.dirty = true
      },
      lost: () => {
        el.dataset.glassOff = ''
      },
    }
    panelView = view
    // (Graphisual fork) What lies on the glass waits for it when the surface changes size while open.
    const sizeHold = watchSizeHold(el, listOf, () => isOpen() && Math.abs(open.x - 1) < 1e-3, dirty)
    // A choice in the list lights the surface where it lands, around the choice alone.
    const chosen = (item: Element | null | undefined): item is Element => !!item && !item.matches("[data-disabled], [aria-disabled='true']")
    const onPick = (ev: PointerEvent) => {
      if (ev.button > 0 || !(ev.target instanceof Element) || !chosen(ev.target.closest(PICKS))) return
      light(ev.clientX, ev.clientY, 1, true)
      dirty()
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Enter' && ev.key !== ' ') return
      const item = document.activeElement?.closest(PICKS) ?? el.querySelector(`${ITEMS}[data-highlighted]`)
      if (!chosen(item) || !el.contains(item)) return
      const r = item.getBoundingClientRect()
      light(r.left + r.width / 2, r.top + r.height / 2, 1, true)
      dirty()
    }
    el.addEventListener('pointerdown', onPick)
    el.addEventListener('keydown', onKey)
    // The list's reveal and its ride are written to this element's own style on every frame:
    // a change of nothing else there is no reason to read colours and sizes again.
    // (Graphisual fork) And its cut while it changes size (`--glass-cut`, lane/size-hold.ts).
    const own = /--glass-(?:items|out|gap|fade|ride-x|ride-y|zoom|clip|soft|cut|cut-rim|cut-rim-on)\s*:[^;]*;?\s*/g
    const mo = new MutationObserver((records) => {
      const now = (el.getAttribute('style') ?? '').replace(own, '')
      if (records.every((r) => r.attributeName === 'style')) {
        // Something else in the style moved the surface (its positioner follows the control as
        // it swells): the glass is drawn where it is now, and nothing is read or uploaded again.
        if (records.some((r) => (r.oldValue ?? '').replace(own, '') !== now)) {
          if (triggerView) triggerView.repaint = true
          view.repaint = true
          e.wake()
        }
        return
      }
      if (isOpen()) view.visible = true
      // (Graphisual fork) Shut while its control has no glass: see `orphaned`. (Not while it closes into its key alone.)
      else if (!triggerView && !ghost) orphaned()
      dirty()
    })
    mo.observe(el, { attributes: true, attributeOldValue: true, attributeFilter: ['data-open', 'data-closed', 'data-ending-style', 'data-side', 'style'] })
    const ro = new ResizeObserver(dirty)
    ro.observe(el)
    const unpixel = onAnchoredPixels(el) // (Graphisual fork)
    const io = new IntersectionObserver(([entry]) => {
      view.visible = entry.isIntersecting
      dirty()
    })
    io.observe(el)
    e.add(view)
    dirty()
    return () => {
      e.remove(view)
      el.removeEventListener('pointerdown', onPick)
      el.removeEventListener('keydown', onKey)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      mo.disconnect()
      ro.disconnect()
      unpixel()
      sizeHold.undo()
      io.disconnect()
      delete el.dataset.glassTone
      panelView = null
      clearTimeout(page.timer)
      panelPage = null
      panelDrawn = false
      content = null
      holdEl = null
      // (Graphisual fork) Glass beside its control that drew the surface in its copy of the page draws again without it.
      // (Or beside the bar it closed into alone.)
      const bar = host ?? ghost
      if (bar) hostChanged(bar, cameAt)
      ghost = null
      dirty()
    }
  }

  /** Its own tempo, or `undefined` for the page's. Marked on the control too, for its label's CSS. */
  const setTempo = (next: GlassTempo | undefined) => {
    tempo = next
    if (!host) return
    if (next) host.dataset.glassTempo = next
    else delete host.dataset.glassTempo
  }
  return { setTrigger, setPanel, setTempo }
}

export type GlassPopup = ReturnType<typeof createMorph>

/**
 * How the surface comes out. `stretch`: it swells out of the control and holds on by a neck that
 * thins and snaps. `morph`: the control itself becomes the surface, which then lies over it (give
 * the content a negative `sideOffset`, the control's height). `grow`: the control's glass grows
 * into the surface wherever it lies (below, above or beside the control) and shrinks back.
 */
export type GlassPopupOpening = 'stretch' | 'morph' | 'grow'

/**
 * With `opening: 'morph'`, which way the surface comes into place. `top`: the control is thrown
 * down and the surface comes down from above. `bottom`: the other way up.
 */
export type GlassPopupFrom = 'top' | 'bottom'

/**
 * Classes that centre a popup over its control, whatever the control's height: UI SDK keeps that
 * height on the content (`--anchor-height`), so it is pulled back by half of it and then by half
 * of its own height. Always with a transform: UI SDK places the box as if it had none, while a
 * margin it would take for its own error and undo the moment the control moves (a hover's swell).
 */
export const OVER_CENTER =
  '[position-try-fallbacks:none]! data-[side=bottom]:-translate-y-1/2 data-[side=top]:translate-y-1/2 data-[side=bottom]:[transform:translateY(calc(var(--anchor-height)*-0.5))] data-[side=top]:[transform:translateY(calc(var(--anchor-height)*0.5))]'

/**
 * The popup a control inside may anchor: GlassDropdownMenu provides it, and a GlassButtonGroup
 * under it becomes the anchor, so the menu swells out of the whole group.
 */
/**
 * And classes that lay a popup edge on edge with its control, growing away from it: pulled back
 * by the control's whole height, from whichever side it landed on.
 */
export const OVER_EDGE = 'data-[side=bottom]:[transform:translateY(calc(var(--anchor-height)*-1))] data-[side=top]:[transform:translateY(var(--anchor-height))]'

export const GlassPopupContext = createContext<GlassPopup | null>(null)

const canvasStyle = { position: 'absolute', zIndex: -1, maxWidth: 'none', pointerEvents: 'none', width: 0, height: 0 } as const

/** The surface's share of the glass: the first child of the popup's content. */
export function GlassPopupSurface({ popup: morph }: { popup: GlassPopup }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const holdRef = useRef<HTMLSpanElement>(null)
  const shadowRef = useRef<HTMLSpanElement>(null)
  useEffect(() => morph.setPanel(canvasRef.current, holdRef.current, shadowRef.current), [morph])
  return (
    <>
      <canvas ref={canvasRef} aria-hidden style={canvasStyle} />
      <span ref={holdRef} aria-hidden data-glass-hold="" />
      <span ref={shadowRef} aria-hidden data-glass-card-shadow="" />
    </>
  )
}

/** The anchor's share of the glass: the first child of the control that opens the popup. */
export function GlassPopupAnchor({ popup }: { popup: GlassPopup }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useEffect(() => popup.setTrigger(canvasRef.current), [popup])
  return (
    <>
      <GlassStyles />
      <style href="liquid-glass-popup" precedence="default">
        {CSS}
      </style>
      <canvas ref={canvasRef} aria-hidden style={canvasStyle} />
    </>
  )
}

/**
 * The label of a morphing control, coming back letter by letter the moment the surface is back in,
 * with the control's swell. `delay` (seconds) starts it that much later. Read aloud as one string.
 */
export function GlassPopupText({ children, delay = 0, className }: { children: string; delay?: number; className?: string }) {
  return (
    <span className={className}>
      <span className="sr-only">{children}</span>
      <span aria-hidden style={{ '--glass-at': `${delay}s` } as CSSProperties}>
        {Array.from(children, (char, i) => (
          <span key={i} data-glass-char="" style={{ '--glass-c': i } as CSSProperties}>
            {char}
          </span>
        ))}
      </span>
    </span>
  )
}

/** A control's children, each plain text among them in GlassPopupText: its label comes back letter by letter. */
export const spellLabel = (children: ReactNode) => Children.map(children, (child) => (typeof child === 'string' && child.trim() ? <GlassPopupText>{child}</GlassPopupText> : child))

/** One gooey popup: hand the result to its GlassPopupAnchor and GlassPopupSurface. `matchWidth` keeps the surface as wide as the anchor; `opening` picks the motion (see GlassPopupOpening) and `from` the way a morphing surface comes in (see GlassPopupFrom). */
export function useGlassPopup({ matchWidth = false, opening = 'stretch', from = 'top', tempo }: { matchWidth?: boolean; opening?: GlassPopupOpening; from?: GlassPopupFrom; tempo?: GlassTempo } = {}): GlassPopup {
  const popup = useMemo(() => createMorph(matchWidth, opening, from), [matchWidth, opening, from])
  // (Read on every frame: a change takes effect at once, with nothing made again.)
  popup.setTempo(tempo)
  return popup
}

'use client'

// GlassLayer — turns any positioned element (a button, a link, a pill) into liquid glass.
// Put it as the FIRST child of the host and mark the host with `data-glass-host`:
//
//   <a data-glass-host href="/start" className="… rounded-full px-6 h-12">
//     <GlassLayer material="clear" />
//     Get started <ArrowRight />
//   </a>
//
// The host keeps its own CSS look until the first glass frame is drawn, then the layer
// sets `data-glass-ready` and the host drops its background, border and shadow (the
// glass now draws them). Without WebGL2 nothing changes: the CSS look stays. Clear glass
// also sets `data-glass-tone="light" | "dark"` from the colour it ends up, for the text.
//
// Hover swells the glass with wobbly springs and press grows it (the host scales with it);
// `swell={false}` keeps it still, as a card's glass is. `blur` frosts what clear glass shows.
// The gooey droplet (used only by GlassActionButton): the host's direct child marked
// `data-glass-drop` sits at the end, and the glass separates around it (`apart`) or melts
// back into one body (`merged`). Switching between the two animates, and the glass swells
// once as it does under the pointer. With more than one such child (GlassSearch's layers) they
// bud off the body's end as a chain instead, each to the place its own element has (BUD in
// engine.ts). Each of those elements then carries `--glass-drop-x` (how far its droplet is from
// that place, px), `--glass-drop-size` (the droplet's size, × its own) and `--glass-drop-out`
// (how far out it is, 0–1): put them on its `translate`, `scale` and what fades in, and its
// content rides with the glass.
// Resize the host yourself, frame by frame (a spring on its height), and dispatch a
// `glass-measure` event on it each time: the glass measures again on its very next frame
// instead of waiting to be told the size changed.
// `pulse`: change it and the glass answers once, as if hovered and pressed for a moment
// (GlassActionButton does it when its action succeeds). While it does, the host carries `--glass-bend` (two numbers): put `scale: var(--glass-bend, 1)` on the
// content that should stretch with the glass. `pulseHold` (seconds) keeps it swollen longer
// before it lets go.
// Hold the glass and drag away, and it comes after the pointer a little way, stretched along the
// pull, then swings back like gel when let go (PULL in engine.ts): that is for buttons, which all
// stand on this layer. `pull={false}` keeps one in its place. The host is stretched with CSS, label
// included; the glass undoes that on its canvas and draws the stretch itself, so it stays a pill
// and bends what really lies behind it. COPY VERBATIM.
// MIT — https://github.com/bilalgursen/liquid-glass
// Graphisual fork of bd3f621 (each change is marked "(Graphisual fork)"; no constant changed):
// - Clear glass can be told that what lies behind it changed by itself (`backdropChanged`; our
//   graph moves, zooms and steps without the glass moving), so it takes a new picture of the page
//   on its next frame instead of polling every frame (`live`). What its rim mirrors is not taken
//   again for it: only on the kit's own triggers, as without `live`.
// - Clear glass can read one picture of the page shared by all of it (`setPagePicture`), kept by
//   its owner, in place of taking its own on every frame it moves. That picture leaves out all
//   glass; other glass that lies in this glass's picture (and that it has not melted into) is drawn
//   on a copy of it as the glass's own walk of the page drew it (`withGlass`), kept as long as its
//   own picture was kept (`read`).
// - The press and hover swell runs at the page's tempo (`paced`, QUICK_PACE in engine.ts): as
//   it was at `default`, faster at `quick`.
// - Changed code paths, not only hooks: the host is measured through the engine, once a frame,
//   before anything is written to the page (`engine.rectOf` in place of `getBoundingClientRect` in
//   the lens and both painters), and its border (`clientLeft`, `clientTop`) is read with its size
//   on a refresh instead of on every frame (`rimLeft`, `rimTop`).
// - `backdropChanged(true)`: the backdrop moves frame after frame, and the glass shows each change
//   on the frame the page shows it (`GlassEngine.late`). In `pageReader`, a picture that is new
//   because the board moves (`SharedPicture.live`) is copied on the same frame, and glass whose
//   only neighbours are at rest and WITH_GLASS_APART away reads it without a copy.
// - One rule in GLASS_CSS: `[data-glass-pull]{touch-action:none}` (see `claim` in engine.ts).

import { isValidElement, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'

import { drawAround, drawDom } from './dom-snapshot'
import { tallyUp } from './lane/tally'
import {
  BUD,
  DESIGN_HEIGHT,
  PULL,
  SPRINGS,
  TEMPO_CSS,
  clamp,
  cohesionSoftness,
  getGlassEngine,
  inView,
  undrawn,
  glassSurface,
  lerp,
  mixRgb,
  rgbCss,
  smooth,
  stepSpring,
  surfaceColorOf,
  onGlassTempo,
  paced,
  QUICK_PACE,
  tempoOf,
  type GlassEngine,
  type GlassTempo,
  type GlassView,
  type Rgb,
  type GlassIn,
  type SharedPicture,
  type Spring,
} from './engine'

export type GlassMaterial = 'clear' | 'tinted'
export type GlassDroplet = 'none' | 'apart' | 'merged'

/**
 * Fine-tuning of the glass. Read on every frame: changing a value redraws the glass without
 * rebuilding it, so it can follow a slider. Colours and frost apply to clear glass.
 */
export type GlassOptics = {
  /** Tint colour, any CSS colour. Default: white on a light page, black on a dark one. */
  tintColor?: string
  /** A line just inside the rim: its colour, opacity (0–1, default 0: none) and width in px (default 1). */
  borderColor?: string
  borderAlpha?: number
  borderWidth?: number
  /** An outline on the very edge of clear glass, outside that line: its colour (default black), opacity (0–1, default 0: none) and width in px (default 1). */
  outlineColor?: string
  outlineAlpha?: number
  outlineWidth?: number
  /** With `blur`: how much of the frost shows over the sharp bend (0–1, default 1). */
  frostMix?: number
  /** With `blur`: × the frost at the rim, where the glass bends (default 1). */
  frostEdge?: number
  /** Saturation of what shows through the glass (default 1; 1.5 = more vivid, 0 = grey). */
  saturation?: number
  /** Without frost: blur of the clear glass in its middle and at its rim, in mip levels (default 0.35 and 2.2). */
  clearBlur?: number
  clearBlurEdge?: number
  /** The bend at the rim, × the kit's own (default 1). */
  refraction?: number
  /**
   * How the rim bends. `edge` (default): along the rim, as deep as the bevel. `radial`: towards
   * the centre, by 6.5% of the viewport × `refraction`, fading over half the glass (`bendCurve`
   * sets how fast, `bendDepth` how far), and the frost blurs the bent picture: the SVG card's rim.
   * `bezel`: straight in from the rim, as light bends through a rounded bezel (Glisse's glass,
   * github.com/0kzh/glisse, MIT). `bendDepth` is then the bevel's width as a share of half the
   * glass's shorter side (0–1; 1 is a dome: a lens; left out: 0.3 of the shorter side, 36px at
   * most), `refraction` how far the rim bends as a share of that width (default 2; half of it is
   * the pull at the very edge; below 0 it bends the other way), `dispersion` how far the colours
   * split (default 0.6) and `zoom` how much the middle magnifies. `bendCurve` and `magnify` are unused.
   */
  bendMode?: 'edge' | 'radial' | 'bezel'
  /** × how far in from the rim the bend reaches (default 1). */
  bendDepth?: number
  /** How sharply the bend falls off from the rim inwards, an exponent (default 1.6; higher = tighter to the rim). */
  bendCurve?: number
  /** Colour split at the rim (default 0.12). */
  dispersion?: number
  /** Magnification of the middle (default 0). */
  magnify?: number
  /** With `bendMode: 'bezel'`: how many times larger the glass shows what is behind it, about its centre (default 1). */
  zoom?: number
  /** With `bendMode: 'bezel'`: the light on the rim, 0–1 (default 0): a white line 1.2px wide, lit from the upper left and, as its echo, the lower right. */
  rimShine?: number
  /** Light on the glass, all of it (default 1). */
  light?: number
  /** × the rim light (default 1) and × its line's thickness (default 1). */
  rim?: number
  rimWidth?: number
  /** × the width of the bevel that shades the rim (default 1). */
  bevel?: number
  /** × the fresnel glow, inner shading, top reflection and warm caustic (each default 1). */
  fresnel?: number
  inner?: number
  reflection?: number
  caustic?: number
  /** Clear glass: × what the rim mirrors of the page around it, where a colourful neighbour lights the rim that faces it (default 1, 0 = nothing). Tinted glass mirrors nothing. */
  mirror?: number
  /** The rim light leans towards the cursor (default true). */
  cursorLight?: boolean
  /** The drop shadow: × its strength, softness and offset (each default 1). */
  shadow?: number
  shadowSoftness?: number
  shadowOffset?: number
  /** `true`: the drop shadow begins right at the glass's edge, as a card's does. By default it comes up a little way off the edge. */
  shadowFlush?: boolean
  /** Dark glass (on a dark page): its own tint cover (in place of `tint`), tint colour (in place of black; `tintColor` still wins) and rim line. Unset values follow the rest. */
  dark?: { tint?: number; tintColor?: string; borderColor?: string; borderAlpha?: number; outlineColor?: string; outlineAlpha?: number }
}

export type GlassLayerProps = {
  /**
   * `clear`: transparent glass that bends the page behind it (default).
   * `tinted`: glass painted in the host's own CSS background colour, with light and shadow.
   */
  material?: GlassMaterial
  /**
   * The host's `[data-glass-drop]` child as a gooey droplet: `apart` (separated; it melts in
   * while pressed) or `merged` (one body). Changing it animates the split or the merge. Default `none`.
   */
  droplet?: GlassDroplet
  /** Clear glass: how much of the tint covers the backdrop (0 = invisible, 1 = solid). */
  tint?: number
  /** Clear glass: frost the backdrop with a blur of this many px, like CSS `blur()` (default 0: sharp). */
  blur?: number
  /** Clear glass: CSS selector of the ancestor whose content is refracted (default: the page). */
  backdrop?: string
  /** Clear glass: repaint the backdrop every frame (for animated content behind the glass). */
  live?: boolean
  /**
   * Clear glass that travels or grows over a still page (an accordion's tiles): the picture of
   * the page is taken this many px wider on every side, and the glass keeps reading from it
   * for as long as it stays inside, instead of picturing the page again on every frame it
   * moves. Default 0: a picture the size of the glass. Glass that only travels one way takes its
   * room that way alone (`{ y: 256 }`: up and down, as a stack of tiles does): the picture is that
   * much smaller. Glass that travels sideways but keeps its width (a toast under a swipe) says
   * `fixedWidth`: its canvas then ends 8 px past the glass, with no columns to spare beside it.
   */
  slack?: number | { x?: number; y?: number; fixedWidth?: boolean }
  /** Clear glass: CSS selector of elements left out of what it bends (glass that moves alongside it). */
  except?: string
  /** Listen for hover/press on this ancestor instead of the host (e.g. a whole card link). */
  trigger?: string
  /** Turn the glass off and keep the host's CSS look. */
  disabled?: boolean
  /** Swell on hover and grow when pressed (default). `false` keeps the glass still under the pointer. */
  swell?: boolean
  /**
   * Change it (a counter) and the glass answers once: it swells as if hovered and pressed for a
   * moment. Meanwhile the host has `--glass-bend`, for content that
   * stretches with it (`scale: var(--glass-bend, 1)`). Nothing happens on mount, or under reduced motion.
   */
  pulse?: unknown
  /** How long a pulse stays swollen before it lets go, in seconds (default 0.16: a nod). */
  pulseHold?: number
  /**
   * Hold the glass and drag: it follows the pointer a little way through a rubber band (small glass
   * from where it was pressed, larger glass once the pointer is past its edge), stretches along the
   * pull and thins across it, and swings back like gel when let go. The host is moved and scaled
   * with CSS `translate` and `scale`, content included. Default `true`; `false` keeps the glass in
   * its place. Glass that does not swell (`swell={false}`) is never pulled.
   */
  pull?: boolean
  /**
   * Shade the glass as if it were this tall, in px (default: its own height). Glass that grows
   * (GlassSearch's field opening into its results) keeps the rim, the bend and the shadow of the
   * height it has at rest.
   */
  restHeight?: number
  /** Fine-tuning: tint colour, a rim line, frost mix, bend, light and shadow (see GlassOptics). */
  optics?: GlassOptics
}

/** Size of the hover/press response. Matches the kit's Button. */
const PRESS_SCALE = 1.08
const HOVER_SCALE = 1.04
const HOVER_GROW = 0.08
const MAX_GROW_PX = 6
/** Gap between the separated droplet and the body, as a share of the height. */
const DROPLET_GAP = 0.25
const lightOf = new WeakMap<Element, () => void>()
/**
 * Lights the glass layer of this host once, at its centre, with no press behind it: for glass
 * that has landed by itself (an item that has opened). A button takes the light of a press, a
 * surface the soft light of a choice (the engine's rule, above GLOW). Nothing where there is no glass.
 */
export const lightGlass = (host: Element) => lightOf.get(host)?.()

/**
 * (Graphisual fork) Clear glass over a backdrop that changes by itself is told so (`backdropChanged`):
 * each glass then takes a new picture of the page on its next frame. What its rim mirrors is left
 * as the kit leaves it without `live`: taken again only on the kit's own triggers (a refresh, a new
 * size), not when the backdrop moves.
 */
const backdropWatchers = new Set<() => void>()
/** (Graphisual fork) For glass that stands on no GlassLayer (a popup's control and surface): told of `backdropChanged` as a layer's glass is. Returns how to stop. */
export function watchBackdrop(watcher: () => void) {
  backdropWatchers.add(watcher)
  return () => {
    backdropWatchers.delete(watcher)
  }
}
/** (Graphisual fork) Clear glass told when another glass's host looks different (`hostChanged`). */
const hostWatchers = new Set<(host: Element, since: number) => void>()
/**
 * (Graphisual fork) A glass's host looks different with nothing of its glass drawn differently: a
 * surface written inside it (a menu out of a toolbar) has left the page, or its glass is shown for
 * the first time (the plain look under it goes). Clear glass whose copy of the page drew that host
 * copies it again once the glass in its copy has come to rest (`pageReader`'s `lost`). `since`:
 * the host looked otherwise only from then on (when the surface came): a copy made before is as
 * the host is now, and is kept. The host
 * stood where it stood and drew nothing new, so the copy was kept: a bar beside the toolbar showed
 * the menu as it was in its glass, or the plain look's rim of a glass that came late, until
 * something else made it copy again.
 */
export function hostChanged(host: Element, since = -Infinity) {
  for (const watcher of [...hostWatchers]) watcher(host, since)
}
/**
 * (Graphisual fork) What lies behind the glass has changed: every clear glass pictures the page again.
 * `moving`: it changes frame after frame (a node dragged under a bar): the glass shows each change on
 * the frame the page shows it, not one later (`GlassEngine.late`).
 */
export function backdropChanged(moving = false) {
  for (const watcher of backdropWatchers) watcher()
  if (moving && backdropWatchers.size) getGlassEngine()?.late()
}

/**
 * (Graphisual fork) A picture of the page that every clear glass reads, kept by its owner: given the
 * part of the viewport a glass's canvas covers (CSS px) and the scale it is drawn at, it returns a
 * picture that holds that part, or null for the glass to picture the page itself. The owner leaves
 * all glass out of it and keeps it current (`backdropChanged` and the like). `group`: pictures of
 * one group are kept apart from the others' (a popup's surface reads `'popup'`: a large part of
 * the page, which the bars' own picture is not made to hold).
 */
export type PagePicture = (box: { left: number; top: number; width: number; height: number }, dpr: number, group?: string) => SharedPicture | null
let pagePicture: PagePicture | null = null
/** (Graphisual fork) Clear glass reads this picture of the page from its next frame on; null: each pictures the page itself. */
export function setPagePicture(picture: PagePicture | null) {
  pagePicture = picture
  // (Without it, no glass reads a copy of it any more: `pageReader`.)
  if (!picture) for (const m of [...mixes]) letGo(m)
  backdropChanged()
}
/** (Graphisual fork) Tells the engine that a canvas a `PagePicture` returned is no longer used: its texture is let go of. */
export function forgetPicture(canvas: HTMLCanvasElement) {
  getGlassEngine()?.forget(canvas)
}
/**
 * (Graphisual fork) How often (ms) glass that has other glass in its picture of the page draws that
 * glass on the shared picture again while that other glass changes: as often as it pictured the
 * page itself (REPAINT_EVERY in the engine, the 120 ms of `aged` below). While nothing in the
 * picture changes it is kept (see `pageReader`).
 */
const WITH_GLASS_EVERY = 120
/** (Graphisual fork) Other glass at rest this far (CSS px, body to body) from a glass is left out of its picture while the board moves (see `pageReader`). */
const WITH_GLASS_APART = 4
/** How far apart two boxes are (0: they touch or overlap). */
const apart = (a: { left: number; top: number; right: number; bottom: number }, b: { left: number; top: number; right: number; bottom: number }) =>
  Math.hypot(Math.max(a.left - b.right, b.left - a.right, 0), Math.max(a.top - b.bottom, b.top - a.bottom, 0))
/** (Graphisual fork) The most copies kept at a time; past it, the one read longest ago is let go of (and made again if its glass draws). */
const WITH_GLASS_MOST = 12
/** How far (CSS px, each side) a copy for glass that reads all of its box grows past the box, to hold a box that sways. */
const WITH_GLASS_SWAY = 6
/**
 * (Graphisual fork, "glass riding on moving glass") Glass that lies on other glass (`GlassIn.under`:
 * a key on a frosted sheet) rides with it while it moves or is resized: it keeps the copy it has,
 * read where it lay on that glass, and takes a new one once the glass under it has been still this
 * long (ms). Pictured again on every frame of the move, a key cost a picture of the page, a walk
 * of the sheet and a hand-over to the worker each time, for a picture that rides along anyway.
 */
const RIDE_SETTLE = 120
type Mixed = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D | null; used: number; engine: GlassEngine; gone: () => void }
const mixes = new Set<Mixed>()
let mixUse = 0
/** When a glass last took a new copy because other glass in it had changed, and how long (ms) the next one waits: under a frame. */
let copiedAt = 0
const ONE_A_FRAME = 8

/** (Graphisual fork) What a glass reads of the page through `pageReader`: a part of the viewport (CSS px). */
type PageBox = { left: number; top: number; width: number; height: number }
/**
 * (Graphisual fork) One glass's reading of the shared picture of the page (`setPagePicture`), for
 * `refraction.picture`: the picture that holds `box`, kept between frames and between the glass's
 * comings and goings for as long as nothing in it has changed.
 *
 * The shared picture leaves out all glass. A picture a glass takes itself leaves out only itself
 * (and the glass it melts into): other glass that lies in it is drawn on a copy of the shared
 * picture, as that walk of the page drew it (its glass and what it holds, its icons in the colours
 * they have now), cut to the glass's box. The copy is made again only when the shared picture is a
 * new one, what the glass reads has moved out of the copy, or the other glass in it has changed (moved,
 * or drawn a frame that differs): then at most every WITH_GLASS_EVERY, as the glass pictured the
 * page itself.
 *
 * `group`: which of the owner's pictures it reads (the owner keeps those of a group apart).
 * `leaveOut`: other glass that is no part of the picture (a popup's own control).
 * `skip`: what is left out of other glass as it is drawn. `changed`: something in the copy has
 * changed by itself (an icon has loaded): the glass is to draw again. `later`: its copy is made
 * again on the next frame, not this one (one glass a frame takes a new copy for other glass that
 * has changed: two side by side, each with the pressed bar below them in its picture, took theirs
 * on the same frame): the glass is to be drawn again then.
 */
export function pageReader(
  engine: GlassEngine,
  view: () => GlassView | null,
  how: { group?: string; leaveOut?: (host: Element) => boolean; skip?: (el: Element) => boolean; changed: () => void; later: () => void },
) {
  let mixed: Mixed | null = null
  /** The copy: of which shared picture, where in the viewport, with what other glass, and when. */
  let from: SharedPicture | null = null
  let area: PageBox = { left: 0, top: 0, width: 0, height: 0 }
  let held: GlassIn[] = []
  let at = 0
  let version = 0
  /** Where the copy's corner lay in the viewport when it was made (CSS px). */
  let x0 = 0
  let y0 = 0
  let again = false
  let scrolled = false
  /** (Riding) Where the glass under this one was at the last reading, when it last moved, and the reading that follows its rest. */
  let carriers = ''
  let carriedAt = -Infinity
  let rest = 0
  /**
   * (Graphisual fork, "glass riding on moving glass") The copy as it rides: the glass under this
   * one (`under`) has moved or been resized since the copy was made, all of it by the same way, it
   * moved within RIDE_SETTLE, and what the glass reads still lies in the copy where that glass was.
   * Null: no ride (nothing under it, or it is where it was, or it has come to rest).
   */
  const ride = (all: GlassIn[], reading: PageBox, box: PageBox, scale: number): SharedPicture | null => {
    if (!mixed || !from || again) return null
    let dx = 0
    let dy = 0
    let carried = false
    let moved = false
    let now = ''
    for (const h of held) {
      if (!h.under) continue
      const o = all.find((a) => a.host === h.host)
      if (!o || !o.under) return null
      const mx = o.left - h.left
      const my = o.top - h.top
      if (carried && (Math.abs(mx - dx) > 0.5 || Math.abs(my - dy) > 0.5)) return null
      dx = mx
      dy = my
      carried = true
      if (Math.abs(mx) > 0.25 || Math.abs(my) > 0.25 || Math.abs(o.width - h.width) > 0.25 || Math.abs(o.height - h.height) > 0.25) moved = true
      now += `${o.left.toFixed(1)}|${o.top.toFixed(1)}|${o.width.toFixed(1)}|${o.height.toFixed(1)};`
    }
    if (!carried) return null
    const time = performance.now()
    if (now !== carriers) {
      carriers = now
      carriedAt = time
    }
    if (!moved || time - carriedAt >= RIDE_SETTLE || !inArea({ left: reading.left - dx, top: reading.top - dy, width: reading.width, height: reading.height })) return null
    // It is looked at again once the glass under it has had time to come to rest.
    clearTimeout(rest)
    rest = window.setTimeout(how.changed, RIDE_SETTLE - (time - carriedAt) + 4)
    tallyUp('mix:ride')
    mixed.used = ++mixUse
    return { canvas: mixed.canvas, version, scale, x: box.left - dx - x0, y: box.top - dy - y0 }
  }
  /** The shared picture's version a new copy has waited a frame for. */
  let waited = -1
  /**
   * The other glass in the box is as it was drawn on the copy. (Graphisual fork) Glass that stands
   * where it stood, its body WITH_GLASS_APART or more from this one's (`body`), counts as that
   * however it is drawn now: all it adds to this glass's picture is the far edge of its soft
   * shadow, the same whatever it shows (as for `mix:apart` in `read`). A key on a panel copied
   * its picture again on every frame that a bar across the page drew a new light.
   */
  /** (Graphisual fork) The other glass in the box this glass reads (`part`: the part of it it bends). */
  const othersIn = (box: PageBox, part: PageBox | null | undefined) => {
    const reads = view()
    const all = reads ? engine.glassIn(reads, box) : []
    const inPart = (o: GlassIn) => !part || (o.left + o.width > box.left + part.left && o.left < box.left + part.left + part.width && o.top + o.height > box.top + part.top && o.top < box.top + part.top + part.height)
    return { all, others: all.filter((o) => !how.leaveOut?.(o.host) && inPart(o)) }
  }
  /** The other glass is as the copy has it: in the same places, and drawn no differently. */
  const asHeld = (others: GlassIn[]) =>
    others.length === held.length &&
    others.every((o) => {
      const was = held.find((h) => h.host === o.host)
      return !!was && o.changed === was.changed && Math.abs(o.left - was.left) < 0.25 && Math.abs(o.top - was.top) < 0.25 && Math.abs(o.width - was.width) < 0.25 && Math.abs(o.height - was.height) < 0.25
    })
  /** Looks again once all glass is still (`look`). */
  const settle = () => engine.still(look)
  const look = () => {
    if (!looked || (!stale && asHeld(othersIn(looked.box, looked.part).others))) return
    recheck = true
    how.later()
  }
  const same = (others: GlassIn[], body: DOMRect | null) => {
    drift = false
    return (
      others.length === held.length &&
      others.every((o) => {
        const was = held.find((h) => h.host === o.host)
        if (!was || Math.abs(o.left - was.left) >= 0.25 || Math.abs(o.top - was.top) >= 0.25 || Math.abs(o.width - was.width) >= 0.25 || Math.abs(o.height - was.height) >= 0.25) return false
        if (o.changed === was.changed) return true
        if (!body || !o.shows || apart(o.shows, body) < WITH_GLASS_APART) return false
        drift = true
        return true
      })
    )
  }
  /**
   * (Graphisual fork) The look again. A copy may hold other glass that was on its way: one made with
   * other glass in it, one kept by `same` although that glass was drawn again (it stands apart, but
   * what the copy drew of it, a toolbar's keys swaying as a menu closes into it, may have moved), one
   * kept as made less than `WITH_GLASS_EVERY` ago, one read past a moving board (`mix:apart`), or one
   * of a host that has since changed (`lost`). Then, once all glass is still (the engine's first
   * frame with nothing on its way, `GlassEngine.still`; after a moving board, once it has been still
   * for `WITH_GLASS_EVERY` too, `settling`), the glass draws once more (`recheck`) and copies again
   * if the other glass was drawn again or moved since the copy (or the board moved, or the host
   * changed); else nothing at all. Looked at while that glass moves, the copy was made again on
   * every look, and a phone's menu cost several copies and pictures more as it closed. Kept as it was, a bar beside a
   * toolbar showed the toolbar's keys where they stood mid-motion, a dark band along its lower edge,
   * and the Notebook's step bar a piece of the Copy link pop-up as it went back in.
   */
  let settling = 0
  let recheck = false
  /** The copy is known to be out of date (a host in it changed, or it was read past a moving board). */
  let stale = false
  /** Where the glass last read (for the look without a frame), and what the other glass there was then. */
  let looked: { box: PageBox; part: PageBox | null } | null = null
  let drift = false
  /**
   * The copy holds what the glass reads now (`reads`: the part of its box it can read, or all of
   * the box). A box that has moved a little reads the copy it has from another place: nothing is
   * copied or handed over for it.
   */
  const inArea = (reads: PageBox) =>
    reads.left > area.left - 0.25 && reads.top > area.top - 0.25 && reads.left + reads.width < area.left + area.width + 0.25 && reads.top + reads.height < area.top + area.height + 0.25
  /**
   * The area a new copy holds: the glass's box. For glass that reads all of its box (a popup's
   * panel, which sways and stretches by a px or two as it opens), the box and the area of the copy
   * before it together, while they differ by no more than WITH_GLASS_SWAY on any side: the copy
   * comes to hold all the panel sways over, and is made once for it.
   */
  const areaFor = (box: PageBox, whole: boolean, grows: boolean): PageBox => {
    if (!whole || !grows) return { ...box }
    const left = Math.min(box.left, area.left)
    const top = Math.min(box.top, area.top)
    const right = Math.max(box.left + box.width, area.left + area.width)
    const bottom = Math.max(box.top + box.height, area.top + area.height)
    const near = box.left - left <= WITH_GLASS_SWAY && box.top - top <= WITH_GLASS_SWAY && right - box.left - box.width <= WITH_GLASS_SWAY && bottom - box.top - box.height <= WITH_GLASS_SWAY
    return near ? { left, top, width: right - left, height: bottom - top } : { ...box }
  }
  const copy = (base: SharedPicture, bandLeft: number, bandTop: number, box: PageBox, others: GlassIn[]): boolean => {
    if (!mixed) {
      const canvas = document.createElement('canvas')
      const made: Mixed = { canvas, ctx: canvas.getContext('2d'), used: 0, engine, gone: () => void (mixed = null) }
      mixed = made
      mixes.add(made)
      if (mixes.size > WITH_GLASS_MOST) {
        let oldest: Mixed | null = null
        for (const m of mixes) if (m !== made && (!oldest || m.used < oldest.used)) oldest = m
        if (oldest) letGo(oldest)
      }
    }
    const c = mixed.ctx
    if (!c) return false
    const k = base.scale
    // Whole device pixels of the shared picture: it is copied, not resampled.
    const sx = Math.max(0, Math.floor((box.left - bandLeft) * k))
    const sy = Math.max(0, Math.floor((box.top - bandTop) * k))
    const cw = Math.max(1, Math.min(Math.ceil(box.width * k) + 2, base.canvas.width - sx))
    const ch = Math.max(1, Math.min(Math.ceil(box.height * k) + 2, base.canvas.height - sy))
    if (mixed.canvas.width !== cw || mixed.canvas.height !== ch) {
      mixed.canvas.width = cw
      mixed.canvas.height = ch
    }
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.clearRect(0, 0, cw, ch)
    c.drawImage(base.canvas, sx, sy, cw, ch, 0, 0, cw, ch)
    // From here on in CSS px of the viewport.
    c.setTransform(k, 0, 0, k, -bandLeft * k - sx, -bandTop * k - sy)
    area = box
    for (const g of others)
      drawDom(c, g.host, {
        origin: { left: 0, top: 0 },
        region: { left: box.left, top: box.top, right: box.left + box.width, bottom: box.top + box.height },
        // (Glass this one lies on is drawn at full strength: this glass fades with it. See `solid`.)
        solid: g.under,
        skip: (el) => el.hasAttribute('data-glass-skip') || !!how.skip?.(el),
        onStale: () => {
          again = true
          how.changed()
        },
      })
    version++
    tallyUp('mix')
    x0 = bandLeft + sx / k
    y0 = bandTop + sy / k
    return true
  }
  return {
    read: (box: PageBox, dpr: number, part?: PageBox | null): SharedPicture | null => {
      // (`part`: what of the box the glass bends and blurs the picture in, from the box's corner, as the engine gives it.)
      if (!pagePicture) return null
      // The other glass in the glass's box.
      const reads = view()
      // (Glass that lies in the box but not in the part of it this glass can read is none to it: drawn on the copy or not, it shows the same.)
      const { all, others } = othersIn(box, part)
      // (Riding on glass that moves, it reads the copy it has: the page is not asked for a picture.)
      const riding = from && ride(all, part ? { left: box.left + part.left, top: box.top + part.top, width: part.width, height: part.height } : box, box, from.scale)
      if (riding) return riding
      looked = { box, part: part ?? null }
      const checking = recheck
      recheck = false
      const body = reads ? engine.rectOf(reads) : null
      const base = pagePicture(box, dpr, how.group) ?? null
      if (!base) return null
      const bandLeft = box.left - base.x
      const bandTop = box.top - base.y
      if (!others.length && !held.length) {
        from = null
        return base
      }
      // The board is moving (`live`), and every other glass in the box is at rest, its body
      // WITH_GLASS_APART or more from this one's: the glass reads the shared picture itself, as
      // glass with no other in its box does. All that such glass adds to the picture is the far
      // edge of its soft shadow (a few levels in the rim, measured), and a copy for it on every
      // frame of a drag, glass by glass, is most of a frame on a phone. The copy is kept for when
      // the board is still again.
      if (base.live && reads && others.every((o) => !!o.shows && apart(o.shows, engine.rectOf(reads)) >= WITH_GLASS_APART)) {
        tallyUp('mix:apart')
        // (Graphisual fork) And it looks again once the board is still: nothing else draws it then.
        stale = true
        clearTimeout(settling)
        settling = window.setTimeout(settle, WITH_GLASS_EVERY)
        return base
      }
      const now = performance.now()
      const reading = part ? { left: box.left + part.left, top: box.top + part.top, width: part.width, height: part.height } : box
      if (scrolled) again = true
      scrolled = false
      drift = false
      let alike = true
      let kept =
        !again &&
        !!mixed &&
        !!from &&
        from.canvas === base.canvas &&
        from.version === base.version &&
        inArea(reading) &&
        ((alike = same(others, body)) || now - at < WITH_GLASS_EVERY)
      // (At that later look: the copy is made again if the other glass was drawn again since it was made.)
      if (kept && checking && (stale || !asHeld(others))) {
        kept = false
        again = true
      }
      if (kept && (drift || !alike)) settle()
      if (!kept) {
        // Only the shared picture is a new one (the page changed under the glass, and was pictured
        // again on this frame): the copy is made on the next frame, not on top of that picturing.
        // The glass reads the copy it has for one frame more (it is AGE old at most as it is).
        // Not when the picture is a new one because the board moves (`live`): the next frame
        // brings another, and another, and a copy that waited for each would show none of them
        // until the board came to rest (a node dragged under a bar stood still in its glass).
        const based = !again && !base.live && !!mixed && !!from && from.canvas === base.canvas && from.version !== base.version && inArea(reading) && others.length > 0
        if (based && waited !== base.version) {
          waited = base.version
          how.later()
          mixed!.used = ++mixUse
          return { canvas: mixed!.canvas, version, scale: base.scale, x: box.left - x0, y: box.top - y0, left: x0, top: y0, hole: base.hole }
        }
        // Only the other glass in it has changed: one such copy a frame (see `later`).
        const others0 = !again && !!mixed && !!from && from.canvas === base.canvas && from.version === base.version && others.length > 0
        if (others0 && now - copiedAt < ONE_A_FRAME && inArea(reading)) {
          how.later()
          mixed!.used = ++mixUse
          return { canvas: mixed!.canvas, version, scale: base.scale, x: box.left - x0, y: box.top - y0, left: x0, top: y0, hole: base.hole }
        }
        if (others0) copiedAt = now
        tallyUp(again ? 'mix:again' : !mixed || !from ? 'mix:new' : from.canvas !== base.canvas || from.version !== base.version ? 'mix:base' : !inArea(reading) ? 'mix:left' : others.some((o) => held.some((h) => h.host === o.host && h.changed !== o.changed)) ? 'mix:others:drawn' : 'mix:others:moved')
        again = false
        stale = false
        // (Graphisual fork) And a copy made now, while the other glass in it may be on its way (not
        // one made at a look, once it stood still).
        if (others.length && !checking) settle()
        if (!others.length) {
          // (No other glass in it any more: the shared picture as it is.)
          held = []
          from = null
          return base
        }
        if (!copy(base, bandLeft, bandTop, areaFor(box, !part, !!from && from.canvas === base.canvas && from.version === base.version), others)) return base
        from = base
        held = others.map((o) => ({ ...o }))
        at = now
      }
      if (!mixed) return base
      mixed.used = ++mixUse
      return { canvas: mixed.canvas, version, scale: base.scale, x: box.left - x0, y: box.top - y0, left: x0, top: y0, hole: base.hole }
    },
    /** (Graphisual fork) A host of other glass that the copy drew looks different (`hostChanged`): the copy is made again once that glass stands still. */
    lost: (host: Element, since: number) => {
      if (at < since || !held.some((h) => h.host === host)) return
      stale = true
      settle()
    },
    /** The glass is gone for good: its copy is let go of. */
    /** (Graphisual fork) A box has scrolled inside other glass that lies in the copy: the next copy is made whatever it holds (after a ride, if it rides). */
    scrolled: () => {
      if (held.length) scrolled = true
    },
    dispose: () => {
      clearTimeout(rest)
      clearTimeout(settling)
      looked = null
      if (mixed) letGo(mixed)
    },
  }
}
function letGo(m: Mixed) {
  mixes.delete(m)
  m.gone()
  m.engine.forget(m.canvas)
  m.canvas.width = m.canvas.height = 0
}

/** A pulse: the glass swells as if hovered and pressed for this long (seconds, unless `pulseHold` says otherwise), then lets go. */
const PULSE = 0.16
/** A droplet melting in: the glass nods once it is this far in (0–1 of the way out). */
const NOD_AT = 0.15
/** Already hovered, its hover swell is at rest: the pulse pushes its width and height instead (per second). */
const PULSE_KICK = { x: 24, y: 20 }
/**
 * During a pulse the content stretches with the glass, each way by this much of what the pulse
 * adds to the glass's swell that way (`--glass-bend`). It comes in and fades at these rates (per second).
 * Held swollen, the content does not stay stretched: it evens out at `even`, and as the glass
 * lets go it follows at `back` (per second).
 */
const PULSE_BEND = { amount: 0.5, in: 30, out: 5, even: 4, back: 12 }

/**
 * Glass with room in its picture of the page (`slack`) that has come to rest away from where
 * the picture was taken takes one where it now is, `after` ms after it was last drawn. A
 * picture of the page is the most a frame of glass can cost, so none is taken while any such
 * glass still moves (a tile that has come to rest waits for the others), and no two glasses
 * take theirs on the same frame: `apart` ms lie between one and the next.
 */
const SETTLE = { after: 120, apart: 50 }
/** When the next of those pictures may be taken, and when glass with room in its picture last moved. */
let settleFrom = 0
let movedAt = 0
/**
 * Asks for a picture of the page once things have come to rest (SETTLE): `take` runs when no
 * glass with room in its picture still moves and no other glass has just taken its own. `hold`
 * is given the timer each time one is set, and 0 once `take` has run: clear it to call the
 * picture off. (GlassPopup's surfaces ask through it too: one queue for the page.)
 */
export function whenSettled(hold: (timer: number) => void, take: () => void) {
  const settle = () => {
    const wait = Math.max(settleFrom, movedAt + SETTLE.after) - performance.now()
    if (wait > 0) return hold(window.setTimeout(settle, wait))
    settleFrom = performance.now() + SETTLE.apart
    hold(0)
    take()
  }
  hold(window.setTimeout(settle, SETTLE.after))
}
/**
 * Glass that grows frame by frame (`slack`: an accordion's tile opening) would get a canvas of a
 * new size on every one of those frames: a new backing store, new textures, and a box for the
 * page to lay out again. Its canvas grows by this many px at a time instead, upwards: the rows
 * it has to spare lie above the glass, clear. (Room above the start of a page is never scrolled
 * to, and the glass keeps its place from the canvas's bottom, where its pictures are anchored:
 * it is drawn the same to the pixel.)
 */
const GROW = 24
/**
 * Glass that grows sideways too (room beside it in its picture: an accordion's pill opening into
 * its card) keeps its canvas's width to steps of this many px, the same way: the columns it has
 * to spare lie past the glass's right edge, clear, and the glass keeps its place from the
 * canvas's left. Glass that never changes width has no use for them (`slack.fixedWidth`), and
 * they are in the way where it stands at the edge of a screen: iOS counts what reaches past the
 * right edge of the viewport into the page's width, even from glass that is pinned to it (a
 * toast), and the whole page can then be dragged sideways.
 */
const GROW_WIDE = 128

/** The CSS the glass relies on. Rendered once per page by <GlassStyles /> (React 19 dedupes it). */
export const GLASS_CSS = `
${TEMPO_CSS}
/* Layered, so a utility class on the host (absolute, fixed) still wins over relative. */
@layer components{:where([data-glass-host]){position:relative;isolation:isolate}}
/* Unlayered on purpose: once the glass draws, it must beat the host's own fill utilities. */
/* No grey flash on a tap: the glass answers the press itself. */
[data-glass-host],[data-glass-anchor]{-webkit-tap-highlight-color:transparent}
/* (Graphisual fork) Glass that is pulled (the engine marks its host, see \`claim\` in engine.ts) takes a finger's drag for itself. */
[data-glass-pull]{touch-action:none}
[data-glass-host][data-glass-ready]{background:transparent!important;border-color:transparent!important;box-shadow:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important}
@keyframes glass-marquee{to{transform:translateX(-50%)}}
[data-glass-marquee]{animation:glass-marquee var(--glass-marquee-duration,5s) linear infinite}
/* Swapped labels and icons rise from a soft blur; a check draws itself in. */
@keyframes glass-in{from{opacity:0;filter:blur(3px);transform:translateY(4px)}}
[data-glass-in]{animation:glass-in var(--glass-swap-time,.38s) var(--glass-swap-ease,cubic-bezier(.2,.8,.2,1)) both}
/* What a button says changes letter by letter, each letter out of a blur and the dark (GlassSwap). */
@keyframes glass-letter{from{opacity:0;filter:blur(10px) brightness(0)}}
[data-glass-letter]{animation:glass-letter var(--glass-letter-time,.4s) var(--glass-letter-ease,ease-out) both;animation-delay:calc(var(--glass-c,0) * .01s)}
@keyframes glass-draw{from{stroke-dashoffset:25}}
[data-glass-draw]{stroke-dasharray:25;animation:glass-draw .42s cubic-bezier(.65,0,.35,1) .12s both}
@keyframes glass-spin{to{transform:rotate(1turn)}}
[data-glass-spin]{animation:glass-spin .8s linear infinite}
[data-glass-ready] [data-glass-fallback]{visibility:hidden}
/* A hidden fallback stops moving too. Its marquee ran on unseen, on the main thread, and made the browser work out the page's layers again on every frame of anything else on the page. */
[data-glass-ready] [data-glass-fallback] [data-glass-marquee]{animation:none}
/* Reduced motion keeps what is not movement: a swap fades, a spinner breathes instead of turning. */
@keyframes glass-fade{from{opacity:0}}
@keyframes glass-breathe{50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){[data-glass-marquee],[data-glass-draw]{animation:none}[data-glass-in],[data-glass-letter]{animation:glass-fade .15s ease-out both}[data-glass-spin]{animation:glass-breathe 1.6s ease-in-out infinite}}
`

/**
 * Whether two things a button shows look the same: the same text, or the same element with the
 * same look (its type and key, what it is given that is plain text or a number, an `icon` it is
 * handed, and what is inside it). Handlers, styles and other objects are made again on every
 * render and say nothing about the look: they are not read.
 */
function sameLook(a: ReactNode, b: ReactNode): boolean {
  if (Object.is(a, b)) return true
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((item, i) => sameLook(item, b[i]))
  if (!isValidElement(a) || !isValidElement(b)) return false
  if (a.type !== b.type || a.key !== b.key) return false
  const pa = a.props as Record<string, unknown>
  const pb = b.props as Record<string, unknown>
  for (const key of new Set([...Object.keys(pa), ...Object.keys(pb)])) {
    const x = pa[key]
    const y = pb[key]
    if (key === 'children') {
      if (!sameLook(x as ReactNode, y as ReactNode)) return false
    } else if (key === 'icon' || ((x === null || typeof x !== 'object') && typeof x !== 'function') || ((y === null || typeof y !== 'object') && typeof y !== 'function')) {
      if (!Object.is(x, y) && !(typeof x === 'function' && typeof y === 'function')) return false
    }
  }
  return true
}

/**
 * What a button says or shows, changing as it does in every glass button: when it becomes
 * something else, plain text comes in letter by letter, each letter out of a blur and the dark,
 * and anything else (an icon) rises in as one piece out of a soft blur. Nothing plays for what
 * was there from the start, and until the first change the children are rendered as they are.
 * GlassButton and GlassButtonGroupItem wrap their label and their icon in it; use it for a label
 * of your own that changes inside glass.
 */
/** A component's tempo, as React state: its own `tempo`, else the page's (setGlassTempo), kept up to date. */
export function useGlassTempo(own?: GlassTempo): GlassTempo {
  return useSyncExternalStore(onGlassTempo, () => tempoOf(own), () => own ?? 'default')
}

export function GlassSwap({ children }: { children?: ReactNode }) {
  const [shown, setShown] = useState({ look: children, turn: 0 })
  // Several things side by side (an icon and a word) each change by themselves, and stay the host's own children: its gap still lies between them.
  const many = Array.isArray(children)
  // (Derived during render: the new look is on the screen in the same paint as the change.)
  if (!many && !sameLook(shown.look, children)) setShown({ look: children, turn: shown.turn + 1 })
  if (many) return <>{children.map((child, i) => <GlassSwap key={i}>{child}</GlassSwap>)}</>
  if (shown.turn === 0 || children === null || children === undefined || typeof children === 'boolean') return <>{children}</>
  if (typeof children === 'string' || typeof children === 'number') {
    const text = String(children)
    return (
      <>
        <span key={shown.turn} aria-hidden>
          {Array.from(text, (char, i) => (
            <span key={i} data-glass-letter="" style={{ '--glass-c': i } as CSSProperties}>
              {char}
            </span>
          ))}
        </span>
        <span className="sr-only">{text}</span>
      </>
    )
  }
  return (
    <span key={shown.turn} data-glass-in="" style={{ display: 'inline-flex' }}>
      {children}
    </span>
  )
}

/**
 * How a button changes between its icon and its word (GlassReveal): 320 ms that begin as gently
 * as they end, as the buttons of a notification centre do. (An ease-out of the same length is
 * four fifths over in its first 120 ms, and reads as a snap.) Put it on whatever else of the
 * button changes with it: its padding.
 */
export const GLASS_REVEAL = 'duration-[320ms] ease-[cubic-bezier(0.4,0,0.6,1)] motion-reduce:transition-none'

/**
 * An icon that opens into its word, and back: the other way something changes inside a glass
 * button (GlassSwap is the first). The button grows or shrinks to what it shows (the word is
 * measured) and its far edge cuts the word; nothing slides.
 * - `keep`: the icon stays where it is and the word comes in beside it, out of nothing.
 *   `--glass-open: 1` on anything around it keeps the word shown whatever `shown` says: set it
 *   from a breakpoint, and a button has its word where there is room and shows it when asked
 *   where there is not.
 * - Otherwise the word takes the icon's place: the two lie one over the other at the button's
 *   leading edge and fade through each other, as the buttons of a notification centre do.
 * Hand it `shown` from something a GlassSwap around it does not read (state of its own, a
 * context): a GlassSwap builds what it holds anew when that is given something else, and a face
 * built anew has nothing to change from.
 */
export function GlassReveal({ word, shown, keep = false, children }: { word: ReactNode; shown: boolean; keep?: boolean; children?: ReactNode }) {
  const text = useRef<HTMLSpanElement>(null)
  const mark = useRef<HTMLSpanElement>(null)
  const [wide, setWide] = useState<{ word: number; icon: number }>()
  useLayoutEffect(() => {
    const a = text.current
    const b = mark.current
    if (!a) return
    // (The style's width, not the box on screen: a pressed button is scaled.)
    const measure = () => {
      const word = parseFloat(getComputedStyle(a).width)
      const icon = b ? parseFloat(getComputedStyle(b).width) : 0
      if (word > 0 && (icon > 0 || !b)) setWide((was) => (was && was.word === word && was.icon === icon ? was : { word, icon }))
    }
    measure()
    const watch = new ResizeObserver(measure)
    watch.observe(a)
    if (b) watch.observe(b)
    return () => watch.disconnect()
  }, [keep])
  if (keep) {
    // How open it is: 1 when shown, or when the page says so (`--glass-open`).
    const open = `max(var(--glass-open, 0), ${shown ? 1 : 0})`
    return (
      <span className="inline-flex items-center">
        {children}
        {/* (Until the word is measured it is as wide as it is, or not there: right from the first paint.) */}
        {/* (`interpolate-size: numeric-only`: once measured, the width goes from `auto` to a number. On a page that sets `interpolate-size: allow-keywords` that is a transition, from the whole word to none: a closed button opened and shut by itself as the page loaded.) */}
        <span
          aria-hidden={!shown}
          className={`block overflow-hidden [interpolate-size:numeric-only] transition-[width,opacity] ${GLASS_REVEAL}`}
          style={wide ? { width: `calc(${wide.word}px * ${open})`, opacity: open } : { maxWidth: `calc(999px * ${open})`, opacity: open }}
        >
          {/* (The space between the icon and the word is the word's own, so it opens with it: `--glass-gap`, else half an em.) */}
          <span ref={text} className="block w-max ps-[var(--glass-gap,0.5em)] whitespace-nowrap">
            {word}
          </span>
        </span>
      </span>
    )
  }
  // (Until it is measured, a word that is not shown takes no room: the button is its icon's size from the first paint.)
  const unseen = wide || shown ? '' : 'w-0'
  const fade = `col-start-1 row-start-1 transition-opacity ${GLASS_REVEAL}`
  return (
    <span className={`relative grid items-center overflow-hidden [interpolate-size:numeric-only] transition-[width] ${GLASS_REVEAL}`} style={{ width: wide && (shown ? wide.word : wide.icon) }}>
      <span aria-hidden={!shown} className={`block ${fade} ${unseen}`} style={{ opacity: shown ? 1 : 0 }}>
        <span ref={text} className="block w-max whitespace-nowrap">
          {word}
        </span>
      </span>
      <span ref={mark} aria-hidden={shown} className={`flex w-max items-center justify-self-start ${fade}`} style={{ opacity: shown ? 0 : 1 }}>
        {children}
      </span>
    </span>
  )
}

/** The roots whose glass is being followed. */
const followed = new WeakSet<Element>()
/**
 * Glass that CSS moves (a button that grows pushes the ones beside it) is told nothing: for as
 * long as anything under `root` moves, every glass host in it is measured at the start of the
 * engine's frame, before the glass draws, and one that changed is told (`glass-measure`), so it
 * is drawn where it is on that same frame. A quarter of a second after the last of them came to
 * rest, the measuring stops. Call it when the move begins.
 */
export function followGlass(root: Element) {
  const engine = getGlassEngine()
  if (!engine || followed.has(root)) return
  followed.add(root)
  const placed = new Map<Element, string>()
  let still = 0
  engine.drive((dt) => {
    let moved = false
    const hosts = root.querySelectorAll('[data-glass-host]')
    for (const el of root.matches('[data-glass-host]') ? [root, ...hosts] : hosts) {
      const box = el.getBoundingClientRect()
      const at = `${box.left.toFixed(2)}|${box.top.toFixed(2)}|${box.width.toFixed(2)}|${box.height.toFixed(2)}`
      if (at === placed.get(el)) continue
      placed.set(el, at)
      el.dispatchEvent(new Event('glass-measure'))
      moved = true
    }
    still = moved ? 0 : still + dt
    if (still < 0.25 && root.isConnected) return true
    followed.delete(root)
    return false
  })
}

/** (Graphisual fork) The glass that takes the theme's edge line (`--glass-edge`): a bar's and a glass button's. */
export const EDGED = '[data-glass-body], [data-glass-button]'

/** Injects GLASS_CSS once (React 19 hoists and dedupes `<style href precedence>`). */
export function GlassStyles() {
  return (
    <style href="liquid-glass" precedence="default">
      {GLASS_CSS}
    </style>
  )
}

export function GlassLayer({
  material = 'clear',
  droplet = 'none',
  tint = 0.6,
  blur = 0,
  backdrop,
  live = false,
  slack = 0,
  except,
  trigger,
  disabled = false,
  swell = true,
  pulse,
  pulseHold,
  pull = true,
  restHeight,
  optics,
}: GlassLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  // The droplet mode changes without rebuilding the glass, so the change itself animates.
  const dropletRef = useRef(droplet)
  dropletRef.current = droplet
  // The room in the picture of the page, each way (`slack`), as two numbers: an object written in place is a new one on every render.
  const roomX = Math.max(0, typeof slack === 'number' ? slack : (slack.x ?? 0))
  const roomY = Math.max(0, typeof slack === 'number' ? slack : (slack.y ?? 0))
  const fixedWidth = typeof slack === 'object' && !!slack.fixedWidth
  // Tint, frost and optics are read on every frame: changing them redraws, never rebuilds.
  const tuneRef = useRef({ tint, blur, optics, restHeight })
  tuneRef.current = { tint, blur, optics, restHeight }
  const pokeRef = useRef<(() => void) | null>(null)
  useEffect(() => pokeRef.current?.(), [droplet, tint, blur, optics, restHeight])
  // A pulse plays when the value changes, never for the one the glass was mounted with.
  const pulseRef = useRef<(() => void) | null>(null)
  const pulseHoldRef = useRef(pulseHold)
  pulseHoldRef.current = pulseHold
  // The droplet splitting off or melting in: the glass swells once, as under a hover.
  const nodRef = useRef<(() => void) | null>(null)
  const lastDroplet = useRef(droplet)
  useEffect(() => {
    const from = lastDroplet.current
    lastDroplet.current = droplet
    if (from !== droplet && from !== 'none' && droplet !== 'none') nodRef.current?.()
  }, [droplet])
  const lastPulse = useRef(pulse)
  useEffect(() => {
    if (Object.is(lastPulse.current, pulse)) return
    lastPulse.current = pulse
    pulseRef.current?.()
  }, [pulse])

  useEffect(() => {
    const canvas = canvasRef.current
    const host = canvas?.parentElement
    const ctx = glassSurface(canvas) // (Graphisual fork) Its 2D context, or its stand-in in the glass's lane (engine.ts).
    const engine = disabled ? null : getGlassEngine()
    if (!canvas || !host || !ctx || !engine) return

    const clear = material === 'clear'
    let w = 0
    let h = 0
    /** The host's border on the left and at the top (its `clientLeft` and `clientTop`), read with its size. */
    let rimLeft = 0
    let rimTop = 0
    let hasDroplet = false
    /** The host's own corner radius in px; null = a pill. */
    let corner: number | null = null
    /** Its four corners where they differ (top left, top right, bottom right, bottom left), in px; null = all `corner`. */
    let corners: [number, number, number, number] | null = null
    let surface: Rgb = [1, 1, 1]
    // Colours come from the host's own CSS (rest, hover, selected…) and cross-fade.
    let color: [Rgb, Rgb] = [
      [1, 1, 1],
      [1, 1, 1],
    ]
    let border: [Rgb, Rgb] | null = null
    /** Clear glass: opacity of the optional rim line (GlassOptics). */
    let borderAlpha = 1
    /** Clear glass: the optional outline on its very edge (GlassOptics). */
    let outline: { color: Rgb; alpha: number } | null = null
    /** Clear glass: the tint ended up dark (optics.dark applies). */
    let darkGlass = false
    /** (Graphisual fork) × the rim light: the theme's (`--glass-rim-light`), read with the colours. */
    let rimLight = 1
    /** (Graphisual fork) The theme's line's width (`--glass-line-width`), when the line is the theme's. */
    let lineWidth: number | undefined
    let colorT = 1
    let unpaintable = false
    let sampled = false
    let pressed = false
    let hovered = false
    let ready = false
    const page = {
      canvas: document.createElement('canvas'),
      ctx: null as CanvasRenderingContext2D | null,
      key: '',
      at: 0,
      stale: true,
      /** The surface colour the picture was last filled with. */
      fill: '',
      // Where the glass and the page were when the picture was taken, and what the walk found:
      // elements pinned to the viewport, and whether everything else scrolls as one piece.
      size: '',
      lx: 0,
      ly: 0,
      sx: 0,
      sy: 0,
      pinned: [] as Element[],
      /** Those of them the glass touched when the picture was taken, the only ones painted into it, and where, measured from the glass's place then. */
      painted: [] as Element[],
      pins: [] as { left: number; top: number; right: number; bottom: number }[],
      rigid: false,
      // A picture with room to spare (`slack`): how much each way (device px), the scale and offset
      // it was drawn at, and the part of the page it holds, measured from where the glass was.
      ex: 0,
      ey: 0,
      a: 1,
      d: 1,
      e: 0,
      f: 0,
      box: { left: 0, top: 0, right: 0, bottom: 0 },
      /** The size of the glass's canvas and the place the picture was read from, the last time it was. */
      read: '',
      /** A scroll asked for the frame being drawn: the page went by as one piece, nothing behind the glass changed. */
      scrolled: false,
      timer: 0,
      /** The glass this one melted into when the picture was taken (COHESION): left out of it. */
      near: undefined as Element[] | undefined,
    }
    const press: Spring = { x: 0, v: 0 }
    const growX: Spring = { x: 0, v: 0 }
    const growY: Spring = { x: 0, v: 0 }
    const scale: Spring = { x: 1, v: 0 }
    const drop: Spring = { x: 0, v: 0 }
    // A row of droplets (more than one `data-glass-drop`): where each one rests, from the host's
    // centre, and its radius; how far the body pulls back for them; one spring each, and the
    // seconds since they were let out (BUD).
    let buds: { x: number; y: number; r: number; el: HTMLElement }[] = []
    /** What each droplet's element was last told (see `ride`). */
    const rode: string[] = []
    // A droplet's own element rides with it: where it is from its place, its size, how far out it is.
    const ride = (i: number, dx: number, size: number, out: number) => {
      const key = `${dx.toFixed(1)}|${size.toFixed(3)}|${out.toFixed(3)}`
      if (rode[i] === key) return
      rode[i] = key
      const style = buds[i].el.style
      style.setProperty('--glass-drop-x', `${dx.toFixed(1)}px`)
      style.setProperty('--glass-drop-size', size.toFixed(3))
      style.setProperty('--glass-drop-out', out.toFixed(3))
    }
    let budPull = 0
    let budClock = 0
    const budSprings: Spring[] = []
    /** How much the droplet is on its way in (0–1), eased: the bridge is held flat then (see the lens). */
    let closing = 0
    // A pulse: seconds of its swell left, and how much the content bends with it (0–1).
    let settle = 0
    /** A nod: seconds left of a hover's swell alone (the droplet splitting off or melting in). */
    let nod = 0
    /** A nod asked for while the droplet is still on its way in: it plays once the two are one body. */
    let nodDue = false
    const playNod = () => {
      nodDue = false
      // Hovered, the hover swell is at rest already: its springs are pushed instead (a pulse's push).
      if (hovered) {
        growX.v += PULSE_KICK.x
        growY.v += PULSE_KICK.y
      } else nod = PULSE
    }
    let bend = 0
    /** The swell the glass is settling at (0–1, eased): the content bends by what is beyond it, so it is even once the glass holds still. */
    let bendFrom = 0
    let bent = ''
    /** What this canvas carries to undo a pull's stretch of the host: its `scale`, and the point it is taken about. */
    let unstretched = ''
    let unstretchedAt = ''
    const setBend = (next: string) => {
      if (bent === next) return
      bent = next
      if (next) host.style.setProperty('--glass-bend', next)
      else host.style.removeProperty('--glass-bend')
    }
    const maxScale = () => 1 + (2 * MAX_GROW_PX) / Math.max(w, 1)
    const view: GlassView = {
      canvas,
      ctx,
      dirty: true,
      visible: false,
      // What this glass is, for the light of a press (see GLOW in engine.ts): one that swells is a
      // button and takes the flash of a press; one that holds still (a card) is a surface.
      button: swell,
      // A button is pulled after the pointer that holds it (PULL); glass that holds still (a card) is not.
      pull: pull && swell,
      grow: 1,
      step: (dt, still) => {
        if (still) {
          press.x = growX.x = growY.x = press.v = growX.v = growY.v = 0
          drop.x = hasDroplet && dropletRef.current === 'apart' ? 1 : 0
          drop.v = 0
          for (const b of budSprings) {
            b.x = drop.x
            b.v = 0
          }
          closing = drop.x ? 0 : 1
          bendFrom = hovered ? 1 : 0
          settle = nod = bend = 0
          nodDue = false
          setBend('')
          scale.x = 1
          view.grow = 1
          if (colorT !== 1) view.dirty = true
          colorT = 1
          return false
        }
        const greeting = settle > 0
        settle = Math.max(0, settle - dt)
        const nodding = nod > 0
        nod = Math.max(0, nod - dt)
        const hov = hovered || greeting || nodding ? 1 : 0
        // A pulse swells the glass as a press does, on top of the hover.
        // (A pointer that holds the glass to pull it keeps it pressed outside it too.)
        const down = pressed || (swell && view.held === true) || greeting
        const target = down ? Math.min(PRESS_SCALE, maxScale()) : hov ? Math.min(HOVER_SCALE, maxScale()) : 1
        // (Graphisual fork) The swell at the page's tempo (QUICK_PACE.swell).
        const a = stepSpring(press, down ? 1 : 0, paced(SPRINGS.press, QUICK_PACE.swell), dt)
        const b = stepSpring(growX, hov, paced(SPRINGS.hoverX, QUICK_PACE.swell), dt)
        const c = stepSpring(growY, hov, paced(SPRINGS.hoverY, QUICK_PACE.swell), dt)
        const d = stepSpring(scale, target, paced(SPRINGS.press, QUICK_PACE.swell), dt)
        const apart = dropletRef.current === 'apart' && view.visible && !pressed
        const row = buds.length > 0
        let e = hasDroplet ? stepSpring(drop, apart ? 1 : 0, row ? (apart ? SPRINGS.budBody : SPRINGS.budIn) : apart ? SPRINGS.dropletOut : SPRINGS.dropletIn, dt) : false
        // The row: the body pulls back first, then the droplets come out, one a moment after the other.
        budClock = row && apart ? budClock + dt : 0
        for (let i = 0; i < buds.length; i++) {
          const out = apart && budClock >= BUD.wait + (i ? BUD.lead + (i - 1) * BUD.stagger : 0)
          if (stepSpring((budSprings[i] ??= { x: 0, v: 0 }), out ? 1 : 0, out ? SPRINGS.budOut : SPRINGS.budIn, dt) || (apart && !out)) e = true
        }
        closing = clamp(closing + (apart ? -1 : 1) * dt * 12)
        if (nodDue && (apart || drop.x < NOD_AT)) playNod()
        // The content follows the glass while the pulse lasts, and lets go as it settles.
        bend = clamp(bend + ((greeting ? 1 : 0) - bend) * Math.min(1, dt * (greeting ? PULSE_BEND.in : PULSE_BEND.out)))
        if (!greeting && bend < 0.004) bend = 0
        bendFrom = clamp(bendFrom + (hov - bendFrom) * Math.min(1, dt * (hov > bendFrom ? PULSE_BEND.even : PULSE_BEND.back)))
        const by = bend * PULSE_BEND.amount * 2 * HOVER_GROW
        setBend(bend ? `${(1 + (by * (growX.x - bendFrom) * h) / Math.max(w, 1)).toFixed(4)} ${(1 + by * (growY.x - bendFrom)).toFixed(4)}` : '')
        // The engine writes the host's scale: this, times the stretch of a pull.
        view.grow = scale.x
        const fading = 1 - colorT > 0.004
        colorT = fading ? colorT + (1 - colorT) * Math.min(1, dt * 14) : 1
        return a || b || c || d || e || greeting || nodding || nodDue || bend > 0 || fading || (clear && live && view.visible)
      },
      lens: (refresh) => {
        if (refresh) {
          w = host.offsetWidth
          h = host.offsetHeight
          // (Graphisual fork) Its border, read with its size: read on every frame, after the engine
          // has written to the page, it made the browser work out its styles and layout again.
          rimLeft = host.clientLeft
          rimTop = host.clientTop
          // The glass takes the host's corners (`rounded-lg`); round enough is a pill.
          const style = getComputedStyle(host)
          const pxOf = (rounding: string) => (rounding.endsWith('%') ? (Math.min(w, h) * parseFloat(rounding)) / 100 : parseFloat(rounding) || 0)
          const px = pxOf(style.borderTopLeftRadius)
          corner = px >= Math.min(w, h) / 2 - 0.5 ? null : px
          // A host whose corners differ (`rounded-t-2xl`) keeps each its own.
          const four: [number, number, number, number] = [px, pxOf(style.borderTopRightRadius), pxOf(style.borderBottomRightRadius), pxOf(style.borderBottomLeftRadius)]
          corners = corner !== null && four.some((r) => Math.abs(r - px) > 0.01) ? four : null
          // The droplet: a direct child marked `data-glass-drop`, laid out by its owner at the end.
          const had = hasDroplet
          const marked = dropletRef.current === 'none' ? [] : ([...host.children].filter((c) => c.hasAttribute('data-glass-drop')) as HTMLElement[])
          hasDroplet = marked.length > 0
          // More than one is a row (BUD): each rests where its own element is laid out, the nearest first.
          buds =
            marked.length > 1
              ? marked
                  .map((el) => ({ x: el.offsetLeft + host.clientLeft + el.offsetWidth / 2 - w / 2, y: el.offsetTop + host.clientTop + el.offsetHeight / 2 - h / 2, r: el.offsetWidth / 2, el }))
                  .sort((a, b) => a.x - b.x)
                  .slice(0, 4)
              : []
          // The body ends as far before the first droplet as the droplets are from each other.
          rode.length = 0
          budPull = buds.length ? Math.max(0, w / 2 - (buds[0].x - buds[0].r - Math.max(0, buds[1].x - buds[1].r - buds[0].x - buds[0].r))) : 0
          // Springs step before shapes are read: one more frame lets the droplet start moving.
          if (hasDroplet !== had) engine.wake()
          const s = engine.resolveColor(surfaceColorOf(host.parentElement))
          surface = [s[0], s[1], s[2]]
          if (clear) {
            const o = tuneRef.current.optics
            const luminance = 0.2126 * surface[0] + 0.7152 * surface[1] + 0.0722 * surface[2]
            // Yours first; on a dark page, the dark glass's own colour before plain black.
            const hostStyle = getComputedStyle(host)
            const custom = o?.tintColor || hostStyle.getPropertyValue('--glass-tint').trim() || (luminance > 0.5 ? '' : (o?.dark?.tintColor ?? ''))
            // (Graphisual fork) The theme's rim light, × the glass's own (`--glass-rim-light`, 1 without one).
            rimLight = parseFloat(hostStyle.getPropertyValue('--glass-rim-light')) || 1
            const t = custom ? engine.resolveColor(custom) : null
            const tc: Rgb = t ? [t[0], t[1], t[2]] : luminance > 0.5 ? [1, 1, 1] : [0, 0, 0]
            // Light or dark glass: lets the host pick a readable text colour (data-[glass-tone=…]:).
            const tone = 0.2126 * tc[0] + 0.7152 * tc[1] + 0.0722 * tc[2] > 0.5 ? 'light' : 'dark'
            if (host.dataset.glassTone !== tone) host.dataset.glassTone = tone
            darkGlass = tone === 'dark'
            color = [tc, tc]
            // An optional line just inside the rim.
            const line = darkGlass ? { ...o, ...o?.dark } : o
            const own = line?.borderColor && (line.borderAlpha ?? 0) > 0 ? engine.resolveColor(line.borderColor) : null
            // (Graphisual fork) Without a line of its own, a bar's or a glass button's glass takes the theme's
            // line just inside the rim (`--glass-edge`, `--glass-edge-width` in CSS px).
            const theirs = own || !host.matches(EDGED) ? '' : hostStyle.getPropertyValue('--glass-edge').trim()
            const bc = own ?? (theirs ? engine.resolveColor(theirs) : null)
            border = bc && bc[3] > 0 ? [[bc[0], bc[1], bc[2]], [bc[0], bc[1], bc[2]]] : null
            borderAlpha = bc ? clamp(own ? (line?.borderAlpha ?? 0) * bc[3] : bc[3]) : 1
            lineWidth = !own && border ? parseFloat(hostStyle.getPropertyValue('--glass-edge-width')) || undefined : undefined
            const oc = (line?.outlineAlpha ?? 0) > 0 ? engine.resolveColor(line?.outlineColor || '#000000') : null
            outline = oc ? { color: [oc[0], oc[1], oc[2]], alpha: clamp((line?.outlineAlpha ?? 0) * oc[3]) } : null
            colorT = 1
            sampled = true
          } else {
            // Read the host's own fill and border with the glass briefly lifted.
            const had = 'glassReady' in host.dataset
            const transition = host.style.transition
            host.style.transition = 'none'
            if (had) delete host.dataset.glassReady
            const st = getComputedStyle(host)
            const fill = engine.resolveColor(st.backgroundColor)
            const bw = st.borderTopStyle === 'solid' ? parseFloat(st.borderTopWidth) || 0 : 0
            const bc = engine.resolveColor(st.borderTopColor)
            const cannot = st.backgroundImage !== 'none' || (st.borderTopStyle !== 'solid' && st.borderTopStyle !== 'none')
            if (had) {
              host.dataset.glassReady = ''
              void getComputedStyle(host).backgroundColor
            }
            host.style.transition = transition
            const next = mixRgb(surface, [fill[0], fill[1], fill[2]], fill[3])
            const nextBorder: Rgb | null = bw > 0 && bc[3] > 0.02 ? mixRgb(next, [bc[0], bc[1], bc[2]], bc[3]) : null
            unpaintable = cannot || (fill[3] < 0.02 && !nextBorder)
            const now = sampled ? mixRgb(color[0], color[1], colorT) : next
            const nowBorder = sampled && border ? mixRgb(border[0], border[1], colorT) : (nextBorder ?? next)
            const changed = sampled && (now.some((v, i) => Math.abs(v - next[i]) > 0.004) || !!border !== !!nextBorder)
            color = [now, next]
            border = nextBorder ? [nowBorder, nextBorder] : null
            colorT = changed ? 0 : 1
            sampled = true
            if (changed) engine.wake()
          }
        }
        if (w < 2 || h < 2) return null
        if (unpaintable) {
          if (ready) {
            ready = false
            delete host.dataset.glassReady
          }
          return null
        }
        // The host itself is scaled; the glass inside the canvas is divided by that scale.
        const p = clamp(press.x, -0.12, 1.15)
        const s = Math.max(0.5, scale.x)
        const k = lerp(1, Math.min(PRESS_SCALE, maxScale()), p) / s
        const grow = (h * HOVER_GROW) / s
        const row = buds.length > 0
        const t = hasDroplet ? clamp(drop.x, 0, row ? 1.2 : 1.06) : 0
        const pull = row ? budPull * t : h * (1 + DROPLET_GAP) * t
        // The glass is shaded for this height: its own, or the one it has at rest (`restHeight`).
        const sh = Math.max(1, tuneRef.current.restHeight ?? h)
        const hy = (h / 2) * k + grow * growY.x
        // Swollen, the droplet's end sits a little off the body's. It joins it as the two
        // become one, or the end would jump when the droplet goes (the spring's last
        // ripple brings it back for a moment).
        const dropX = (w / 2 - h / 2) * k + grow * lerp(growX.x - growY.x, growX.x * 0.5, smooth(0, 0.15, t))
        // The canvas keeps 8px beside the glass and 10px above it, and more whenever the glass
        // swells past that (a push while it is already swollen): its end is never cut off.
        // A row's droplets rest inside the host; the canvas keeps room for the furthest one's swing past its place.
        const swing = row ? Math.ceil((buds[buds.length - 1].x - (w / 2 - budPull)) * BUD.overshoot) + 2 : 0
        const reach = Math.max((w / 2) * k + grow * growX.x, !row && t > 0.001 ? dropX + hy : 0)
        // A pull stretches the host. That stretch is undone on this canvas and drawn by the glass
        // itself: it stays a pill with round ends, as long and as thin as the pull makes it, and
        // bends what really lies behind it (not a picture of it, pulled out of shape with the host).
        const px = view.pulled?.sx ?? 1
        const py = view.pulled?.sy ?? 1
        // Room for the longest a pull can make it, taken once: a canvas that changed size on
        // every frame of a pull would be painted from scratch each time.
        const most = px === 1 && py === 1 ? 0 : Math.max(w, h) <= PULL.smallUntil ? PULL.smallStretchMax : PULL.stretchMax
        // A button also keeps room for its side of a bridge to glass it melts into (COHESION).
        const melt = swell ? Math.ceil(cohesionSoftness(h) / 4) + 3 : 0
        // A drop shadow tuned softer or further than the kit's own (GlassOptics) needs more room
        // below and beside the glass; the kit's own keeps the room it always had.
        const tuned = tuneRef.current.optics
        const cast = (tuned?.shadow ?? 1) > 0
        const softly = (swell ? 34 : 34 * 0.6) * Math.max(0.05, tuned?.shadowSoftness ?? 1) * 1.5
        const below = ((swell ? 22 : 22 * 0.5) * Math.max(0, tuned?.shadowOffset ?? 1) * 1.6 + softly) / DESIGN_HEIGHT
        const beside = cast && (tuned?.shadowSoftness ?? 1) > 1 ? Math.ceil((sh * softly) / DESIGN_HEIGHT) + 8 : 0
        // A bezel (see GlassOptics.bendMode): its bevel's width and the pull at the very edge, in px.
        const bevelWidth = tuned?.bendMode !== 'bezel' ? 0 : tuned.bendDepth === undefined ? Math.min(0.3 * Math.min(w, h), 36) : (clamp(tuned.bendDepth) * Math.min(w, h)) / 2
        const bezel = bevelWidth > 0 ? { depth: bevelWidth, bend: (tuned?.refraction ?? 2) * 0.5 * bevelWidth, zoom: tuned?.zoom, split: 0.2 * Math.max(0, tuned?.dispersion ?? 0.6), shine: tuned?.rimShine } : undefined
        // (One that bends the other way reads the page past its own edge: room for that.)
        const outward = bezel && bezel.bend < 0 ? Math.ceil(-bezel.bend) + 2 : 0
        const padX = Math.max(8, Math.ceil(reach * (1 + most) - w / 2 + 2), melt, swing, beside, outward)
        const above = Math.max(10, Math.ceil(hy * (1 + most) - h / 2 + 2), melt, Math.ceil(beside / 3), outward)
        // Below the glass the canvas keeps room for its drop shadow. Glass that casts none (a card:
        // its shadow is CSS) needs no more there than above it, and a canvas that much smaller is
        // that much less to paint, upload, shade and copy on every frame.
        const padBottom = Math.max(!cast ? above : Math.round(sh * Math.max(0.8, below + 0.08) + 4) + (beside ? 8 : 0), outward)
        // Glass that grows keeps its canvas to steps of GROW: the rest of a step is spare room above it.
        const padTop = above + (roomX > 0 || roomY > 0 ? (GROW - ((Math.ceil(h) + above + padBottom) % GROW)) % GROW : 0)
        // Glass that grows sideways keeps its canvas's width to steps of GROW_WIDE: the rest of a step is spare room past its right edge.
        const spare = roomX > 0 && !fixedWidth ? (GROW_WIDE - ((Math.ceil(w) + 2 * padX) % GROW_WIDE)) % GROW_WIDE : 0
        const origin = `${padX + w / 2}px ${padTop + h / 2}px`
        const undo = px === 1 && py === 1 ? '' : `${(1 / px).toFixed(6)} ${(1 / py).toFixed(6)}`
        if (undo !== unstretched || (undo && origin !== unstretchedAt)) {
          canvas.style.transformOrigin = unstretchedAt = origin
          canvas.style.scale = unstretched = undo
        }
        const rect = engine.rectOf(view)
        const pc = clamp(press.x)
        const unit = sh / DESIGN_HEIGHT
        const bevel = lerp(DESIGN_HEIGHT * 0.42, 62, pc)
        // Square corners swell with the glass.
        const radius = corner === null ? 999 : corner * (hy / (h / 2))
        const each = corners ? (corners.map((r) => r * (hy / (h / 2))) as [number, number, number, number]) : undefined
        const { tint, blur, optics: o } = tuneRef.current
        // The engine scales the shadow with the light too; divide it back out, so they tune apart.
        const strength = Math.max(clamp(o?.light ?? 1, 0, 3), 1e-4)
        // The gooey bridge opens as the droplet leaves and closes once it has snapped.
        const bridge = h * 0.34 * py * smooth(0, 0.15, t) * (1 - smooth(0.8, 1, t))
        // On its way in, the droplet ends up inside the body's end, and a bridge that soft would
        // swell that end past the body (it grew, then shrank as the droplet went). There the
        // bridge only fills the dip between the two: the end stays as tall as the rest.
        const dip = Math.hypot(hy * py, (pull * k * px) / 2) - hy * py
        // A row: the first droplet swells where it belongs, as the body's end passes it; the others
        // leave its far side, small, and grow on the way to their own places. Their elements ride along.
        const droplets = !row
          ? undefined
          : buds.flatMap((b, i) => {
              const d = Math.min(budSprings[i]?.x ?? 0, 1 + BUD.overshoot)
              const size = lerp(BUD.seed, 1, smooth(0, Math.min(1, BUD.grown + i * BUD.grownStep), d))
              const x = lerp(lerp(buds[0].x, b.x, clamp(BUD.from)), b.x, d)
              ride(i, x - b.x, size, clamp(d))
              if (d <= 0.001) return []
              const soft = sh * BUD.softness * smooth(0, 0.15, d) * (1 - smooth(0.8, 1, d))
              // On its way in a droplet is let go of sooner: its bridge would swell the body's end.
              return [{ x, y: b.y, r: b.r * size, k: soft * (1 - 0.6 * closing) }]
            })
        return {
          // The canvas is placed against the padding box; the glass is measured on the border box.
          left: -padX - rimLeft,
          top: -padTop - rimTop,
          width: w + 2 * padX + spare,
          height: h + padTop + padBottom,
          unit,
          cx: padX + w / 2,
          cy: padTop + h / 2,
          hx: ((w / 2 - pull / 2) * k + grow * growX.x) * px,
          hy: hy * py,
          radius,
          corners: each,
          bodyX: (-pull / 2) * k * px,
          droplets,
          droplet:
            !row && t > 0.001
              ? {
                  x: dropX * px,
                  r: hy * py,
                  k: lerp(bridge, Math.min(bridge, 4 * dip), closing),
                }
              : undefined,
          // Shading bands deeper than a square corner would meet in diagonal seams: the bevel
          // stays within the corner, and the bend keeps the depth it has on a pill.
          bevel: (corner === null ? bevel : Math.min(bevel, (radius / unit) * 1.2)) * Math.max(0.05, o?.bevel ?? 1),
          band: corner === null || hasDroplet ? undefined : bevel * 0.35 * Math.max(0.05, o?.bendDepth ?? 1),
          shadow: (0.12 * lerp(0.55, 1, pc) * Math.max(0, o?.shadow ?? 1)) / strength,
          shadowSoftness: 34 * lerp(0.6, 1, pc) * Math.max(0.05, o?.shadowSoftness ?? 1),
          shadowOffset: 22 * lerp(0.5, 1, pc) * Math.max(0, o?.shadowOffset ?? 1),
          shadowFlush: o?.shadowFlush,
          strength,
          tune: (o || rimLight !== 1) && {
            rim: (o?.rim ?? 1) * rimLight, // (Graphisual fork) × the theme's rim light
            rimWidth: o?.rimWidth,
            fresnel: o?.fresnel,
            inner: o?.inner,
            reflection: o?.reflection,
            caustic: o?.caustic,
            mirror: o?.mirror,
            bendCurve: o?.bendCurve,
            bendDepth: o?.bendDepth,
            saturation: o?.saturation,
            frostEdge: o?.frostEdge,
          } || undefined,
          color: mixRgb(color[0], color[1], colorT),
          border: border ? mixRgb(border[0], border[1], colorT) : undefined,
          borderAlpha: clear ? borderAlpha : undefined,
          borderWidth: clear ? (o?.borderWidth ?? lineWidth) : undefined,
          outline: clear && outline ? { ...outline, width: Math.max(0, o?.outlineWidth ?? 1) } : undefined,
          surface,
          edgeClear: 0.2,
          cursorLight: o?.cursorLight ?? true,
          pointerLight: true,
          // What the rim of clear glass mirrors: the page around it. Tinted glass mirrors nothing.
          reflection: !clear ? undefined : {
            height: sh,
            live,
            paint: (around, reach) => {
              const r = engine.rectOf(view)
              const box = { left: r.left + (r.width - w) / 2 - padX, top: r.top + (r.height - h) / 2 - padTop, width: w + 2 * padX + spare, height: h + padTop + padBottom }
              drawAround(around, (backdrop ? host.closest(backdrop) : null) ?? document.body, box, reach, {
                skip: (el) => el === host || undrawn(el) /* (Graphisual fork) */ || el.hasAttribute('data-glass-skip') || (!!except && el.matches(except)),
                onStale: dirty,
              })
            },
          },
          refraction: clear
            ? {
                paint: (back) => {
                  back.translate(padX, padTop)
                  const fill = rgbCss(surface)
                  const recoloured = fill !== page.fill
                  page.fill = fill
                  back.fillStyle = fill
                  back.fillRect(-padX, -padTop, w + 2 * padX + spare, h + padTop + padBottom)
                  const root = (backdrop ? host.closest(backdrop) : null) ?? document.body
                  const r = engine.rectOf(view)
                  const lx = r.left + (r.width - w) / 2
                  const ly = r.top + (r.height - h) / 2
                  const target = back.canvas
                  const key = `${target.width}:${target.height}:${Math.round(lx * 2)}:${Math.round(ly * 2)}:${Math.round(scrollX)}:${Math.round(scrollY)}`
                  const now = performance.now()
                  if (!page.ctx) page.ctx = page.canvas.getContext('2d')
                  const region = { left: lx - padX, top: ly - padTop, right: lx + w + padX, bottom: ly + h + padBottom }
                  // How far the glass has gone over the page since the picture was taken.
                  const dx = lx - page.lx + scrollX - page.sx
                  const dy = ly - page.ly + scrollY - page.sy
                  // Scrolling with the page, the glass keeps the same page behind it: the picture it has
                  // is still right. Not when something in it moves by itself, or is pinned to the
                  // viewport (a sticky header) and is in what the glass reads: in the page as it is
                  // now, or in the picture, where it was painted when that was taken.
                  // Without a scroll since, what is pinned is as still as the rest of the page: the
                  // picture is only short of a pinned element the glass has come to since (it holds
                  // those the glass touched when it was taken, and no other).
                  const touching = page.pinned.filter((el) => {
                    const b = el.getBoundingClientRect()
                    return b.width > 0 && b.height > 0 && b.right > region.left && b.left < region.right && b.bottom > region.top && b.top < region.bottom
                  })
                  const still =
                    scrollX === page.sx && scrollY === page.sy
                      ? touching.every((el) => page.painted.includes(el))
                      : page.rigid && !touching.length && !page.pins.some((b) => b.right > dx - padX && b.left < dx + w + padX && b.bottom > dy - padTop && b.top < dy + h + padBottom)
                  const rides = !live && still && page.size === `${target.width}:${target.height}` && Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05
                  // A picture taken with room to spare (`slack`) still holds the page behind glass that
                  // has moved or grown since, as long as all the glass reads lies inside it: the same
                  // picture is read from where the glass now is. Under the same terms as a scroll.
                  // The page is still (that is what `slack` says), so the picture's age is not held
                  // against it: glass asked to draw again where it already was reads the one it has.
                  const at = back.getTransform()
                  const moved = key !== page.key
                  // (A twentieth of a px either way, as a scroll is given: glass with no room one way has not moved that way.)
                  const holds =
                    !live &&
                    page.ex + page.ey > 0 &&
                    still &&
                    at.a === page.a &&
                    at.d === page.d &&
                    dx - padX > page.box.left - 0.05 &&
                    dy - padTop > page.box.top - 0.05 &&
                    dx + w + padX < page.box.right + 0.05 &&
                    dy + h + padBottom < page.box.bottom + 0.05
                  const byScroll = page.scrolled
                  page.scrolled = false
                  // Glass this one melts into (COHESION) is the same body now: the picture leaves it out.
                  if (page.near !== view.near) {
                    page.near = view.near
                    page.stale = true
                  }
                  // The page is re-painted when the glass moves over it, and at most every 120 ms otherwise.
                  // `live` reads it again every frame at 60 Hz, and every second or third frame on a faster display.
                  // Not while the page scrolls and the glass rides along (`carried`): nothing behind it
                  // changes then, and a picture every 120 ms of a scroll is a hitch every 120 ms on a
                  // phone. It takes one once the scroll has ended instead, for what the scroll brought in.
                  // (Glass inside its picture takes the next one where it comes to rest, or at once
                  // when the colour of the page itself has changed: a theme.)
                  const aged = now - page.at > (live ? 12 : 120)
                  const carried = rides && byScroll
                  const again = !!page.ctx && (page.stale || (holds ? recoloured : (moved && !rides) || (aged && !carried)))
                  clearTimeout(page.timer)
                  page.timer = 0
                  if (page.ctx && again) {
                    page.stale = false
                    page.key = key
                    page.at = now
                    page.size = `${target.width}:${target.height}`
                    page.lx = lx
                    page.ly = ly
                    page.sx = scrollX
                    page.sy = scrollY
                    const rx = live ? 0 : roomX
                    const ry = live ? 0 : roomY
                    const ex = Math.round(rx * at.a)
                    const ey = Math.round(ry * at.d)
                    page.ex = ex
                    page.ey = ey
                    page.a = at.a
                    page.d = at.d
                    page.e = at.e
                    page.f = at.f
                    page.box = { left: -padX - rx, top: -padTop - ry, right: w + padX + rx, bottom: h + padBottom + ry }
                    const reach = { left: region.left - rx, top: region.top - ry, right: region.right + rx, bottom: region.bottom + ry }
                    if (page.canvas.width !== target.width + 2 * ex || page.canvas.height !== target.height + 2 * ey) {
                      page.canvas.width = target.width + 2 * ex
                      page.canvas.height = target.height + 2 * ey
                    }
                    const pc2 = page.ctx
                    pc2.setTransform(1, 0, 0, 1, 0, 0)
                    pc2.clearRect(0, 0, page.canvas.width, page.canvas.height)
                    pc2.setTransform(at.a, at.b, at.c, at.d, at.e + ex, at.f + ey)
                    const found = { pinned: [] as Element[], touched: false, loose: false }
                    tallyUp('own')
                    drawDom(pc2, root, {
                      origin: { left: lx, top: ly },
                      region: reach,
                      // (What is pinned to the viewport is pictured where the glass itself is, not in the room around it.)
                      pinnedIn: region,
                      skip: (el) => el === host || el.hasAttribute('data-glass-skip') || !!view.near?.includes(el) || (!!except && el.matches(except)),
                      onStale: () => {
                        page.stale = true
                        view.dirty = true
                        engine.wake()
                      },
                      found,
                    })
                    page.pinned = found.pinned
                    page.rigid = !found.loose
                    page.painted = []
                    page.pins = []
                    for (const el of found.touched ? found.pinned : []) {
                      const b = el.getBoundingClientRect()
                      if (!(b.width > 0 && b.height > 0 && b.right > region.left && b.left < region.right && b.bottom > region.top && b.top < region.bottom)) continue
                      page.painted.push(el)
                      page.pins.push({ left: b.left - lx, top: b.top - ly, right: b.right - lx, bottom: b.bottom - ly })
                    }
                  }
                  back.save()
                  back.setTransform(1, 0, 0, 1, 0, 0)
                  // Whole device pixels: the picture is not resampled on the way.
                  const kept = holds && !again
                  const ox = kept ? -Math.round(page.ex + page.a * dx + page.e - at.e) : -page.ex
                  const oy = kept ? -Math.round(page.ey + page.d * dy + page.f - at.f) : -page.ey
                  back.drawImage(page.canvas, ox, oy)
                  back.restore()
                  // Away from where the picture was taken, or asked to draw again with one that has
                  // aged: once the glass has been still for a moment it takes a picture of its own,
                  // where it rests. One glass at a time (SETTLE). A scroll is no reason for glass with
                  // room in its picture (the page is still by its own word); other glass that a scroll
                  // carried along takes one picture after it.
                  if (kept ? !rides || (!byScroll && now - page.at > SETTLE.after) : carried && aged && !again) {
                    whenSettled(
                      (timer) => (page.timer = timer),
                      () => {
                        page.stale = true
                        view.repaint = true
                        engine.wake()
                      },
                    )
                  }
                  // The same picture of the page, read from the same place as last time: the engine keeps its texture.
                  const read = `${target.width}:${target.height}:${ox}:${oy}`
                  const shifted = read !== page.read
                  page.read = read
                  if (kept && shifted) movedAt = now
                  return again || recoloured || shifted
                },
                // (Graphisual fork) The shared picture of the page, where the canvas lies on it: for
                // glass that reads the page as it is behind it (no `backdrop`, `except`, `live` or room).
                picture:
                  pagePicture && !backdrop && !except && !live && !roomX && !roomY
                    ? (dpr: number, reads: { left: number; top: number; width: number; height: number } | null) => {
                        const left = rect.left + (rect.width - w) / 2 - padX
                        const top = rect.top + (rect.height - h) / 2 - padTop
                        const box = { left, top, width: w + 2 * padX + spare, height: h + padTop + padBottom }
                        return reader.read(box, dpr, reads)
                      }
                    : undefined,
                refract: lerp(44, 37, pc) * Math.max(0, o?.refraction ?? 1),
                magnify: Math.max(0, o?.magnify ?? 0),
                dispersion: Math.max(0, o?.dispersion ?? 0.12),
                blurCenter: Math.max(0, o?.clearBlur ?? 0.35),
                blurEdge: Math.max(0, o?.clearBlurEdge ?? 2.2),
                frost: clamp(darkGlass ? (o?.dark?.tint ?? tint) : tint),
                blur,
                blurMix: o?.frostMix,
                radial: o?.bendMode === 'radial' ? 0.065 * Math.max(0, o?.refraction ?? 1) : undefined,
                bezel,
              }
            : undefined,
          screenX: rect.left + rect.width / 2,
          screenY: rect.top + rect.height / 2,
          // The host's scale on screen (its own and its ancestors'), without a pull's stretch, which the canvas undoes.
          scale: rect.width / Math.max(w * px, 1e-3),
        }
      },
      drawn: () => {
        // (Graphisual fork) (`gone`: a frame of this glass that the lane drew after the glass had
        // left its host says nothing of the glass that host has now.)
        if (ready || gone) return
        ready = true
        host.dataset.glassReady = ''
        // (Graphisual fork) The plain look under it goes: glass that drew this host in its copy
        // copies again, and a rim that mirrored that look pictures its surroundings again.
        hostChanged(host)
        engine.drawnFirst(host)
      },
      lost: () => {
        delete host.dataset.glassReady
        view.grow = 1
      },
    }
    let gone = false

    /** (Graphisual fork) This glass's reading of the shared picture of the page (`refraction.picture`; see `pageReader`). */
    const reader = pageReader(engine, () => view, {
      // (Graphisual fork, "every component in Liquid") Glass that lies on other glass (a strip of keys on the frosted Notebook) has that glass in its picture, drawn with what it holds: all but this glass itself.
      skip: (el) => el === host || !!view.near?.includes(el),
      changed: () => {
        view.dirty = true
        engine.wake()
      },
      later: () => {
        view.repaint = true
        engine.wake()
      },
    })
    const isDisabled = () => host.matches(":disabled, [aria-disabled='true']")
    const dirty = () => {
      view.dirty = true
      engine.wake()
    }
    pokeRef.current = dirty
    // (Graphisual fork) The backdrop changed by itself (see `backdropChanged`).
    const onBackdrop = () => {
      page.stale = true
      if (!view.visible) return
      view.repaint = true
      engine.wake()
    }
    if (clear) backdropWatchers.add(onBackdrop)
    // (Graphisual fork) Other glass that this glass's copy drew looks different (see `hostChanged`).
    const onHostChanged = (other: Element, since: number) => reader.lost(other, since)
    hostWatchers.add(onHostChanged)
    // The nod: a hover's swell alone, for PULSE seconds. A droplet melting in swells once it is
    // in: pushed while it is still out, its end would stick out past the body's.
    nodRef.current = () => {
      if (!swell || host.matches(':disabled')) return
      if (hasDroplet && dropletRef.current === 'merged' && drop.x >= NOD_AT) nodDue = true
      else playNod()
      dirty()
    }
    // The pulse (see `pulse`): the glass swells as under a hover and a press at once, and lets
    // go. Hovered, its hover swell is at rest already: those springs are pushed, so it wobbles.
    pulseRef.current = () => {
      if (!swell || host.matches(':disabled')) return
      if (hovered) {
        growX.v += PULSE_KICK.x
        growY.v += PULSE_KICK.y
      }
      settle = Math.max(0, pulseHoldRef.current ?? PULSE)
      // A button is lit as it swells, as by a press at its centre (the engine's rule, above GLOW).
      engine.light(view)
      dirty()
    }
    // (See `lightGlass`.)
    lightOf.set(host, () => {
      engine.light(view)
      dirty()
    })
    const unlit = () => lightOf.delete(host)
    const onDown = () => {
      if (!swell || isDisabled()) return
      pressed = true
      engine.wake()
    }
    const onUp = () => {
      pressed = false
      engine.wake()
    }
    const onEnter = (e: PointerEvent) => {
      if (!swell || e.pointerType !== 'mouse' || isDisabled()) return
      hovered = true
      dirty()
    }
    const onLeave = () => {
      pressed = false
      hovered = false
      dirty()
    }
    const target: HTMLElement = (trigger ? host.closest<HTMLElement>(trigger) : null) ?? host
    if (target !== host) view.pressArea = target
    target.addEventListener('pointerdown', onDown)
    target.addEventListener('pointerup', onUp)
    target.addEventListener('pointercancel', onUp)
    target.addEventListener('pointerenter', onEnter)
    target.addEventListener('pointerleave', onLeave)
    const io = new IntersectionObserver(([entry]) => {
      view.visible = entry.isIntersecting
      dirty()
    })
    io.observe(host)
    // (Graphisual fork) Until the observer first answers (see `inView`).
    view.visible = inView(host)
    const ro = new ResizeObserver(dirty)
    ro.observe(host)
    // The host's owner resized it by hand and says so (see the top of this file).
    host.addEventListener('glass-measure', dirty)
    // Content changes (label, selected state) re-check the droplet and colours.
    const mo = new MutationObserver(dirty)
    mo.observe(host, {
      childList: true,
      attributes: true,
      attributeFilter: ['class', 'disabled', 'aria-pressed', 'aria-checked', 'aria-selected', 'aria-expanded', 'data-state'],
    })
    // A scroll never changes the glass: sizes and colours are not read again. When it is the page
    // that scrolls, the glass and what lies behind it go by together (`scrolled`). A box that
    // scrolls with the glass inside it is another matter: the glass has moved in the window and
    // the page around that box has not, so the picture is taken again (one with room to spare,
    // read from where the glass now is, would show the page sliding the wrong way). A box that
    // scrolls under the glass is read as the page behind still glass is, and one that scrolls
    // elsewhere on the page is nothing to the glass: it draws nothing.
    const onScroll = (e: Event) => {
      const box = e.target instanceof Element ? e.target : null
      if (!box) page.scrolled = true
      else if (box.contains(host)) page.stale = true
      else {
        const a = box.getBoundingClientRect()
        const b = canvas.getBoundingClientRect()
        if (!(a.right > b.left && a.left < b.right && a.bottom > b.top && a.top < b.bottom)) return
        // (Graphisual fork) Inside other glass, it shows in this glass's copy of the page alone (`pageReader`).
        if (box.closest('[data-glass-host]')) reader.scrolled()
      }
      view.repaint = true
      engine.wake()
    }
    if (clear) addEventListener('scroll', onScroll, { passive: true, capture: true })
    engine.add(view)

    return () => {
      gone = true
      engine.remove(view)
      reader.dispose()
      clearTimeout(page.timer)
      backdropWatchers.delete(onBackdrop)
      hostWatchers.delete(onHostChanged)
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      io.disconnect()
      ro.disconnect()
      host.removeEventListener('glass-measure', dirty)
      mo.disconnect()
      removeEventListener('scroll', onScroll, { capture: true })
      target.removeEventListener('pointerdown', onDown)
      target.removeEventListener('pointerup', onUp)
      target.removeEventListener('pointercancel', onUp)
      target.removeEventListener('pointerenter', onEnter)
      target.removeEventListener('pointerleave', onLeave)
      delete host.dataset.glassReady
      delete host.dataset.glassTone
      host.style.removeProperty('--glass-bend')
      for (const b of buds) for (const name of ['--glass-drop-x', '--glass-drop-size', '--glass-drop-out']) b.el.style.removeProperty(name)
      canvas.style.scale = ''
      pokeRef.current = null
      pulseRef.current = null
      nodRef.current = null
      unlit()
    }
  }, [material, backdrop, live, roomX, roomY, fixedWidth, except, trigger, disabled, swell, pull])

  return (
    <>
      <GlassStyles />
      <canvas
        ref={canvasRef}
        aria-hidden
        style={{ position: 'absolute', zIndex: -1, maxWidth: 'none', pointerEvents: 'none', width: 0, height: 0 }}
      />
    </>
  )
}

export default GlassLayer

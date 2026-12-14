// (Graphisual fork) The page's side of the glass's lane. The engine stays on the page, with all of
// the kit's motion: it steps its springs, reads the page and works every frame out as it always
// has. Only the drawing leaves: with a lane, each frame goes as a packet of numbers and pictures to
// a worker (lane/glass.worker.ts), which runs the engine's own drawing (gl-backend.ts) on canvases
// the page has handed over. The uploads, the GPU's work and the copy onto each canvas are then off
// the page's thread.
//
// Two things keep the glass and the page in step:
// - A handed-over canvas is larger than the kit's (`place`): the kit moves and sizes its canvas on
//   any frame, and a canvas resized by the page shows a frame apart from the pixels the worker
//   draws. So the kit's canvas lies somewhere inside the handed-over one, which changes size
//   seldom, and where it lies is in the pixels; the box the page gives it (`lay`) follows that.
// - Words wait for their glass (lane/hold.ts): what a frame writes on the page, that box included,
//   goes on the page when the worker says that frame is drawn, and the engine starts no new frame
//   before then. The worker's answer comes between two showings of the page (a browser shows the
//   page in the same turn as it runs a frame's script, with nothing in between), so whatever reads
//   the page on the next frame, a popup placed by script after its anchor, reads all of it before
//   any of it shows.
//
// Where a worker cannot draw (no OffscreenCanvas, no WebGL2 on one), or with `?glasslane=main` in
// the address, there is no lane: the engine draws on the page (`localDrawer` in engine.ts). A lane
// whose worker can no longer draw gives its canvases back to the page (`revive`).
import type { GlassDrawer, GlassView } from '../engine'
import type { Packet } from '../gl-backend'
import { applyHeld, beginHold, dropHolds, endHold, holdAround, holdOn, writeStyle, type Held } from './hold'
import type { FromLane, Op, ToLane } from './protocol'
import type { BoardData } from '../board-gpu'
import { startTally, tallyUp } from './tally'
import { forcedOn, glassRenderer, GPU_FAILED_KEY, newGraphicsAsked, restartGlass, setGlassRenderer, type GpuReason } from '@/theme/glassPreview'

/** A glass's canvas, handed to the worker. */
type Surface = {
  id: number
  canvas: HTMLCanvasElement
  style: CSSStyleDeclaration
  ctx: CanvasRenderingContext2D
  /** The kit's canvas: its box on its host (CSS px, from the host's padding box) and its size in px. */
  box: { left: number; top: number; width: number; height: number } | null
  devW: number
  devH: number
  /** The point of the host the canvas's middle is pinned to, its size in px, and where the kit's canvas lay in it when last drawn. */
  anchor: { x: number; y: number } | null
  bufW: number
  bufH: number
  at: { x: number; y: number; w: number; h: number } | null
  /** What the kit has written on its canvas: its `scale` (undoing its host's stretch) about its `transform-origin`. */
  scale: string
  /** The kit's own cut of its canvas (`clip-path`), and that cut as written on this one. */
  clip: string
  clipped: string
  /** As written on this canvas: its zoom, the kit's scale, and the point that scale is about. */
  zoom: string
  scaled: string
  pivot: string
  origin: string
  /** What the page was last told of it. */
  left: string
  top: string
  stale: boolean
  /** Without the worker (`revive`): the canvas the page draws on in this one's place, and its context. */
  fresh: HTMLCanvasElement | null
  real: CanvasRenderingContext2D | null
}

export type GlassLane = {
  /** The engine's drawer; null where the lane cannot draw. */
  drawer: (onLost: () => void, onReset?: () => void) => GlassDrawer | null
  /** A view's canvas, handed over: what the view holds in place of its 2D context. Null where it cannot be handed over. */
  surface: (canvas: HTMLCanvasElement) => CanvasRenderingContext2D | null
  /**
   * Another drawing in this lane's worker (the canvas controls', controls/glass/runtime.ts): it hears the
   * worker's messages that are not the engine's, and `gone` when the worker is no more.
   */
  join: (guest: LaneGuest) => { send: (message: ToLane, transfer?: Transferable[]) => void; leave: () => void }
}
export type LaneGuest = { message: (m: FromLane) => void; gone: () => void }

/** Which way the glass is drawn when the address does not say (`?glasslane=main`, `?glasslane=worker`). */
const DEFAULT: 'main' | 'worker' = 'worker'
/** A worker that has failed here is not tried again (this tab). */
const FAILED = 'glass-lane-failed'
const NONE: string[] = []
const NONE_SIZES: number[] = []
/** How long a frame waits for the worker to draw the one before it, ms. */
const LATE = 250
/** How long the first frame waits for a worker that has yet to answer any, ms: then the page draws (`lost`). */
const MUTE = 600
/**
 * The same, while the worker gets WebGPU ready (the new graphics: its shaders compile the first
 * time), counted until it says it can draw; then `MUTE` from then. Above the worker's own budget
 * (`GPU_BUDGET` in glass.worker.ts), so that it falls back to its WebGL lane before the page gives up on it.
 */
const MUTE_PREPARING = 2600

let lane: (GlassLane & { end: () => void; shown: (done: () => void) => void }) | null | undefined
/**
 * How often the worker lost its drawing on this load, and whether it is to be started again when
 * the glass next comes to the page (`leaveGlassLane`): after the first loss only. One that loses
 * it twice draws on the page until the next load.
 */
let losses = 0
let again = false
let numbered = 0

/** The address as it was when this file was first run (an app may have rewritten it since). */
const LOADED = typeof location === 'undefined' ? '' : location.href
/**
 * What the address the page was opened with says; nothing of it is kept. (The browser's own record
 * of that address first; behind a service worker WebKit gives the file served in its place, so
 * the address this file found is asked too.)
 */
function asked(name: string) {
  try {
    const opened = (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.name
    return (opened ? new URL(opened).searchParams.get(name) : null) ?? new URL(LOADED || location.href).searchParams.get(name)
  } catch {
    return null
  }
}
/** Canvases handed to a worker that can no longer draw: what each one's view draws with, on the page (`revive`). */
const revived = new WeakMap<HTMLCanvasElement, CanvasRenderingContext2D>()
/** What a view draws such a canvas with (its own context cannot be had: the canvas was handed over). */
export const revivedSurface = (canvas: HTMLCanvasElement) => revived.get(canvas)
/** Can a worker draw the glass here? Asked once, on the page: a canvas of its own, off the page, with WebGL2. */
function supported() {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof HTMLCanvasElement.prototype.transferControlToOffscreen !== 'function') return false
  if (typeof OffscreenCanvas.prototype.transferToImageBitmap !== 'function') return false
  try {
    if (sessionStorage.getItem(FAILED)) return false
    const probe = new OffscreenCanvas(1, 1)
    const gl = probe.getContext('webgl2')
    if (!gl || !new OffscreenCanvas(1, 1).getContext('2d')) return false
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    return true
  } catch {
    return false
  }
}

/** The lane, started when first asked for; null: the glass is drawn on the page. */
export function glassLane(): GlassLane | null {
  if (lane !== undefined) return lane
  if (typeof window === 'undefined') return null
  if (asked('glassdebug') !== null) startTally()
  const mode = asked('glasslane') ?? DEFAULT
  lane = mode === 'worker' && supported() ? start() : null
  // (The new graphics need the worker: without one, the switch's status says so.)
  if (!lane && newGraphicsAsked()) setGlassRenderer({ state: 'fallback', why: 'no-lane' })
  // (No lane here: a worker started ahead for it has nothing to do.)
  if (!lane) early()?.terminate()
  return lane
}
/**
 * Tells `done` once the glass drawn so far is on the screen. A worker's canvas reaches the screen
 * with the worker's own next frame, which can be a frame or more after the page has heard that the
 * drawing is done; glass drawn on the page is on the screen with the page's own frame.
 */
export function glassOnScreen(done: () => void) {
  if (lane) lane.shown(done)
  else done()
}
/**
 * (Graphisual fork) The lane's worker has said it can draw (it has its WebGL), or has drawn a
 * frame: glass is on its way, even if none has reached the page yet. False again once the worker
 * is lost. For whoever decides how long a page waits for its glass (`src/liquid/ready.ts`).
 */
let able = false
export const glassLaneAble = () => able
/** No glass can be drawn here at all (no WebGL2): the lane, or a worker started ahead for it, is ended. */
export function noGlassLane() {
  lane?.end()
  if (typeof window !== 'undefined') early()?.terminate()
}
/** Which way the glass is drawn here: 'worker', or 'main'. */
export const glassLaneMode = () => (lane ? 'worker' : 'main')

/** Hosts whose canvas was given back to the page (`revive`): what puts each one's own `removeChild` and `insertBefore` back. */
const handedBack = new Map<HTMLElement, () => void>()
/** Each handed-over canvas that has left the page, and the page's canvas in its place. */
const pairs = new WeakMap<Node, HTMLCanvasElement>()
/** What else is shut down when the glass is gone from the page (the canvas controls' runtime), once. */
const leavers = new Set<() => void>()
export const onLeaveGlass = (leave: () => void) => void leavers.add(leave)
/**
 * The glass is gone from the page (the kit's engine is shut down): nothing of the lane's stays on
 * the elements the glass was on (the stand-ins of lane/hold.ts, and what `revive` put on a host).
 */
export function leaveGlassLane() {
  for (const leave of [...leavers]) leave()
  leavers.clear()
  dropHolds()
  for (const undo of handedBack.values()) undo()
  handedBack.clear()
  if (lane === null && again) lane = undefined
  again = false
}

/** The worker draws with WebGPU (the new graphics): what changes on the board goes to it as data (`sendBoard`). */
let gpuLane = false
/** How long the worker took to get WebGPU ready on this load (ms; for the tests and the evidence). */
let gpuReadyMs: number | null = null
export const glassGpuReadyMs = () => gpuReadyMs
/**
 * Whether this lane asks its worker for WebGPU: the new graphics are asked for (Liquid's switch, or
 * `?glassrenderer=one`) and have not failed in this tab (only the address tries them again). A
 * failure is told to the switch's status line.
 */
function gpuWanted(): boolean {
  if (!newGraphicsAsked()) {
    setGlassRenderer({ state: 'today' })
    return false
  }
  let failed: string | null = null
  try {
    failed = sessionStorage.getItem(GPU_FAILED_KEY)
  } catch {
    /* (No storage: tried every time.) */
  }
  if (failed && !forcedOn()) {
    // (Failed earlier in this tab: said so, with the reason and the browser's words as they were then.)
    const { why, detail } = readFailure(failed)
    setGlassRenderer({ state: 'fallback', why, detail, earlier: !justFailed })
    justFailed = false
    return false
  }
  setGlassRenderer({ state: 'preparing' })
  return true
}
/** The tab's remembered WebGPU failure (`GPU_FAILED_KEY`): its reason and the browser's words (a bare reason from before these were kept). */
function readFailure(saved: string): { why: GpuReason; detail?: string } {
  try {
    const { why, detail } = JSON.parse(saved) as { why: GpuReason; detail?: string }
    return { why, detail }
  } catch {
    return { why: saved as GpuReason }
  }
}
/**
 * (Tests, `?glassgpufail=linger`) A WebGPU worker was ended without letting go of its GPU first
 * (and none has let go since): the next one is told to fail while drawing, as a browser that still
 * holds the ended worker's device and memory may make it. `linger-nodispose` ends workers that way
 * (as before `dispose`).
 */
let gpuHeld = false
/** WebGPU has just failed in the lane before this one (which starts afresh for it): not an earlier failure. */
let justFailed = false
/** How long the last ended worker took to let go of its GPU (ms; null: it was ended without, after the wait). For the tests. */
let lastDisposeMs: number | null = null
/**
 * The glass is tried afresh in a worker though it failed there earlier in this tab (Liquid's
 * "New graphics" switch turned by hand): the remembered failure is forgotten.
 */
export function retryGlassLane() {
  try {
    sessionStorage.removeItem(FAILED)
  } catch {
    /* (No storage.) */
  }
  if (lane === null) lane = undefined
  losses = 0
}
let boardSink: ((op: Op) => void) | null = null
const gpuWatchers = new Set<(on: boolean) => void>()
export const glassGpuLane = () => gpuLane
export const onGlassGpuLane = (watch: (on: boolean) => void) => {
  gpuWatchers.add(watch)
  return () => void gpuWatchers.delete(watch)
}
const setGpuLane = (on: boolean) => {
  if (gpuLane === on) return
  gpuLane = on
  for (const watch of gpuWatchers) watch(on)
}
/** The graph's data for the board the WebGPU lane draws under pictures taken without it; it reaches the worker before the next frame. */
export function sendBoard(board: BoardData) {
  boardGen++
  boardSink?.({ o: 'board', board })
}
/**
 * (Prototype) How many times the board has been sent to the lane: glass that reads a picture with the
 * graph left out is drawn again when this changes (the board under it has), not on every frame it moves.
 */
let boardGen = 0
export const boardGeneration = () => boardGen
/**
 * A worker of this lane that the page started before this file had come (under `EARLY`, with its
 * `init` sent, so its shaders are compiled by the time the first glass asks for a frame; the
 * Liquid theme's page does so when it opens, see `liquidHead` in vite.config.ts), taken once. Not one
 * that has failed since (`failed`, set by whoever started it): the lane then starts its own, and
 * hears that one fail.
 */
const EARLY = '__glassWorker'
function early(): Worker | null {
  const held = window as unknown as Record<string, (Worker & { failed?: boolean }) | undefined>
  const worker = held[EARLY]
  if (!worker) return null
  delete held[EARLY]
  if (!worker.failed) return worker
  worker.terminate()
  return null
}

function start(): GlassLane & { end: () => void; shown: (done: () => void) => void } {
  const debug = asked('glassdebug') !== null
  const worker = early() ?? new Worker(new URL('./glass.worker.ts', import.meta.url), { type: 'module' })
  const send = (message: ToLane, transfer: Transferable[] = []) => worker.postMessage(message, transfer)
  const surfaces = new WeakMap<HTMLCanvasElement, Surface>()
  const live = new Map<number, Surface>()
  let onLost: (() => void) | null = null
  /** WebGPU's device was replaced: whoever draws here sends everything again (`laneEngine` in engine.ts). */
  let onReset: (() => void) | null = null
  /** The drawer last handed out: only its `dispose` ends the lane (an engine replaced after a reset lets go of its own). */
  let current: GlassDrawer | null = null
  let ended = false
  const gpuAsked = gpuWanted()
  /** The worker is getting WebGPU ready (`preparing`), and when it said it can draw (`ready`). */
  let preparing = false
  let readyAt = 0
  const guests = new Set<LaneGuest>()

  // ── Frames ────────────────────────────────────────────────────────────────────────────────
  /** What the frame being worked out asks of the worker, the pictures it hands over, and what to call once it is drawn. */
  let ops: Op[] = []
  let handed: Transferable[] = []
  let dones: (() => void)[] = []
  let inFrame = false
  /** The frame the worker has yet to draw: what it wrote on the page, held until then. */
  let pending: { seq: number; held: Held; dones: (() => void)[]; at: number } | null = null
  let seq = 0
  const counts = { frames: 0, waited: 0, late: 0, applied: 0 }
  // (`?glassdebug=stamp`, for the tests: the worker stamps each canvas's corner with the number of the
  // frame it shows, and this square in the page's corner carries the number of the frame whose
  // writes the page last applied. Seen together in one picture of the screen, they tell whether
  // the page and its glass show the same frame.)
  let tag: HTMLElement | null = null
  if (asked('glassdebug') === 'stamp') {
    tag = document.createElement('div')
    tag.dataset.glassFrameTag = ''
    tag.dataset.glassSkip = ''
    tag.style.cssText = 'position:fixed;left:0;top:0;width:4px;height:4px;z-index:2147483647;pointer-events:none'
    document.body.appendChild(tag)
  }
  /** (`drawn: false`: the frame was never drawn, and nobody is told that it was.) */
  const settle = (drawn = true) => {
    const p = pending
    if (!p) return
    pending = null
    applyHeld(p.held)
    counts.applied = p.seq
    if (tag) tag.style.background = `rgb(${p.seq & 255} ${(p.seq >> 8) & 255} 7)`
    if (drawn) for (const done of p.dones) done()
  }
  /** The worker has answered a frame. One that never has, by `MUTE` after its first frame, cannot draw. */
  let answered = false
  let giving = false
  /** What is asked outside a frame (a view taken away, a canvas emptied) goes at once, in order. */
  const loose = (op: Op) => {
    if (ended) return
    if (inFrame) return void ops.push(op)
    if (!ops.length) queueMicrotask(flush)
    ops.push(op)
  }
  boardSink = loose
  const flush = () => {
    if (inFrame || !ops.length || ended) return
    send({ t: 'frame', seq: 0, ops })
    ops = []
  }

  // ── A canvas in the lane ──────────────────────────────────────────────────────────────────
  /** Device px per CSS px of the kit's canvases (the engine's own: 2 at most). */
  const density = () => Math.min(window.devicePixelRatio || 1, 2)
  /** What the page shows of a canvas: its box, the kit's own `scale` on it (about the kit's own origin) and the kit's cut of it. */
  const lay = (s: Surface) => {
    s.stale = false
    if (!s.at || !s.box) return
    const k = density()
    // The canvas is zoomed out until one of its px is one of the kit's canvas's (`zoom`, which
    // lays it out as the kit's own is laid out: a transform carried it a device px aside in WebKit
    // under a host that lies between px). Every length on it is then in its own px: its corner is
    // the kit's corner, less where the kit's canvas lies in it.
    const zoom = `${1 / k}`
    if (zoom !== s.zoom) writeStyle(s.style, 'zoom', (s.zoom = zoom), true)
    const left = `${+(s.box.left * k - s.at.x).toFixed(4)}px`
    const top = `${+(s.box.top * k - s.at.y).toFixed(4)}px`
    if (left !== s.left) writeStyle(s.style, 'left', (s.left = left), true)
    if (top !== s.top) writeStyle(s.style, 'top', (s.top = top), true)
    // The kit's `scale`, about the kit's origin, which it gives from its own canvas's corner.
    if (s.scale !== s.scaled) writeStyle(s.style, 'scale', (s.scaled = s.scale), true)
    const [ox, oy = ox] = s.origin.split(' ').map((v) => parseFloat(v) || 0)
    const origin = s.scale ? `${+(s.at.x + ox * k).toFixed(3)}px ${+(s.at.y + oy * k).toFixed(3)}px` : ''
    if (origin !== s.pivot) writeStyle(s.style, 'transform-origin', (s.pivot = origin), true)
    // The kit's cut of its canvas, in this one's px.
    const clip = s.clip ? clipIn(s.clip, s.at.x, s.at.y, s.at.w, s.at.h, k) : ''
    if (clip !== s.clipped) writeStyle(s.style, 'clip-path', (s.clipped = clip), true)
  }
  /**
   * A cut the kit wrote for its own canvas (`inset(…px …)`, or a `path()` of straight lines, both in
   * CSS px from its canvas's corner), as it lies on the handed-over one: in that one's px, from
   * that one's corner. A cut of another form is given up (the canvas is then shown whole).
   */
  const clipIn = (clip: string, x: number, y: number, w: number, h: number, k: number): string => {
    const n = (v: number) => +v.toFixed(3)
    const inset = /^inset\(([^)]*)\)$/.exec(clip)
    if (inset) {
      const parts = inset[1].trim().split(/\s+/)
      if (parts.length > 4 || parts.some((v) => !/^-?[\d.]+px$/.test(v))) return ''
      const [t, r = t, b = t, l = r] = parts.map(parseFloat)
      // (Never beyond this canvas's own edges: it is cut there in any case.)
      return `polygon(${[[l, t], [w / k - r, t], [w / k - r, h / k - b], [l, h / k - b]].map(([px, py]) => `${n(x + px * k)}px ${n(y + py * k)}px`).join(', ')})`
    }
    // (As a polygon, whose lengths the zoom carries: the outline, then the hole, joined by a line gone over twice.)
    const path = /^path\(\s*evenodd\s*,\s*"([^"]*)"\s*\)$/.exec(clip)
    if (!path) return ''
    const shapes: string[][] = []
    let px = 0
    let py = 0
    for (const [, cmd, rest] of path[1].matchAll(/([A-Za-z])([^A-Za-z]*)/g)) {
      const v = rest.trim().split(/[\s,]+/).filter(Boolean).map(Number)
      if (cmd === 'Z') continue
      if (cmd === 'M' && v.length === 2) shapes.push([]), ([px, py] = v)
      else if (cmd === 'L' && v.length === 2) [px, py] = v
      else if (cmd === 'H' && v.length === 1) px = v[0]
      else if (cmd === 'V' && v.length === 1) py = v[0]
      else return ''
      if (!shapes.length) return ''
      shapes[shapes.length - 1].push(`${n(x + px * k)}px ${n(y + py * k)}px`)
    }
    if (shapes.length > 2 || shapes.some((points) => points.length < 3)) return ''
    return `polygon(evenodd, ${shapes.map((points) => [...points, points[0]].join(', ')).join(', ')})`
  }
  /**
   * Where the kit's canvas lies in the handed-over one for this frame: around the handed-over
   * one's middle, which stands for one point of the host (the middle of the first canvas the kit
   * laid out), on whole px. The handed-over canvas grows when the kit's no longer fits, with room
   * to spare (the page shows its px as they are, never stretched: until it has the new size it
   * shows the old one's worth of them).
   */
  const place = (s: Surface) => {
    const box = s.box!
    const k = density()
    // (A whole number of CSS px from the kit's canvas's own corner: the browser lays a box out on whole
    // px, and the kit's canvas, as the kit places it, lies on them.)
    if (!s.anchor) s.anchor = { x: box.left + Math.round(s.devW / 2 / k), y: box.top + Math.round(s.devH / 2 / k) }
    // A whole number of CSS px from the middle (where a CSS px is a whole number of the canvas's):
    // the handed-over canvas's corner then lies on the screen's px as the kit's own canvas's does,
    // and the browser fits both to the screen alike (a phone shows two of the canvas's px on three
    // of its own).
    const step = Number.isInteger(k) ? k : 1
    const left = Math.round(((box.left - s.anchor.x) * k) / step) * step
    const top = Math.round(((box.top - s.anchor.y) * k) / step) * step
    const needW = 2 * Math.max(-left, left + s.devW) + 2
    const needH = 2 * Math.max(-top, top + s.devH) + 2
    // (Half of it a whole number of CSS px, so that its corner lies on whole px too.)
    const whole = 2 * Math.ceil(k)
    const fit = (need: number, has: number) => (need <= has ? has : whole * Math.ceil((need * 1.25 + 16) / whole))
    const w = fit(needW, s.bufW)
    const h = fit(needH, s.bufH)
    let wipe = false
    if (w !== s.bufW || h !== s.bufH) {
      s.bufW = w
      s.bufH = h
      writeStyle(s.style, 'width', `${w}px`, true)
      writeStyle(s.style, 'height', `${h}px`, true)
    } else if (s.at && (s.at.x !== w / 2 + left || s.at.y !== h / 2 + top || s.at.w !== s.devW || s.at.h !== s.devH)) wipe = true
    s.at = { x: w / 2 + left, y: h / 2 + top, w: s.devW, h: s.devH }
    lay(s)
    return wipe
  }

  const surface = (canvas: HTMLCanvasElement): CanvasRenderingContext2D | null => {
    const known = surfaces.get(canvas)
    if (known) return known.ctx
    if (ended) return null
    let offscreen: OffscreenCanvas
    try {
      offscreen = canvas.transferControlToOffscreen()
    } catch {
      return null
    }
    const style = canvas.style
    const s: Surface = {
      id: ++numbered,
      canvas,
      style,
      ctx: null as unknown as CanvasRenderingContext2D,
      box: null,
      devW: 0,
      devH: 0,
      anchor: null,
      bufW: 0,
      bufH: 0,
      at: null,
      scale: '',
      origin: '',
      clip: '',
      clipped: '',
      zoom: '',
      scaled: '',
      pivot: '',
      left: '',
      top: '',
      stale: false,
      fresh: null,
      real: null,
    }
    // All a view asks of its context is to empty its canvas (when it is taken away, or has nothing
    // to show). Without the worker it is the context of the canvas the page draws on in its place.
    // (A canvas already off the page is left as it is: the worker would empty it at once, a frame
    // or more before the page is seen without it, and the control would stand there without its glass.)
    const stub = { canvas, clearRect: () => void (canvas.isConnected && loose({ o: 'clear', surface: s.id })) }
    s.ctx = new Proxy(stub, {
      get: (_, key) => {
        if (!s.real) return Reflect.get(stub, key)
        const value = Reflect.get(s.real, key)
        return typeof value === 'function' ? value.bind(s.real) : value
      },
      set: (_, key, value) => (s.real ? Reflect.set(s.real, key, value) : true),
    }) as unknown as CanvasRenderingContext2D
    surfaces.set(canvas, s)
    live.set(s.id, s)
    Object.assign(style, { left: '0px', top: '0px', objectFit: 'none', objectPosition: '50% 50%', maxWidth: 'none', maxHeight: 'none' })
    // What the kit writes on its canvas (the `scale` that undoes its host's stretch, about an
    // origin in the kit's own canvas, and its cut of the canvas) is kept, and shown as it comes out on this one.
    holdOn(canvas, {
      set: (name, value) => {
        if (s.fresh) {
          // (Without the worker: the page's own canvas is styled as the kit styles this one.)
          if (name === 'css-text') return false
          for (const style of [s.style, s.fresh.style]) {
            if (value === '') style.removeProperty(name)
            else style.setProperty(name, value)
          }
          return true
        }
        if (name !== 'scale' && name !== 'transform-origin' && name !== 'clip-path') return false
        if (name === 'scale') s.scale = value
        else if (name === 'clip-path') s.clip = value
        else s.origin = value
        s.stale = true
        if (!inFrame) lay(s)
        return true
      },
      get: (name) => (s.fresh ? undefined : name === 'scale' ? s.scale : name === 'transform-origin' ? s.origin : name === 'clip-path' ? s.clip : undefined),
    })
    if (canvas.parentElement) holdAround(canvas.parentElement)
    send({ t: 'surface', id: s.id, canvas: offscreen }, [offscreen])
    return s.ctx
  }
  /** Canvases that have left the page are let go of, a while after a view goes. */
  let sweeping = 0
  const sweep = () => {
    if (sweeping || ended) return
    sweeping = window.setTimeout(() => {
      sweeping = 0
      for (const [id, s] of live) {
        if (s.canvas.isConnected) continue
        live.delete(id)
        loose({ o: 'release', surface: id })
      }
    }, 2000)
  }

  // ── Pictures ──────────────────────────────────────────────────────────────────────────────
  let copying: { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D | null } | null = null
  /** A picture as the worker takes it. A canvas of the engine's own is handed over whole (it paints it anew each time); any other is copied. */
  const bitmap = (source: HTMLCanvasElement | null | undefined): ImageBitmap | null | undefined => {
    if (!source) return source
    let out: ImageBitmap
    if (source instanceof OffscreenCanvas) out = source.transferToImageBitmap()
    else {
      copying ??= (() => {
        const canvas = new OffscreenCanvas(1, 1)
        return { canvas, ctx: canvas.getContext('2d') }
      })()
      const { canvas, ctx } = copying
      if (canvas.width !== source.width || canvas.height !== source.height) {
        canvas.width = source.width
        canvas.height = source.height
      } else ctx?.clearRect(0, 0, canvas.width, canvas.height)
      ctx?.drawImage(source, 0, 0)
      out = canvas.transferToImageBitmap()
    }
    handed.push(out)
    tallyUp('handed')
    return out
  }

  // ── The engine's drawer ───────────────────────────────────────────────────────────────────
  /** The uniforms each glass's last frame named, and their sizes: sent again only when they change. */
  const uniforms = new Map<number, { names: string[]; sizes: number[] }>()
  const drawer: GlassDrawer = {
    // (Canvases of the page's thread that are no part of the page: each picture painted on one is handed to the worker whole.)
    canvas: () => new OffscreenCanvas(300, 150) as unknown as HTMLCanvasElement,
    begin: () => {
      if (pending) {
        // The worker has yet to draw the last frame: this one waits (it is worked out when that
        // one shows). A worker that does not answer is not waited for long.
        const waited = performance.now() - pending.at
        // (While the worker gets WebGPU ready, a first frame waits longer: `MUTE_PREPARING`, then `MUTE` from when it is ready.)
        const quiet = gpuAsked && readyAt ? performance.now() - Math.max(pending.at, readyAt) : waited
        const mute = gpuAsked && preparing && !readyAt ? MUTE_PREPARING : MUTE
        if (waited < LATE || (!answered && quiet < mute)) {
          counts.waited++
          return false
        }
        if (!answered) {
          // No frame was ever answered: this worker does not draw (it never started, or hangs).
          // The page draws from here on, as when the worker says it cannot; told outside this
          // frame, which belongs to the engine that is then shut down.
          if (!giving) setTimeout(() => lost(false))
          giving = true
          return false
        }
        counts.late++
        settle()
      }
      inFrame = true
      beginHold()
      return true
    },
    end: () => {
      for (const s of live.values()) if (s.stale) lay(s)
      inFrame = false
      const draws = ops.some((op) => op.o === 'draw')
      const held = endHold(draws)
      if (!draws) return ops.length ? flush() : undefined
      counts.frames++
      pending = { seq: ++seq, held, dones, at: performance.now() }
      send({ t: 'frame', seq, ops }, handed)
      ops = []
      handed = []
      dones = []
    },
    box: (v, m) => {
      const s = surfaces.get(v.canvas)
      if (s) s.box = { left: m.left, top: m.top, width: m.width, height: m.height }
    },
    size: (v, devW, devH) => {
      const s = surfaces.get(v.canvas)
      if (!s || (s.devW === devW && s.devH === devH)) return false
      s.devW = devW
      s.devH = devH
      return true
    },
    draw: (v, packet, drawn) => {
      const s = surfaces.get(v.canvas)
      if (!s || !s.box) return null
      const wipe = place(s)
      // The uniforms' names and sizes go only when they change; their values as one block of numbers.
      const { names, sizes } = packet
      let last = uniforms.get(packet.view)
      let named = !last || names.length !== last.names.length
      for (let i = 0; !named && i < names.length; i++) named = names[i] !== last!.names[i] || sizes[i] !== last!.sizes[i]
      if (named) uniforms.set(packet.view, (last = { names: names.slice(), sizes: sizes.slice() }))
      const values = new Float64Array(packet.values)
      const sent: Packet<ImageBitmap> = {
        ...packet,
        shared: packet.shared && { ...packet.shared, source: bitmap(packet.shared.source) ?? null },
        back: bitmap(packet.back),
        // (All of its own picture goes: a part of it is not cut out here.)
        part: null,
        front: bitmap(packet.front),
        around: bitmap(packet.around),
        names: named ? last!.names : NONE,
        sizes: named ? last!.sizes : NONE_SIZES,
        values,
      }
      ops.push({ o: 'draw', surface: s.id, bufW: s.bufW, bufH: s.bufH, x: s.at!.x, y: s.at!.y, wipe, named, packet: sent })
      dones.push(drawn)
      return null
    },
    drop: (_v: GlassView, id: number) => {
      uniforms.delete(id)
      loose({ o: 'drop', view: id })
      sweep()
    },
    forget: (id) => loose({ o: 'forget', id }),
    dispose: () => end(),
  }

  // ── Without the worker ────────────────────────────────────────────────────────────────────
  /**
   * The worker can no longer draw, and a canvas handed to it cannot be taken back: the page puts a
   * canvas of its own in each one's place, and draws there (the engine is told, and takes its
   * drawing back: `laneEngine` in engine.ts). The handed-over canvas leaves the page. The kit and
   * React still hold it, so it answers for the page's canvas from there: where it is (its parent,
   * its box, whether it is on the page), what the kit writes on it, and its leaving (React takes
   * it off its host, or puts a sibling before it: the host does that to the page's canvas).
   */
  const revive = () => {
    for (const s of live.values()) {
      const kept = s.canvas
      const host = kept.parentElement
      if (!host) continue
      // The canvas as the kit has it: none of the lane's own placing, and the kit's own scale and cut.
      for (const name of ['zoom', 'object-fit', 'object-position', 'max-width', 'max-height', 'left', 'top', 'width', 'height']) s.style.removeProperty(name)
      for (const [name, value] of [['scale', s.scale], ['transform-origin', s.origin], ['clip-path', s.clip]]) {
        if (value) s.style.setProperty(name, value)
        else s.style.removeProperty(name)
      }
      const fresh = document.createElement('canvas')
      for (const a of kept.attributes) if (a.name !== 'style' && a.name !== 'width' && a.name !== 'height') fresh.setAttribute(a.name, a.value)
      fresh.style.cssText = s.style.cssText
      kept.replaceWith(fresh)
      // (A handed-over canvas cannot be sized: its size is the page's canvas's.)
      for (const side of ['width', 'height'] as const) Object.defineProperty(kept, side, { configurable: true, get: () => fresh[side], set: (value: number) => void (fresh[side] = value) })
      for (const key of ['parentElement', 'parentNode', 'isConnected'] as const) Object.defineProperty(kept, key, { configurable: true, get: () => fresh[key] })
      kept.getBoundingClientRect = () => fresh.getBoundingClientRect()
      kept.remove = () => fresh.remove()
      if (!handedBack.has(host)) {
        host.removeChild = function <T extends Node>(this: HTMLElement, child: T): T {
          const mine = pairs.get(child)
          if (!mine) return Node.prototype.removeChild.call(this, child) as T
          pairs.delete(child)
          if (mine.parentNode === this) Node.prototype.removeChild.call(this, mine)
          return child
        }
        host.insertBefore = function <T extends Node>(this: HTMLElement, node: T, before: Node | null): T {
          return Node.prototype.insertBefore.call(this, node, (before && pairs.get(before)) ?? before) as T
        }
        handedBack.set(host, () => {
          delete (host as { removeChild?: unknown }).removeChild
          delete (host as { insertBefore?: unknown }).insertBefore
        })
      }
      s.fresh = fresh
      s.real = fresh.getContext('2d')
      revived.set(kept, s.ctx)
      pairs.set(kept, fresh)
    }
  }
  /** The worker can no longer draw (`retry`: it may be tried again, see `again`): the page draws from here on. */
  const lost = (retry: boolean, detail?: string) => {
    if (ended) return
    if (gpuAsked && glassRenderer().state !== 'fallback') setGlassRenderer({ state: 'fallback', why: 'error', detail })
    again = retry && ++losses < 2
    if (!retry) {
      try {
        sessionStorage.setItem(FAILED, '1')
      } catch {
        /* (No storage: it is tried again on the next load.) */
      }
    }
    end()
    lane = null
    revive()
    onLost?.()
  }
  const stats = new Map<number, (stats: Record<string, number>) => void>()
  /** Who waits to hear that what the worker has drawn is on the screen (`shown`). */
  const showing = new Map<number, () => void>()
  worker.onmessage = (e: MessageEvent<FromLane>) => {
    const m = e.data
    if (m.t === 'disposed') {
      lastDisposeMs = Math.round(m.at - (performance.timeOrigin + endedAt))
      return letGo()
    }
    if (ended) return
    if (m.t === 'preparing') {
      // (The glass is on its way: the page's curtain waits for it as for a slow phone, see `ready.ts`.)
      preparing = true
      able = true
    }
    if (m.t === 'ready') {
      able = true
      readyAt ||= performance.now()
      if (m.renderer === 'webgpu') {
        if (m.ms !== undefined) gpuReadyMs = m.ms
        setGpuLane(true)
        setGlassRenderer({ state: 'new', recovered: 0 })
      } else if (gpuAsked && m.why) {
        // (A browser with WebGPU on the page but not in a worker says only that the worker has none.)
        const why = m.why === 'no-webgpu' && !window.isSecureContext ? 'insecure' : m.why === 'no-webgpu' && 'gpu' in navigator ? 'no-worker-webgpu' : m.why
        setGlassRenderer({ state: 'fallback', why, detail: m.detail })
      }
    }
    if (m.t === 'reset') {
      // A new WebGPU device draws: it has nothing yet, so every glass sends all of itself again.
      uniforms.clear()
      settle()
      setGlassRenderer({ state: 'new', recovered: m.recovered })
      onReset?.()
    } else if (m.t === 'gpu-failed') {
      // WebGPU cannot go on here: this tab draws today's way from now on, and the glass starts
      // afresh that way (with the page held as it is meanwhile), or draws on the page if it cannot.
      try {
        sessionStorage.setItem(GPU_FAILED_KEY, JSON.stringify({ why: m.why, detail: m.detail }))
      } catch {
        /* (No storage: the next start tries WebGPU again.) */
      }
      setGlassRenderer({ state: 'fallback', why: m.why, detail: m.detail })
      justFailed = true
      if (!restartGlass()) lost(true)
    }
    if (m.t === 'ack') {
      answered = true
      able = true
      // (An answer comes between two showings of the page, never between a frame's script and its
      // showing: what goes on the page here is read by all of the next frame's script before it shows.)
      if (pending?.seq === m.seq) settle()
    } else if (m.t === 'failed') {
      able = false
      setGpuLane(false)
      lost(false)
    } else if (m.t === 'lost') {
      able = false
      setGpuLane(false)
      lost(true)
    }
    else if (m.t === 'shown') {
      const done = showing.get(m.id)
      showing.delete(m.id)
      done?.()
    } else if (m.t === 'stats') {
      stats.get(m.id)?.(m.stats)
      stats.delete(m.id)
    } else if (m.t !== 'ready' && m.t !== 'preparing' && m.t !== 'reset' && m.t !== 'gpu-failed') for (const guest of guests) guest.message(m)
  }
  worker.addEventListener('error', (e) => {
    able = false
    lost(false, `worker: ${(e as ErrorEvent).message || 'error'}`)
  })
  const fail = asked('glassgpufail')
  const lingers = fail === 'linger' || fail === 'linger-nodispose'
  send({ t: 'init', debug: asked('glassdebug') === 'stamp', renderer: gpuAsked ? 'one' : undefined, fail: fail === 'adapter' || fail === 'shader' || fail === 'slow' || fail === 'delay' ? fail : lingers && gpuHeld ? 'linger' : undefined })
  /** When the lane was ended (how long its worker took to let go of its GPU, `lastDisposeMs`, for the tests). */
  let endedAt = 0
  /** The worker is ended, once it has let go of its GPU (or after a moment, whatever it says). */
  let goneWorker = false
  const letGo = () => {
    if (goneWorker) return
    goneWorker = true
    clearTimeout(lingering)
    worker.terminate()
  }
  let lingering: ReturnType<typeof setTimeout> | undefined

  const end = () => {
    if (ended) return
    ended = true
    const wasGpu = gpuLane || preparing
    boardSink = null
    setGpuLane(false)
    settle(answered)
    for (const done of showing.values()) done()
    showing.clear()
    clearTimeout(sweeping)
    // The worker lets go of its GPU before it is ended (a deliberate end is no failure: its device's
    // loss is not counted), so the next worker finds the GPU free; ended anyway after a moment.
    endedAt = performance.now()
    if (fail === 'linger-nodispose') {
      gpuHeld ||= wasGpu
      letGo()
    } else {
      if (wasGpu) gpuHeld = false
      send({ t: 'dispose' })
      lingering = setTimeout(() => {
        gpuHeld ||= wasGpu
        lastDisposeMs = null
        letGo()
      }, 300)
    }
    for (const guest of [...guests]) guest.gone()
    guests.clear()
    if (lane === self) lane = undefined
    if (debug) delete (window as { __glassLane?: unknown }).__glassLane
    tag?.remove()
  }
  const self = {
    drawer: (lost: () => void, reset?: () => void) => {
      onLost = lost
      onReset = reset ?? null
      const mine: GlassDrawer = { ...drawer, dispose: () => void (current === mine && end()) }
      current = mine
      return mine
    },
    surface,
    join: (guest: LaneGuest) => {
      guests.add(guest)
      return { send: (message: ToLane, transfer?: Transferable[]) => void (ended || send(message, transfer)), leave: () => void guests.delete(guest) }
    },
    end,
    shown: (done: () => void) => {
      if (ended) return done()
      const id = ++numbered
      showing.set(id, done)
      send({ t: 'shown', id })
    },
  }
  if (debug)
    (window as { __glassLane?: unknown }).__glassLane = {
      counts,
      /** How long the worker took to get WebGPU ready (ms), or null. */
      gpuReadyMs: () => gpuReadyMs,
      disposeMs: () => lastDisposeMs,
      pending: () => pending?.seq ?? 0,
      /** (For the tests: the worker loses its drawing, as when the GPU takes it away.) */
      lose: () => send({ t: 'lose' }),
      worker: () =>
        new Promise((done) => {
          const id = ++numbered
          stats.set(id, done)
          send({ t: 'stats', id })
        }),
    }
  return self
}

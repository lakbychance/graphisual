// One shared WebGL2 context draws every glass control and copies the result into each control's
// own <canvas>, so a page full of controls never runs into the browser's GPU context limit.
//
// A view supplies its scene as two Canvas2D layers — `bg` (what sits beneath the
// glass: tracks, fills, labels) and `fg` (crisp content above it) — plus one lens in
// design units. The lens shader is a port of the hero slider's glass pass.
//
// Plain WebGL2, no dependencies. It was written on three.js (WebGPURenderer on its WebGL
// backend, the shader as a TSL node graph), and this draws the same pixels: FRAGMENT is the GLSL
// three made of that graph, statement for statement, with its variables given names.
//
// Graphisual fork of bd3f621 (each change is marked "(Graphisual fork)"; no constant changed):
// a page can name a control's palette with `data-glass-palette` on an element around it, so the
// control need not carry a `data-theme` of its own (which would pull a page theme's styles in);
// a view let go of while another view of the same canvas lives has that view draw again; a press's
// light comes and goes at the page's tempo (QUICK_PACE in engine.ts).
//
// (Graphisual fork) Only the drawing leaves the page. Everything this file asked of the GPU is in
// gl.ts, word for word (the shader, the uploads, the draw, the copy onto the canvas). Where the
// glass has a lane (lane/lane.ts) a worker runs it (lane-worker.ts): this file still steps every
// control, works its lens and both lights out and reads the page, as the kit wrote it, and sends
// each frame as the uniforms' numbers and a tape of what the control painted on its layers
// (tape.ts). The worker draws on a canvas of this file's own, laid beside the control's canvas
// with the same class and style, and handed over; the control's own canvas stays empty. A worker
// that can no longer draw takes that canvas with it, and the control's own canvas is drawn on the
// page from then on, as where there is no lane (`?glasslane=main`). The page then holds a WebGL
// context for the controls only where it draws them itself. `stop` (when the glass leaves the
// page, lane.ts `onLeaveGlass`) takes away every listener and watcher this file added (one abort
// signal; `capture: true` where they took `true`) and that context.
import { CURSOR_LIGHT_ON, HANDED_ON, LIGHT, QUICK_PACE, pace, stepSpring, type Spring } from '../../engine'
import { glassLane, onLeaveGlass } from '../../lane/lane'
import { createControlsGl, createUniforms, packUniforms, type ControlsGl } from './gl'
import type { ControlOp } from './lane-worker'
import type { LensState } from './physics'
import { recorder, sameTape, type Tape } from './tape'
import { glassTokens, hexToRgb, type GlassThemeName, type GlassTokens } from './tokens'

export type GlassViewSpec = {
  /** Canvas size in CSS px. */
  width: number
  height: number
  /** CSS px per design unit. */
  unit: number
  /** Advance animation; return true while anything still moves. */
  step?: (dt: number, reducedMotion: boolean) => boolean
  /** Paint both layers (contexts are cleared and scaled to CSS px) and return the lens. */
  draw: (bg: CanvasRenderingContext2D, fg: CanvasRenderingContext2D, tokens: GlassTokens, theme: GlassThemeName) => LensState
  /** 1 = foreground hides inside the clear lens so the refracted backdrop shows (segmented labels). */
  fgUnderLens?: number
  /** Rim highlight leans toward the cursor. Off = fixed studio lighting. */
  cursorLight?: boolean
  /** Redraw every frame even while nothing moves (the naive loop the site's demo compares against). */
  alwaysRender?: boolean
}

/** Running totals for one view: GPU passes and main-thread time spent in them. */
export type GlassViewStats = { renders: number; ms: number }

export type GlassViewHandle = {
  invalidate: () => void
  dispose: () => void
  stats: () => GlassViewStats
}

const SHADER_DPR_REF = 2.27 // device px per design unit of the hero slider on a typical laptop
/** (Graphisual fork) How many frames the lane may be behind (its answers come a task or two after its drawing) before a control waits to be drawn (its motion goes on). */
const BEHIND = 8

type View = {
  canvas: HTMLCanvasElement
  /** (Graphisual fork) Drawn on the page: the canvas's context, the two layers and their textures, made when it is first drawn there. */
  ctx: CanvasRenderingContext2D | null
  spec: () => GlassViewSpec
  bgCanvas: HTMLCanvasElement | null
  fgCanvas: HTMLCanvasElement | null
  bgTex: WebGLTexture | null
  fgTex: WebGLTexture | null
  /**
   * (Graphisual fork) Drawn in the lane: the canvas handed to the worker (beside the control's
   * own, styled as `css`, the control's canvas's style when last read) and the tapes last sent.
   */
  lane: { id: number; own: HTMLCanvasElement; css: string; bg: Tape | null; fg: Tape | null } | null
  u: ReturnType<typeof createUniforms>
  devW: number
  devH: number
  dpr: number
  dirty: boolean
  visible: boolean
  surface: string
  /** Last lens centre in design units, for aiming the cursor light. */
  lensX: number
  lensY: number
  /** Where the cursor light last pointed, in half degrees (9999 = nowhere yet). */
  aim: number
  /** Last lens half size in design units, as drawn (0 while it is hidden). */
  lensHx: number
  lensHy: number
  /** Pointer light (LIGHT in engine.ts): how bright, where from the lens centre (CSS px), and why. */
  light: { glow: Spring; x: number; y: number; press: boolean; key: boolean }
  renders: number
  renderMs: number
}

type Vec3 = [number, number, number]

function makeLayer() {
  const canvas = document.createElement('canvas')
  canvas.width = 2
  canvas.height = 2
  return canvas
}

function themeOf(el: HTMLElement): GlassThemeName {
  // (Graphisual fork) A palette named for the controls inside (`data-glass-palette`) wins.
  const palette = el.closest('[data-glass-palette]')?.getAttribute('data-glass-palette')
  if (palette) return palette === 'dark' ? 'dark' : 'light'
  // The nearest data-theme wins; otherwise a Tailwind/shadcn-style class="dark" on <html>.
  const scoped = el.closest('[data-theme]')?.getAttribute('data-theme')
  if (scoped) return scoped === 'dark' ? 'dark' : 'light'
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

function setVec3(u: Vec3, hex: string) {
  const [r, g, b] = hexToRgb(hex)
  u[0] = r
  u[1] = g
  u[2] = b
}

/** (Graphisual fork) Lanes whose worker could not draw the controls: not asked again. */
const failed = new WeakSet<object>()
let numbered = 0

async function createRuntime() {
  const views = new Set<View>()
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)')

  // The loop runs only while a control moves, a view is dirty or the cursor light changes;
  // at rest it stops completely, and whatever can change a control wakes it.
  let raf = 0
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(tick)
  }

  // ── (Graphisual fork) The drawing: on the page, or in the glass's lane ─────────────────────
  /** The page's own drawing (gl.ts), made when a view is first drawn here. Throws where there is no WebGL2. */
  let local: ControlsGl | null = null
  const page = () =>
    (local ??= createControlsGl(
      document.createElement('canvas'),
      () => {},
      // A lost context takes the program and every texture with it. When it comes back they are
      // made again and every view is drawn again; until then the canvases keep their last picture.
      () => {
        for (const v of views) {
          v.bgTex = v.fgTex = null
          v.dirty = true
        }
        wake()
      },
    ))
  const pageOrNone = () => {
    try {
      return page()
    } catch {
      return null
    }
  }
  /** The lane this draws in: what it is sent, how many frames it has yet to answer, and the frame being worked out. */
  let link: { send: (ops: ControlOp[], transfer?: Transferable[]) => number; behind: () => number; leave: () => void } | null = null
  let ops: ControlOp[] = []
  const bgTape = recorder()
  const fgTape = recorder()
  /**
   * Words wait for their glass (as in lane/lane.ts): what a frame writes on the page (where the
   * worker's canvas lies, when the control's own has moved) goes on the page when the worker says
   * that frame is drawn. `holding`: the frame being worked out's writes; `held`: those of frames sent.
   */
  let holding: (() => void)[] = []
  let held: { seq: number; writes: (() => void)[] }[] = []
  const settle = (seq: number) => {
    while (held.length && held[0].seq <= seq) for (const write of held.shift()!.writes) write()
    if (tag) tag.style.background = `rgb(${seq & 255} ${(seq >> 8) & 255} 9)`
  }
  /** (`?glassdebug=stamp`, for the tests: the number of the frame whose writes the page last applied, beside the lane's own square; see lane/lane.ts.) */
  let tag: HTMLElement | null = null
  /** The worker draws no more (it lost its drawing, or is gone): every view is drawn on the page from here on. */
  const gone = () => {
    link?.leave()
    link = null
    ops = []
    holding = []
    held = []
    tag?.remove()
    tag = null
    for (const v of views) {
      if (!v.lane) continue
      v.lane.own.remove()
      v.lane = null
      v.devW = v.devH = 0
      v.dirty = true
    }
    wake()
  }
  const join = () => {
    const lane = glassLane()
    if (!lane || failed.has(lane)) return null
    let seq = 0
    let acked = 0
    const guest = lane.join({
      message: (m) => {
        if (m.t === 'controls-ack') settle((acked = m.seq))
        else if (m.t === 'controls-lost') {
          failed.add(lane)
          gone()
        }
      },
      gone,
    })
    if (document.querySelector('[data-glass-frame-tag]')) {
      tag = document.createElement('div')
      tag.dataset.glassControlsTag = ''
      tag.dataset.glassSkip = ''
      tag.style.cssText = 'position:fixed;left:4px;top:0;width:4px;height:4px;z-index:2147483647;pointer-events:none'
      document.body.appendChild(tag)
    }
    return {
      send: (ops: ControlOp[], transfer?: Transferable[]) => {
        guest.send({ t: 'controls', seq: ++seq, ops }, transfer)
        return seq
      },
      behind: () => seq - acked,
      leave: guest.leave,
    }
  }
  /** A canvas of this file's own beside the control's, styled as it is, handed to the worker. Null: the view is drawn on the page. */
  const handOver = (canvas: HTMLCanvasElement): View['lane'] => {
    link ??= join()
    if (!link || !canvas.parentNode) return null
    try {
      const own = document.createElement('canvas')
      own.setAttribute('aria-hidden', 'true')
      own.className = canvas.className
      const css = canvas.style.cssText
      own.style.cssText = css
      const offscreen = own.transferControlToOffscreen()
      canvas.after(own)
      const id = ++numbered
      link.send([{ o: 'open', id, canvas: offscreen }], [offscreen])
      return { id, own, css, bg: null, fg: null }
    } catch {
      return null
    }
  }

  // ── (Graphisual fork) What this adds to the page, and takes away again (`stop`) ────────────
  let shut: AbortController | null = null
  let io: IntersectionObserver | null = null
  let watchers: MutationObserver[] = []

  function resizeLayers(v: View, spec: GlassViewSpec) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    const devW = Math.max(2, Math.round(spec.width * dpr))
    const devH = Math.max(2, Math.round(spec.height * dpr))
    if (devW === v.devW && devH === v.devH && dpr === v.dpr) return
    v.devW = devW
    v.devH = devH
    v.dpr = dpr
    // (Graphisual fork) In the lane the worker sizes the canvas and its layers, and paints both anew.
    if (v.lane) {
      v.lane.bg = v.lane.fg = null
      return
    }
    v.canvas.width = devW
    v.canvas.height = devH
    for (const c of [v.bgCanvas, v.fgCanvas]) {
      if (!c) continue
      c.width = devW
      c.height = devH
    }
  }

  // Cursor light, shared by every view. `mix` fades in on the first move and out when the
  // pointer leaves the window, so touch-only or idle pages keep the original fixed lighting.
  const pointer = { x: 0, y: 0, active: false, moved: false, mix: 0 }
  // Pointer light (LIGHT in engine.ts), as the kit's own engine does it: a held pointer (or
  // Space / Enter on the focused control) lights the glass where the press landed, and the light
  // stays at that point of the glass until it lets go. It follows nothing.
  const beam = { x: 0, y: 0, over: null as EventTarget | null, id: -1 }

  function start() {
    leaving = false
    onLeaveGlass(leave)
    if (shut) return
    shut = new AbortController()
    const signal = shut.signal
    io = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        for (const v of views) {
          if (v.canvas === entry.target) {
            v.visible = entry.isIntersecting
            if (v.visible) v.dirty = true
          }
        }
      }
      wake()
    })
    // Theme switches anywhere re-render every view.
    const themeChanged = () => {
      views.forEach((v) => (v.dirty = true))
      wake()
    }
    const themes = new MutationObserver(themeChanged)
    themes.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
      subtree: true,
    })
    // class="dark" is only watched on <html> (a subtree class watch would fire on every re-render).
    const classes = new MutationObserver(themeChanged)
    classes.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
    watchers = [themes, classes]

    window.addEventListener(
      'pointermove',
      (e) => {
        if (!CURSOR_LIGHT_ON) return // (Graphisual fork) No light follows the pointer: see CURSOR_LIGHT_ON in engine.ts.
        pointer.x = e.clientX
        pointer.y = e.clientY
        pointer.active = true
        pointer.moved = true
        wake()
      },
      { passive: true, signal },
    )
    // Scrolling moves the controls under a still cursor.
    window.addEventListener(
      'scroll',
      () => {
        if (!CURSOR_LIGHT_ON) return // (Graphisual fork)
        pointer.moved = true
        wake()
      },
      { passive: true, capture: true, signal },
    )
    document.documentElement.addEventListener(
      'pointerleave',
      () => {
        if (!CURSOR_LIGHT_ON) return // (Graphisual fork)
        pointer.active = false
        pointer.moved = true
        wake()
      },
      { signal },
    )
    // A control answers a press by writing to the refs its `step` reads, and tells no one:
    // any press or release on the page starts the loop, which stops again if nothing moved.
    for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'pointerout'] as const) {
      window.addEventListener(type, wake, { passive: true, capture: true, signal })
    }

    window.addEventListener(
      'pointermove',
      (e) => {
        if (!LIGHT.on || e.pointerId !== beam.id) return
        beam.x = e.clientX
        beam.y = e.clientY
        beam.over = e.target
      },
      { passive: true, capture: true, signal },
    )
    window.addEventListener(
      'pointerdown',
      (e) => {
        if (!LIGHT.on || e.button !== 0 || HANDED_ON.has(e)) return
        beam.x = e.clientX
        beam.y = e.clientY
        beam.over = e.target
        beam.id = e.pointerId
      },
      { passive: true, capture: true, signal },
    )
    const lift = (e: PointerEvent) => {
      if (e.pointerId !== beam.id) return
      beam.id = -1
      for (const v of views) v.light.press = false
    }
    window.addEventListener('pointerup', lift, { passive: true, capture: true, signal })
    window.addEventListener('pointercancel', lift, { passive: true, capture: true, signal })
    const key = (e: KeyboardEvent) => {
      if (e.key !== ' ' && e.key !== 'Enter') return
      const down = e.type === 'keydown'
      if (down && (!LIGHT.on || e.repeat)) return
      const focused = document.activeElement
      for (const v of views) {
        const host = v.canvas.parentElement
        const held = down && !!focused && !!host && (host.contains(focused) || focused.contains(host))
        if (held && !v.light.key && !v.light.press) v.light.x = v.light.y = 0
        v.light.key = held
      }
      wake()
    }
    window.addEventListener('keydown', key, { capture: true, signal })
    window.addEventListener('keyup', key, { capture: true, signal })
    window.addEventListener(
      'focusout',
      () => {
        for (const v of views) v.light.key = false
        wake()
      },
      { capture: true, signal },
    )
  }
  /**
   * (Graphisual fork) The glass has left the page: nothing of this file's stays on it (once the last
   * control still on the page has gone, `leaving`). A view made later starts it again.
   */
  let leaving = false
  const leave = () => {
    if (views.size) leaving = true
    else stop()
  }
  function stop() {
    leaving = false
    if (!shut) return
    shut.abort()
    shut = null
    io?.disconnect()
    io = null
    for (const watcher of watchers) watcher.disconnect()
    watchers = []
    if (raf) cancelAnimationFrame(raf)
    raf = 0
    last = 0
    link?.leave()
    link = null
    ops = []
    holding = []
    held = []
    tag?.remove()
    tag = null
    local?.dispose()
    local = null
    Object.assign(pointer, { x: 0, y: 0, active: false, moved: false, mix: 0 })
    beam.id = -1
    beam.over = null
  }

  /** Works out and advances a view's pointer light. `changed`: it must be drawn again; `moving`: it still changes. */
  function pointerLight(v: View, spec: GlassViewSpec, dt: number, still: boolean) {
    const l = v.light
    const u = v.u.light
    if (!LIGHT.on && l.glow.x === 0 && u[3] === 0) return { changed: false, moving: false }
    // (Only a held pointer that has not lit this glass yet can light it: no other frame measures it.)
    if (LIGHT.on && v.lensHx > 0 && beam.id !== -1 && !l.press) {
      const rect = v.canvas.getBoundingClientRect()
      const cx = rect.left + v.lensX * spec.unit
      const cy = rect.top + v.lensY * spec.unit
      const host = v.canvas.parentElement
      const over =
        Math.abs(beam.x - cx) <= v.lensHx * spec.unit &&
        Math.abs(beam.y - cy) <= v.lensHy * spec.unit &&
        !!host &&
        beam.over instanceof Node &&
        host.contains(beam.over) &&
        !host.matches(':disabled, [data-disabled], [aria-disabled="true"]')
      if (over) {
        l.press = true
        l.x = beam.x - cx
        l.y = beam.y - cy
      }
    }
    const held = l.press || l.key
    const target = LIGHT.on && held ? LIGHT.press : 0
    let moving = false
    if (still) {
      l.glow.x = target
      l.glow.v = 0
    } else {
      // (Graphisual fork) At the page's tempo (QUICK_PACE.swell).
      const k = pace(QUICK_PACE.swell)
      moving = stepSpring(l.glow, target, held ? { omega: (k * 2 * Math.PI) / Math.max(LIGHT.rise, 0.01), zeta: Math.min(1, Math.max(0.05, 1 - LIGHT.riseBounce)) } : { omega: (k * 2 * Math.PI) / Math.max(LIGHT.fade, 0.01), zeta: 1 }, dt)
    }
    const shine = Math.min(1, Math.max(0, l.glow.x))
    const strength = themeOf(v.canvas) === 'dark' ? LIGHT.strengthDark : LIGHT.strength
    const span = Math.min(Math.max(LIGHT.sizeMin, LIGHT.sizeMax), Math.max(LIGHT.sizeMin, LIGHT.size * 2 * Math.max(v.lensHx, v.lensHy) * spec.unit))
    const next = shine > 0 ? [l.x / spec.unit, l.y / spec.unit, span / spec.unit, shine * Math.min(1, Math.max(0, strength))] : [0, 0, 1, 0]
    const changed = next[0] !== u[0] || next[1] !== u[1] || next[2] !== u[2] || next[3] !== u[3]
    if (changed) for (let i = 0; i < 4; i++) u[i] = next[i]
    return { changed, moving }
  }

  /** Aims the cursor light. False when it lands where it already was: nothing to draw again. */
  function aimLight(v: View, spec: GlassViewSpec) {
    const rect = v.canvas.getBoundingClientRect()
    const dx = pointer.x - (rect.left + v.lensX * spec.unit)
    const dy = pointer.y - (rect.top + v.lensY * spec.unit)
    const d = Math.hypot(dx, dy)
    // The light turns in half-degree steps (one step is less than a level of rim light on an
    // 8-bit screen): a cursor moving far from a control leaves it as it is.
    const aim = d > 0.5 ? Math.round(Math.atan2(dy, dx) * (360 / Math.PI)) : v.aim
    const mix = spec.cursorLight ? pointer.mix : 0
    const same = mix === v.u.lightMix && (mix === 0 || aim === v.aim)
    if (aim !== v.aim) {
      v.aim = aim
      v.u.lightDir[0] = Math.cos((aim * Math.PI) / 360)
      v.u.lightDir[1] = Math.sin((aim * Math.PI) / 360)
    }
    v.u.lightMix = mix
    return !same
  }

  /** (Graphisual fork) The view with its uniforms as they stand, drawn again: by the worker (once it has the layers), or here (gl.ts). */
  function present(v: View) {
    if (v.lane) {
      if (v.lane.bg && v.lane.fg) ops.push({ o: 'present', id: v.lane.id, values: packUniforms(v.u) })
      return
    }
    if (v.ctx) local?.present(v.ctx, v.devW, v.devH, v.bgTex, v.fgTex, packUniforms(v.u))
  }

  function render(v: View, refresh: boolean) {
    const t0 = performance.now()
    const spec = v.spec()
    // (Graphisual fork) Drawn on the page for the first time: its context and its layers.
    if (!v.lane && !v.ctx) {
      v.ctx = v.canvas.getContext('2d', { willReadFrequently: false })!
      v.bgCanvas = makeLayer()
      v.fgCanvas = makeLayer()
    }
    resizeLayers(v, spec)
    const theme = themeOf(v.canvas)
    const tokens = glassTokens[theme]

    let lens: LensState
    if (v.lane) {
      // (Graphisual fork) The worker's canvas lies where the control's own does.
      if (refresh) {
        const css = v.canvas.style.cssText
        const own = v.lane.own
        if (css !== v.lane.css) {
          v.lane.css = css
          holding.push(() => void (own.style.cssText = css))
        }
      }
      // (Graphisual fork) What the control paints is taped, for the worker to paint.
      lens = spec.draw(bgTape.ctx, fgTape.ctx, tokens, theme)
    } else {
      const bg = v.bgCanvas!.getContext('2d')!
      const fg = v.fgCanvas!.getContext('2d')!
      for (const ctx of [bg, fg]) {
        ctx.setTransform(1, 0, 0, 1, 0, 0)
        ctx.clearRect(0, 0, v.devW, v.devH)
        ctx.setTransform(v.dpr, 0, 0, v.dpr, 0, 0)
      }
      lens = spec.draw(bg, fg, tokens, theme)
      // (Graphisual fork) A view the worker has given back, where the page cannot draw either, keeps its last picture.
      const gl = local ?? pageOrNone()
      if (gl?.alive()) {
        v.bgTex = gl.upload(v.bgTex, 0, v.bgCanvas!, true)
        v.fgTex = gl.upload(v.fgTex, 1, v.fgCanvas!, false)
      }
    }

    const u = v.u
    u.size[0] = v.devW
    u.size[1] = v.devH
    u.unit = spec.unit * v.dpr
    u.devicePx = 1 / (spec.unit * v.dpr)
    u.blurShift = Math.log2(Math.max((spec.unit * v.dpr) / SHADER_DPR_REF, 1e-3))
    u.center[0] = lens.x
    u.center[1] = lens.y
    u.half[0] = Math.max(lens.hx, 0.5)
    u.half[1] = Math.max(lens.hy, 0.5)
    u.radius = Math.max(0, Math.min(lens.radius, Math.min(lens.hx, lens.hy) - 0.5))
    u.bevel = Math.max(lens.bevel, 1)
    u.refract = lens.refract
    u.mag = lens.mag
    u.disp = lens.disp
    u.blurC = lens.blurCenter
    u.blurE = lens.blurEdge
    u.frost = lens.frost
    u.rim = lens.rim
    u.caustic = lens.caustic
    u.inner = lens.inner
    u.topRefl = lens.topRefl
    u.shOp = lens.shadowOpacity
    u.shSoft = lens.shadowSoftness
    u.shOff = lens.shadowOffset
    u.stretch[0] = lens.stretchX
    u.stretch[1] = lens.stretchY
    u.shift[0] = lens.shiftX
    u.shift[1] = 0
    setVec3(u.frostCenter, lens.frostCenter ?? tokens.frostCenter)
    setVec3(u.frostEdge, lens.frostEdge ?? tokens.frostEdge)
    // What the glass sits on (a card, the page) comes from CSS so nested glass matches it.
    if (refresh || !v.surface) v.surface = getComputedStyle(v.canvas).getPropertyValue('--glass-surface').trim() || tokens.surface
    setVec3(u.surface, v.surface.startsWith('#') ? v.surface : tokens.surface)
    u.lensOn = lens.visible === false ? 0 : 1
    u.fgHide = spec.fgUnderLens ?? 0
    v.lensX = lens.x
    v.lensY = lens.y
    v.lensHx = lens.visible === false ? 0 : lens.hx * lens.stretchX
    v.lensHy = lens.visible === false ? 0 : lens.hy * lens.stretchY
    aimLight(v, spec)
    if (v.lane) {
      // (Graphisual fork) A layer painted as it was last is not sent again: the worker keeps its texture.
      const l = v.lane
      const bg = bgTape.take()
      const fg = fgTape.take()
      const op: ControlOp = { o: 'render', id: l.id, devW: v.devW, devH: v.devH, dpr: v.dpr, bg: sameTape(l.bg, bg) ? null : bg, fg: sameTape(l.fg, fg) ? null : fg, values: packUniforms(u) }
      l.bg = bg
      l.fg = fg
      ops.push(op)
    } else present(v)
    v.renders++
    v.renderMs += performance.now() - t0
  }

  let last = 0
  function tick(now: number) {
    raf = 0
    const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60
    last = now
    const mixTarget = pointer.active ? 1 : 0
    const mixBefore = pointer.mix
    pointer.mix = reducedMotion.matches ? mixTarget : pointer.mix + (mixTarget - pointer.mix) * Math.min(1, dt * 6)
    if (Math.abs(pointer.mix - mixTarget) < 0.002) pointer.mix = mixTarget
    const relight = pointer.moved || pointer.mix !== mixBefore
    pointer.moved = false
    let running = pointer.mix !== mixTarget
    // (Graphisual fork) A worker that has frames yet to draw is sent no more: the controls move on, and are drawn as they then stand.
    const waits = !!link && link.behind() >= BEHIND
    for (const v of views) {
      const spec = v.spec()
      const moving = spec.step?.(dt, reducedMotion.matches) ?? false
      if (moving) running = true
      if (!v.visible) continue
      const lit = pointerLight(v, spec, dt, reducedMotion.matches)
      if (lit.moving) running = true
      if (waits && v.lane) {
        if (moving || lit.changed || relight) v.dirty = true
        if (v.dirty) running = true
        continue
      }
      if (moving || v.dirty || spec.alwaysRender) {
        const refresh = v.dirty
        v.dirty = false
        render(v, refresh)
        // A naive view asks for another frame always.
        if (spec.alwaysRender) running = true
      } else if (relight && v.devW > 0) {
        // Only the light moved: re-shade with the existing layers, no redraw or upload.
        const spec = v.spec()
        if ((spec.cursorLight && aimLight(v, spec)) || lit.changed) present(v)
      } else if (lit.changed && v.devW > 0) {
        present(v)
      }
    }
    // (Graphisual fork) The frame goes to the worker as one message.
    if (ops.length && link) {
      const seq = link.send(ops)
      ops = []
      if (holding.length) {
        held.push({ seq, writes: holding })
        holding = []
      }
    }
    if (running) raf = requestAnimationFrame(tick)
    else last = 0
  }

  return {
    async createView(canvas: HTMLCanvasElement, spec: () => GlassViewSpec): Promise<GlassViewHandle> {
      start()
      const lane = handOver(canvas)
      // (Graphisual fork) Drawn on the page: its drawing is made now (where there is no WebGL2 there is no view, as before).
      if (!lane) page()
      const view: View = {
        canvas,
        ctx: null,
        spec,
        bgCanvas: null,
        fgCanvas: null,
        bgTex: null,
        fgTex: null,
        lane,
        u: createUniforms(),
        devW: 0,
        devH: 0,
        dpr: 0,
        dirty: true,
        visible: true,
        surface: '',
        lensX: 0,
        lensY: 0,
        aim: 9999,
        lensHx: 0,
        lensHy: 0,
        light: { glow: { x: 0, v: 0 }, x: 0, y: 0, press: false, key: false },
        renders: 0,
        renderMs: 0,
      }
      views.add(view)
      io?.observe(canvas)
      wake()
      return {
        invalidate: () => {
          view.dirty = true
          wake()
        },
        stats: () => ({ renders: view.renders, ms: view.renderMs }),
        dispose: () => {
          if (!views.delete(view)) return
          io?.unobserve(canvas)
          // (Graphisual fork) A view made for this canvas and let go at once (an effect mounted
          // twice) sized the canvas, which wiped it: another view still drawing it draws again.
          for (const other of views) {
            if (other.canvas === canvas) {
              other.dirty = true
              wake()
            }
          }
          if (view.lane) {
            view.lane.own.remove()
            link?.send([{ o: 'close', id: view.lane.id }])
          }
          local?.drop(view.bgTex)
          local?.drop(view.fgTex)
          if (leaving && !views.size) stop()
        },
      }
    },
  }
}

let runtime: ReturnType<typeof createRuntime> | null = null

/** Lazily creates the shared renderer (client only). */
export function getGlassRuntime() {
  runtime ??= createRuntime()
  return runtime
}

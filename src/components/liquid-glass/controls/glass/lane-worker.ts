// (Graphisual fork) The controls' drawing in the glass's lane (lane/glass.worker.ts hands it the
// messages it does not know). The page's runtime (runtime.ts) keeps all of the kit's motion: it
// steps each control, works its lens and its light out and tapes what the control paints
// (tape.ts). This paints the tapes on its own layers, uploads them, draws the glass (gl.ts, the
// same module the page runs where there is no lane) and copies it onto the control's canvas,
// which the page handed over.
import { createControlsGl, type ControlsGl } from './gl'
import { play, type Tape } from './tape'

/** One thing for the lane to do, in the order the runtime asked for it. */
export type ControlOp =
  /** A control's canvas, handed over. */
  | { o: 'open'; id: number; canvas: OffscreenCanvas }
  /** A frame: the canvas's size in px, its px per CSS px, the layers' tapes (null: as last painted) and the uniforms (`packUniforms`). */
  | { o: 'render'; id: number; devW: number; devH: number; dpr: number; bg: Tape | null; fg: Tape | null; values: Float32Array }
  /** Only the light moved: the same layers, new uniforms. */
  | { o: 'present'; id: number; values: Float32Array }
  | { o: 'close'; id: number }
/** `seq`: the frame's number, answered once it is drawn. */
export type ControlsToLane = { t: 'controls'; seq: number; ops: ControlOp[] }
export type ControlsFromLane = { t: 'controls-ack'; seq: number } | { t: 'controls-lost' }

type Layer = { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; tex: WebGLTexture | null }
type View = { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; bg: Layer; fg: Layer; devW: number; devH: number }

const views = new Map<number, View>()
let gl: ControlsGl | null = null
/** The drawing cannot be had here, or was taken away: the page draws its controls itself from then on. */
let lost = false

function layer(): Layer | null {
  const canvas = new OffscreenCanvas(2, 2)
  const ctx = canvas.getContext('2d')
  return ctx && { canvas, ctx, tex: null }
}

function paint(l: Layer, tape: Tape, v: View, dpr: number, unit: number, mipmapped: boolean) {
  l.ctx.setTransform(1, 0, 0, 1, 0, 0)
  l.ctx.clearRect(0, 0, v.devW, v.devH)
  l.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  play(tape, l.ctx)
  l.tex = gl!.upload(l.tex, unit, l.canvas, mipmapped)
}

function run(op: ControlOp) {
  if (op.o === 'open') {
    const ctx = op.canvas.getContext('2d')
    const bg = layer()
    const fg = layer()
    if (ctx && bg && fg) views.set(op.id, { canvas: op.canvas, ctx, bg, fg, devW: 0, devH: 0 })
    return
  }
  const v = views.get(op.id)
  if (!v || !gl) return
  if (op.o === 'close') {
    gl.drop(v.bg.tex)
    gl.drop(v.fg.tex)
    views.delete(op.id)
  } else if (op.o === 'render') {
    if (op.devW !== v.devW || op.devH !== v.devH) {
      v.devW = op.devW
      v.devH = op.devH
      for (const c of [v.canvas, v.bg.canvas, v.fg.canvas]) {
        c.width = op.devW
        c.height = op.devH
      }
    }
    if (op.bg) paint(v.bg, op.bg, v, op.dpr, 0, true)
    if (op.fg) paint(v.fg, op.fg, v, op.dpr, 1, false)
    gl.present(v.ctx, v.devW, v.devH, v.bg.tex, v.fg.tex, op.values)
  } else gl.present(v.ctx, v.devW, v.devH, v.bg.tex, v.fg.tex, op.values)
}

/** A message of the controls' runtime. `stamp` (for the tests): each canvas's corner carries the number of the frame it shows. */
export function controlsInLane(m: ControlsToLane, post: (message: ControlsFromLane) => void, stamp: boolean) {
  if (lost) return
  const fail = () => {
    if (lost) return
    lost = true
    post({ t: 'controls-lost' })
  }
  try {
    gl ??= createControlsGl(new OffscreenCanvas(2, 2), fail, () => {})
    for (const op of m.ops) run(op)
  } catch {
    return fail()
  }
  if (lost) return
  if (stamp) {
    for (const v of views.values()) {
      v.ctx.fillStyle = `rgb(${m.seq & 255} ${(m.seq >> 8) & 255} 9)`
      v.ctx.fillRect(0, 0, 4, 4)
    }
  }
  // Answered from a later task: the picture then reaches the page before the answer does, or with
  // it. (Nothing on the page moves with a control's glass, so the glass may show a frame before what
  // the page holds back for it, never after; the clear glass, whose words move with it, answers at once.)
  const seq = m.seq
  setTimeout(() => post({ t: 'controls-ack', seq }), 0)
}

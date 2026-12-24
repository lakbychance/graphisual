// (Graphisual fork) The controls' drawing in the glass's lane (lane/glass.worker.ts hands it the
// messages it does not know). The page's runtime (runtime.ts) keeps all of the kit's motion: it
// steps each control, works its lens and its light out and tapes what the control paints
// (tape.ts). This paints the tapes on its own layers, uploads them and draws the glass with WebGPU
// (gpu.ts) straight onto the control's canvas, which the page handed over, on the worker's device.
import { createControlsGpu, type ControlsGpu, type ControlTex } from './gpu'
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

type Layer = { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; tex: ControlTex | null }
/** `values`: the uniforms last drawn with (a new device draws the view again with them). */
type View = { canvas: OffscreenCanvas; ctx: unknown; bg: Layer; fg: Layer; devW: number; devH: number; values: Float32Array | null }

const views = new Map<number, View>()
let gpu: ControlsGpu | null = null
/** The device's drawing is being made: messages wait for it, in order. */
let making: Promise<void> | null = null
let waiting: (() => void)[] = []
/** The drawing cannot be had here: the controls stay as they are. */
let lost = false

function layer(): Layer | null {
  const canvas = new OffscreenCanvas(2, 2)
  const ctx = canvas.getContext('2d')
  return ctx && { canvas, ctx, tex: null }
}

function paint(l: Layer, tape: Tape, v: View, dpr: number, mipmapped: boolean) {
  l.ctx.setTransform(1, 0, 0, 1, 0, 0)
  l.ctx.clearRect(0, 0, v.devW, v.devH)
  l.ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  play(tape, l.ctx)
  l.tex = gpu!.upload(l.tex, l.canvas, mipmapped)
}

function run(op: ControlOp) {
  if (op.o === 'open') {
    const bg = layer()
    const fg = layer()
    const ctx = gpu!.surface(op.canvas)
    if (ctx && bg && fg) views.set(op.id, { canvas: op.canvas, ctx, bg, fg, devW: 0, devH: 0, values: null })
    return
  }
  const v = views.get(op.id)
  if (!v || !gpu) return
  if (op.o === 'close') {
    gpu.drop(v.bg.tex)
    gpu.drop(v.fg.tex)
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
    if (op.bg) paint(v.bg, op.bg, v, op.dpr, true)
    if (op.fg) paint(v.fg, op.fg, v, op.dpr, false)
    gpu.present(v.ctx, v.bg.tex, v.fg.tex, (v.values = op.values))
  } else gpu.present(v.ctx, v.bg.tex, v.fg.tex, (v.values = op.values))
}

/**
 * The worker's WebGPU device is ready (or was replaced after a loss): the controls' drawing is made on
 * it. Controls already open are set up on the new device and drawn again from their own layers.
 */
export function controlsOnDevice(device: unknown, format: string) {
  gpu = null
  const mine = (making = createControlsGpu(device, format).then(
    (made) => {
      if (making !== mine) return
      making = null
      gpu = made
      for (const v of views.values()) {
        v.ctx = made.surface(v.canvas)
        v.bg.tex = v.bg.tex && made.upload(null, v.bg.canvas, true)
        v.fg.tex = v.fg.tex && made.upload(null, v.fg.canvas, false)
        if (v.values) made.present(v.ctx, v.bg.tex, v.fg.tex, v.values)
      }
      const queued = waiting
      waiting = []
      for (const go of queued) go()
    },
    () => {
      lost = true
      waiting = []
    },
  ))
}

/** A message of the controls' runtime (waiting, in order, while the device's drawing is made). */
export function controlsInLane(m: ControlsToLane, post: (message: ControlsFromLane) => void) {
  if (lost) return
  if (!gpu) return void waiting.push(() => controlsInLane(m, post))
  const fail = () => {
    if (lost) return
    lost = true
    post({ t: 'controls-lost' })
  }
  try {
    for (const op of m.ops) run(op)
  } catch {
    return fail()
  }
  // Answered from a later task: the picture then reaches the page before the answer does, or with
  // it. (Nothing on the page moves with a control's glass, so the glass may show a frame before what
  // the page holds back for it, never after; the clear glass, whose words move with it, answers at once.)
  const seq = m.seq
  setTimeout(() => post({ t: 'controls-ack', seq }), 0)
}

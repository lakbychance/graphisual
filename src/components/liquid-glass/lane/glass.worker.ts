// (Graphisual fork) The glass's own lane: the engine's drawing, on WebGPU (gpu-backend.ts), off the
// page's thread. The page's engine works every frame out, motion and all, and sends it here as
// packets of numbers and pictures; this draws each onto its glass's canvas (handed over by the page)
// and says when the frame is drawn. Liquid draws only this way: where WebGPU cannot be had here, the
// worker says so (`failed`) and the page shows Liquid's plain look (see theme/liquidSupport.ts).
import { controlsInLane, controlsOnDevice } from '../controls/glass/lane-worker'
import type { FromLane, Op, ToLane } from './protocol'
import { createGpuBackend, type GpuBackend, type GpuMade, type GpuReason } from '../gpu-backend'
import type { BoardData } from '../board-gpu'

const scope = self as unknown as { postMessage: (message: FromLane) => void; addEventListener: (type: 'message', listener: (e: MessageEvent<ToLane>) => void) => void }
const post = (message: FromLane) => scope.postMessage(message)

/** One device draws every glass straight into its own canvas. */
let gpu: GpuBackend | null = null
/** Getting WebGPU ready has begun (asked once, by the first `init`). */
let started = false
/** Messages that came while WebGPU was being set up (it is asked for asynchronously). */
let waiting: ToLane[] | null = null
let debug = false
const stats = { frames: 0, draws: 0, uploads: 0, surfaces: 0 }
/** Bitmaps handed straight to the GPU on this frame: let go of once it is drawn. */
let spent: ImageBitmap[] = []

/** The uniforms each glass last named, and their sizes: they seldom change, and are sent only when they do. */
const named = new Map<number, { names: string[]; sizes: number[] }>()
/** (Graphisual fork) `held`: a frame drawn ahead, to go on the canvas on `present`; `shown`: the canvas has shown a frame. */
const gpuSurfaces = new Map<number, { canvas: OffscreenCanvas; ctx: unknown; held?: HeldFrame; shown?: boolean }>()
type HeldFrame = { width: number; height: number; destroy: () => void }
function draw(op: Extract<Op, { o: 'draw' }>) {
  const s = gpuSurfaces.get(op.surface)
  if (!s?.ctx || !gpu) return
  if (op.named) named.set(op.packet.view, { names: op.packet.names, sizes: op.packet.sizes })
  else {
    const last = named.get(op.packet.view)
    if (!last) return
    op.packet.names = last.names
    op.packet.sizes = last.sizes
  }
  // (Graphisual fork) A frame to be shown later (`hold`) is drawn off the screen, at the canvas's size
  // to come: the canvas keeps its last frame, at its own size, until `present`. A canvas that has
  // yet to show anything has no box on the page until then (the page gives it one with the frame's
  // other writes): it is drawn now, so that the page knows its size by then (it learns a canvas's
  // new size a moment after the canvas shows it).
  let into: HeldFrame | undefined
  if (op.hold && s.shown) {
    const held = s.held
    if (held && (held.width !== op.bufW || held.height !== op.bufH)) held.destroy()
    into = s.held = held && held.width === op.bufW && held.height === op.bufH ? held : gpu.held(op.bufW, op.bufH)
  } else {
    s.held?.destroy()
    s.held = undefined
    s.shown = true
    if (s.canvas.width !== op.bufW || s.canvas.height !== op.bufH) {
      s.canvas.width = op.bufW
      s.canvas.height = op.bufH
    }
  }
  // Bitmaps go straight to the GPU (flipped and premultiplied as asked: WebGPU's upload does both), let go of once drawn.
  for (const b of [op.packet.shared?.source, op.packet.back, op.packet.front, op.packet.around]) if (b) spent.push(b)
  // (The whole glass is drawn: a WebGPU canvas keeps nothing of its last frame to draw a part over.)
  gpu.draw({ ...op.packet, only: null }, { ctx: s.ctx, x: op.x, y: op.y, into })
  stats.draws++
  stats.uploads = gpu.stats.uploads
}

scope.addEventListener('message', (e) => {
  if (e.data.t === 'dispose') return dispose()
  if (disposed) return
  if (waiting) waiting.push(e.data)
  else handle(e.data)
})
/** The lane has ended: this worker has let go of its GPU and draws nothing more. */
let disposed = false
/**
 * Lets go of the GPU at once (the WebGPU device, destroyed on purpose and so not counted as lost),
 * rather than when the browser gets round to it after the worker is ended: a browser may still hold
 * an ended worker's device and its memory when the next worker asks for its own.
 */
function dispose() {
  disposed = true
  gaveUp = true
  gpu?.dispose()
  gpu = null
  post({ t: 'disposed', at: performance.timeOrigin + performance.now() })
}
/** WebGPU's device was lost and a new one is on its way: frames are answered, not drawn. */
let recovering = false
/** How often a lost device was replaced on this load; lost once more, WebGPU gives up. */
let recovered = 0
/** WebGPU has given up here (`gpu-failed` was said): nothing more is drawn with it. */
let gaveUp = false
/** When WebGPU last reported errors: a few in a row and it has given up. */
let errors: number[] = []
/** The board's last data (with its atlas): a new device gets it again. */
let lastBoard: BoardData | null = null
const giveUp = (why: GpuReason, detail?: string) => {
  if (gaveUp) return
  gaveUp = true
  post({ t: 'gpu-failed', why, detail })
}
/** Something went wrong while drawing (WebGPU's own report, or a call that threw): three within two seconds and WebGPU gives up. */
function noteError(message: string) {
  const now = performance.now()
  errors = [...errors.filter((at) => now - at < 2000), now]
  if (errors.length >= 3) giveUp('error', message.slice(0, 160))
  if (debug) console.warn('[liquid-glass] WebGPU error', message)
}
const makeGpu = () => createGpuBackend(lost, noteError).catch((e): GpuMade => ({ why: 'shader', detail: String((e as Error)?.message ?? e) }))
/** The device was lost (the GPU took it, or the tests did): the first time a new one takes over and the page sends everything again; after that, WebGPU gives up. */
function lost(why: string) {
  if (recovering || gaveUp) return
  if (recovered >= 1) return giveUp('lost', `device lost again (${why})`)
  recovering = true
  void makeGpu().then((made) => {
    recovering = false
    if (disposed) return made.backend?.dispose()
    if (!made.backend) return giveUp('lost', `device lost (${why}); no new one: ${made.detail ?? made.why}`)
    recovered++
    gpu = made.backend
    for (const s of gpuSurfaces.values()) s.ctx = gpu.surface(s.canvas)
    controlsOnDevice(gpu.device, gpu.format)
    named.clear()
    if (lastBoard) gpu.board(lastBoard)
    post({ t: 'reset', recovered })
  })
}
/** Answered two of this worker's frames on: everything drawn before the question is on its way to the screen (where a worker has no frames of its own, a task later). */
function shown(id: number) {
  const answer = () => post({ t: 'shown', id })
  const frame = (scope as unknown as { requestAnimationFrame?: (f: () => void) => number }).requestAnimationFrame
  if (frame) frame.call(scope, () => frame.call(scope, answer))
  else setTimeout(answer)
}
function handle(m: ToLane) {
  if (m.t === 'init') {
    // (Asked twice of a worker started ahead of the page's glass, see `EARLY` in lane.ts: set up once.)
    if (started) return void (gpu && post({ t: 'ready', renderer: 'webgpu' }))
    started = true
    debug = m.debug
    // Messages wait while WebGPU gets ready (its shaders compile the first time).
    waiting = []
    post({ t: 'preparing' })
    const began = performance.now()
    void makeGpu().then((made) => {
      if (disposed) return made.backend?.dispose()
      gpu = made.backend ?? null
      const queued = waiting!
      waiting = null
      if (!gpu) return post({ t: 'failed', why: `${made.why}${made.detail ? `: ${made.detail}` : ''}` })
      controlsOnDevice(gpu.device, gpu.format)
      post({ t: 'ready', renderer: 'webgpu', ms: Math.round(performance.now() - began) })
      for (const q of queued) handle(q)
    })
    return
  }
  if (!gpu) return
  if (m.t === 'surface') {
    // (One that comes while a lost device is replaced is set up on the new one.)
    let ctx = null
    try {
      ctx = recovering ? null : gpu.surface(m.canvas)
      if (!ctx && !recovering) noteError('a canvas gave no WebGPU context')
    } catch (e) {
      noteError(`canvas: ${(e as Error)?.message ?? e}`)
    }
    if (ctx || recovering) gpuSurfaces.set(m.id, { canvas: m.canvas, ctx })
    stats.surfaces = gpuSurfaces.size
  } else if (m.t === 'frame') {
    stats.frames++
    for (const op of m.ops) {
      if (op.o === 'board') {
        // (An atlas not yet on the GPU rides on with later data of the same atlas.)
        if (!op.board.atlas && lastBoard?.atlas && lastBoard.atlasVersion === op.board.atlasVersion) op.board.atlas = lastBoard.atlas
        lastBoard = op.board
      }
      // (While a lost device is replaced, or once WebGPU has given up, nothing is drawn.)
      if (recovering || gaveUp) {
        if (op.o === 'draw') for (const b of [op.packet.shared?.source, op.packet.back, op.packet.front, op.packet.around]) b?.close()
        else if (op.o === 'release') gpuSurfaces.delete(op.surface)
        continue
      }
      try {
        if (op.o === 'draw') draw(op)
        else if (op.o === 'clear') {
          const s = gpuSurfaces.get(op.surface)
          if (s?.ctx) gpu.clear(s.ctx)
        } else if (op.o === 'drop') {
          gpu.drop(op.view)
          named.delete(op.view)
        } else if (op.o === 'forget') gpu.forget(op.id)
        else if (op.o === 'release') {
          gpuSurfaces.get(op.surface)?.held?.destroy()
          gpuSurfaces.delete(op.surface)
          stats.surfaces = gpuSurfaces.size
        } else if (op.o === 'board') gpu.board(op.board)
      } catch (e) {
        noteError(`draw: ${(e as Error)?.message ?? e}`)
      }
    }
    for (const bitmap of spent) bitmap.close()
    spent = []
    // (Answered from this same task, with the drawing: answered from a later one, the answer reached
    // the page after the picture had, and the page showed the glass a frame ahead of its words.)
    if (m.seq) post({ t: 'ack', seq: m.seq })
  } else if (m.t === 'present') {
    // (Graphisual fork) The frames drawn ahead (`hold`) go on their canvases now, all in this one task.
    if (recovering || gaveUp) return
    for (const id of m.surfaces) {
      const s = gpuSurfaces.get(id)
      const held = s?.held
      if (!s?.ctx || !held) continue
      s.held = undefined
      s.shown = true
      try {
        if (s.canvas.width !== held.width || s.canvas.height !== held.height) {
          s.canvas.width = held.width
          s.canvas.height = held.height
        }
        gpu.present(s.ctx, held)
      } catch (e) {
        noteError(`present: ${(e as Error)?.message ?? e}`)
      }
    }
  } else if (m.t === 'controls') controlsInLane(m, post)
  else if (m.t === 'lose') gpu.lose()
  else if (m.t === 'shown') shown(m.id)
  else if (m.t === 'stats') post({ t: 'stats', id: m.id, stats: { ...stats, ...gpu.stats, webgpu: 1, recovered, gaveUp: +gaveUp } })
}

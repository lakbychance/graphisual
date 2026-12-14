// (Graphisual fork) The glass's own lane: the engine's drawing (gl-backend.ts, the same module the
// page runs where there is no lane), off the page's thread. The page's engine works every frame
// out, motion and all, and sends it here as packets of numbers and pictures; this draws each onto
// its glass's canvas (handed over by the page) and says when the frame is drawn.
import { controlsInLane } from '../controls/glass/lane-worker'
import { FRAGMENT, VERTEX } from '../engine'
import { createGlBackend, type GlBackend, type Packet } from '../gl-backend'
import type { FromLane, Op, ToLane } from './protocol'
import { createGpuBackend, type GpuBackend, type GpuMade } from '../gpu-backend'
import type { BoardData } from '../board-gpu'
import type { GpuReason } from '@/theme/glassPreview'

const scope = self as unknown as { postMessage: (message: FromLane) => void; addEventListener: (type: 'message', listener: (e: MessageEvent<ToLane>) => void) => void }
const post = (message: FromLane) => scope.postMessage(message)

type Surface = { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D }
/** The WebGPU lane (the new graphics, Liquid's preview switch or `?glassrenderer=one`): one device draws every glass straight into its own canvas. */
let gpu: GpuBackend | null = null
/** Messages that came while the WebGPU lane was being set up (it is asked for asynchronously). */
let waiting: ToLane[] | null = null
const surfaces = new Map<number, Surface>()
let backend: GlBackend | null = null
let drawing: OffscreenCanvas | null = null
let debug = false
const stats = { frames: 0, draws: 0, uploads: 0, surfaces: 0 }

// A picture comes as a bitmap. The drawing puts pictures on the GPU flipped and premultiplied, as a
// canvas goes up; browsers ignore both for a bitmap, each in its own way (asked once, `bitmapsGoUp`):
// - 'asked': flipped and premultiplied as asked. The bitmap goes up as it is.
// - 'held': as the bitmap holds it, premultiplied, its top row first. It goes up as it is and is
//   turned upside down on the GPU (`turnBitmaps` in gl-backend.ts).
// - 'other': it is drawn into a canvas of this lane first, and that goes up as the page's own
//   canvas did; one canvas is kept per size.
let bitmaps: 'asked' | 'held' | 'other' = 'other'
/** Bitmaps handed straight to the GPU on this frame: let go of once it is drawn. */
let spent: ImageBitmap[] = []
/** A 2 × 2 picture (top row red at half alpha, bottom row blue) goes up as a bitmap with both asked for, and is read back. */
function bitmapsGoUp(): typeof bitmaps {
  try {
    const src = new OffscreenCanvas(2, 2)
    const c2 = src.getContext('2d')!
    c2.fillStyle = 'rgba(255,0,0,0.5)'
    c2.fillRect(0, 0, 2, 1)
    c2.fillStyle = 'rgb(0,0,255)'
    c2.fillRect(0, 1, 2, 1)
    const bitmap = src.transferToImageBitmap()
    const gl = new OffscreenCanvas(2, 2).getContext('webgl2', { premultipliedAlpha: true })
    if (!gl) return 'other'
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, bitmap)
    gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer())
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0)
    const px = new Uint8Array(16)
    gl.readPixels(0, 0, 2, 2, gl.RGBA, gl.UNSIGNED_BYTE, px)
    gl.getExtension('WEBGL_lose_context')?.loseContext()
    bitmap.close()
    // (The first row read is the texture's bottom one.) Premultiplied: the half red reads (128, 0, 0, 128).
    const blueFirst = px[2] > 200 && px[0] < 50
    const red = blueFirst ? px.subarray(8, 12) : px.subarray(0, 4)
    const premultiplied = Math.abs(red[0] - 128) < 8 && Math.abs(red[3] - 128) < 8
    return !premultiplied ? 'other' : blueFirst ? 'asked' : 'held'
  } catch {
    return 'other'
  }
}
const STAGES = 16
const stages = new Map<string, { canvas: OffscreenCanvas; ctx: OffscreenCanvasRenderingContext2D; used: number }>()
let staged = 0
function stage(bitmap: ImageBitmap): OffscreenCanvas | ImageBitmap {
  if (bitmaps !== 'other') {
    spent.push(bitmap)
    stats.uploads++
    return bitmap
  }
  const key = `${bitmap.width}x${bitmap.height}`
  let s = stages.get(key)
  if (!s) {
    if (stages.size >= STAGES) {
      let oldest = ''
      let least = Infinity
      for (const [k, o] of stages) if (o.used < least) [oldest, least] = [k, o.used]
      stages.delete(oldest)
    }
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
    const ctx = canvas.getContext('2d')!
    ctx.globalCompositeOperation = 'copy'
    stages.set(key, (s = { canvas, ctx, used: 0 }))
  }
  s.used = ++staged
  s.ctx.drawImage(bitmap, 0, 0)
  bitmap.close()
  stats.uploads++
  return s.canvas
}

/** The uniforms each glass last named, and their sizes: they seldom change, and are sent only when they do. */
const named = new Map<number, { names: string[]; sizes: number[] }>()
function draw(op: Extract<Op, { o: 'draw' }>) {
  if (gpu) return drawGpu(op)
  const s = surfaces.get(op.surface)
  if (!s || !backend) return
  if (op.named) named.set(op.packet.view, { names: op.packet.names, sizes: op.packet.sizes })
  else {
    const last = named.get(op.packet.view)
    if (!last) return
    op.packet.names = last.names
    op.packet.sizes = last.sizes
  }
  if (s.canvas.width !== op.bufW || s.canvas.height !== op.bufH) {
    s.canvas.width = op.bufW
    s.canvas.height = op.bufH
  } else if (op.wipe) s.ctx.clearRect(0, 0, op.bufW, op.bufH)
  backend.draw(staging(op.packet), { ctx: s.ctx as unknown as CanvasRenderingContext2D, x: op.x, y: op.y })
  stats.draws++
}
const gpuSurfaces = new Map<number, { canvas: OffscreenCanvas; ctx: unknown }>()
function drawGpu(op: Extract<Op, { o: 'draw' }>) {
  const s = gpuSurfaces.get(op.surface)
  if (!s?.ctx || !gpu) return
  if (op.named) named.set(op.packet.view, { names: op.packet.names, sizes: op.packet.sizes })
  else {
    const last = named.get(op.packet.view)
    if (!last) return
    op.packet.names = last.names
    op.packet.sizes = last.sizes
  }
  if (s.canvas.width !== op.bufW || s.canvas.height !== op.bufH) {
    s.canvas.width = op.bufW
    s.canvas.height = op.bufH
  }
  // Bitmaps go straight to the GPU (flipped and premultiplied as asked: WebGPU's upload does both), let go of once drawn.
  for (const b of [op.packet.shared?.source, op.packet.back, op.packet.front, op.packet.around]) if (b) spent.push(b)
  // (The whole glass is drawn: a WebGPU canvas keeps nothing of its last frame to draw a part over.)
  gpu.draw({ ...op.packet, only: null }, { ctx: s.ctx, x: op.x, y: op.y })
  stats.draws++
  stats.uploads = gpu.stats.uploads
}
/** The packet with its pictures as canvases: each is staged once, when the drawing first asks for it (two of a size share a canvas, so not before). */
function staging(packet: Packet<ImageBitmap>): Packet {
  const once = (bitmap: ImageBitmap | null | undefined) => {
    let got: OffscreenCanvas | ImageBitmap | null = null
    return () => (bitmap ? (got ??= stage(bitmap)) : bitmap)
  }
  const source = once(packet.shared?.source)
  const back = once(packet.back)
  const front = once(packet.front)
  const around = once(packet.around)
  return {
    ...packet,
    shared: packet.shared && {
      id: packet.shared.id,
      get source() {
        return source() ?? null
      },
    },
    get back() {
      return back()
    },
    get front() {
      return front()
    },
    get around() {
      return around()
    },
  }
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
 * Lets go of the GPU at once (the WebGPU device, destroyed on purpose and so not counted as lost;
 * the WebGL context), rather than when the browser gets round to it after the worker is ended: a
 * browser may still hold an ended worker's device and its memory when the next worker asks for its own.
 */
function dispose() {
  disposed = true
  gaveUp = true
  gpu?.dispose()
  gpu = null
  backend?.dispose()
  backend = null
  post({ t: 'disposed', at: performance.timeOrigin + performance.now() })
}
/**
 * How long getting WebGPU ready may take on a load (its shaders compile the first time, ms): then
 * this load draws as ever, and says so (the browser keeps the compiled shaders, so the next load is
 * quick). Within the page's own waits for a first frame (`MUTE_PREPARING` in lane.ts) and for its
 * glass (`DRAWN_DEADLINE` in theme/liquidEntry.ts), with room for the WebGL lane's own start.
 */
const GPU_BUDGET = 1600
/** Why WebGPU is not used though it was asked for (sent with `ready`). */
let gpuWhy: GpuReason | undefined
/** The browser's own words for it, if any. */
let gpuDetail: string | undefined
/** WebGPU's device was lost and a new one is on its way: frames are answered, not drawn. */
let recovering = false
/** How often a lost device was replaced on this load; lost once more, the glass starts afresh without WebGPU. */
let recovered = 0
/** WebGPU has given up here (`gpu-failed` was said): nothing more is drawn with it. */
let gaveUp = false
/** When WebGPU last reported errors: a few in a row and it has given up. */
let errors: number[] = []
/** What WebGPU last said went wrong, in its own words (for the switch's status line). */
let lastError = ''
/** (Tests, `linger`) Drawing fails as it would where the device of an ended worker still held the GPU's memory. */
let lingering = false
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
  lastError = message.slice(0, 160)
  errors = [...errors.filter((at) => now - at < 2000), now]
  if (errors.length >= 3) giveUp('error', lastError)
  if (debug) console.warn('[liquid-glass] WebGPU error', message)
}
const makeGpu = (fail?: 'adapter' | 'shader') =>
  createGpuBackend(lost, noteError, fail).catch((e): GpuMade => ({ why: 'shader', detail: String((e as Error)?.message ?? e) }))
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
    named.clear()
    if (lastBoard) gpu.board(lastBoard)
    post({ t: 'reset', recovered })
  })
}
function handle(m: ToLane) {
  // (A browser without WebGPU in its workers draws as ever, at once, and only says why.)
  if (m.t === 'init' && m.renderer === 'one' && !drawing && !gpu && !waiting && !('gpu' in navigator)) {
    // (WebGPU is hidden from an address that is not secure: said so, for the switch's status line.)
    gpuWhy = self.isSecureContext === false ? 'insecure' : 'no-webgpu'
    m = { ...m, renderer: undefined }
  }
  if (m.t === 'init' && m.renderer === 'one' && !drawing && !gpu && !waiting) {
    // The WebGPU lane (the new graphics), where the browser has WebGPU in a worker; otherwise, or if
    // it is not ready in time, the WebGL lane as ever. Messages wait meanwhile.
    waiting = []
    debug = m.debug
    post({ t: 'preparing' })
    const began = performance.now()
    let settled = false
    const settle = (made: GpuBackend | null, why?: GpuReason, detail?: string) => {
      settled = true
      clearTimeout(timer)
      gpu = made
      gpuWhy = why
      gpuDetail = detail
      lingering = !!made && m.fail === 'linger'
      const queued = waiting!
      waiting = null
      if (gpu) post({ t: 'ready', renderer: 'webgpu', ms: Math.round(performance.now() - began) })
      else handle({ ...m, renderer: undefined })
      for (const q of queued) handle(q)
    }
    const timer = setTimeout(() => settled || settle(null, 'slow', `not ready within ${GPU_BUDGET} ms`), m.fail === 'slow' ? 0 : GPU_BUDGET)
    // (Tests: `delay` makes getting ready take 1.2 s, as a first compile on a slow phone may.)
    const delay = m.fail === 'delay' ? new Promise((done) => setTimeout(done, 1200)) : Promise.resolve()
    void delay.then(() => makeGpu(m.fail === 'adapter' || m.fail === 'shader' ? m.fail : undefined)).then((made) => {
      // (Too late: the WebGL lane draws this load. The shaders it compiled stay in the browser's cache.)
      if (settled || disposed) return made.backend?.dispose()
      settle(made.backend ?? null, made.why, made.detail)
    })
    return
  }
  if (gpu) return handleGpu(m)
  if (m.t === 'init') {
    debug = m.debug
    // (Asked twice of a worker started ahead of the page's glass, see `EARLY` in lane.ts: the drawing is set up once.)
    if (!drawing) {
      bitmaps = bitmapsGoUp()
      drawing = new OffscreenCanvas(300, 150)
      backend = createGlBackend(drawing, () => new OffscreenCanvas(300, 150), { vertex: VERTEX, fragment: FRAGMENT }, () => post({ t: 'lost' }))
      if (bitmaps === 'held') backend?.turnBitmaps()
    }
    post(backend ? { t: 'ready', why: gpuWhy, detail: gpuDetail } : { t: 'failed', why: 'no WebGL2 in a worker' })
  } else if (m.t === 'surface') {
    const ctx = m.canvas.getContext('2d')
    if (ctx) surfaces.set(m.id, { canvas: m.canvas, ctx })
    stats.surfaces = surfaces.size
  } else if (m.t === 'frame') {
    stats.frames++
    for (const op of m.ops) {
      if (op.o === 'draw') draw(op)
      else if (op.o === 'clear') {
        const s = surfaces.get(op.surface)
        s?.ctx.clearRect(0, 0, s.canvas.width, s.canvas.height)
      } else if (op.o === 'drop') {
        backend?.drop(op.view)
        named.delete(op.view)
      }
      else if (op.o === 'forget') backend?.forget(op.id)
      else if (op.o === 'release') {
        surfaces.delete(op.surface)
        stats.surfaces = surfaces.size
      }
    }
    if (debug && m.seq) {
      // Which frame the canvases show, in each one's corner (read by the tests; every canvas, as
      // one that was not drawn on this frame may be the only one whose corner is in view).
      for (const s of surfaces.values()) {
        s.ctx.fillStyle = `rgb(${m.seq & 255} ${(m.seq >> 8) & 255} 7)`
        s.ctx.fillRect(0, 0, 4, 4)
      }
    }
    for (const bitmap of spent) bitmap.close()
    spent = []
    // (Answered from this same task, with the drawing: answered from a later one, the answer reached
    // the page after the picture had, and on three frames in ten the page showed the glass a frame
    // ahead of its words. As it is, the page shows both together: see the kit's README.)
    if (m.seq) post({ t: 'ack', seq: m.seq })
  } else if (m.t === 'controls') controlsInLane(m, post, debug)
  else if (m.t === 'lose') drawing?.getContext('webgl2')?.getExtension('WEBGL_lose_context')?.loseContext()
  else if (m.t === 'shown') {
    // What this worker draws on a canvas goes to the screen with its next frame, not with the
    // task that drew it: answered two of its frames on, everything drawn before the question is
    // on its way to the screen (where a worker has no frames of its own, a task later).
    const answer = () => post({ t: 'shown', id: m.id })
    const frame = (scope as unknown as { requestAnimationFrame?: (f: () => void) => number }).requestAnimationFrame
    if (frame) frame.call(scope, () => frame.call(scope, answer))
    else setTimeout(answer)
  } else if (m.t === 'stats') post({ t: 'stats', id: m.id, stats: { ...stats, bitmaps: ['asked', 'held', 'other'].indexOf(bitmaps) } })
}

/** The same messages, for the WebGPU lane (the new graphics). */
function handleGpu(m: ToLane) {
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
      // (While a lost device is replaced, or once WebGPU has given up, nothing is drawn: the page starts afresh.)
      if (recovering || gaveUp) {
        if (op.o === 'draw') for (const b of [op.packet.shared?.source, op.packet.back, op.packet.front, op.packet.around]) b?.close()
        else if (op.o === 'release') gpuSurfaces.delete(op.surface)
        continue
      }
      try {
        if (op.o === 'draw' && lingering) noteError('Out of memory (test: an ended worker still holds the GPU)')
        if (op.o === 'draw') draw(op)
        else if (op.o === 'clear') {
          const s = gpuSurfaces.get(op.surface)
          if (s?.ctx) gpu.clear(s.ctx)
        } else if (op.o === 'drop') {
          gpu.drop(op.view)
          named.delete(op.view)
        } else if (op.o === 'forget') gpu.forget(op.id)
        else if (op.o === 'release') {
          gpuSurfaces.delete(op.surface)
          stats.surfaces = gpuSurfaces.size
        } else if (op.o === 'board') gpu.board(op.board)
      } catch (e) {
        noteError(`draw: ${(e as Error)?.message ?? e}`)
      }
    }
    for (const bitmap of spent) bitmap.close()
    spent = []
    if (m.seq) post({ t: 'ack', seq: m.seq })
  } else if (m.t === 'controls') controlsInLane(m, post, debug)
  else if (m.t === 'lose') gpu.lose()
  else if (m.t === 'init') post({ t: 'ready', renderer: 'webgpu' })
  else if (m.t === 'shown') {
    const answer = () => post({ t: 'shown', id: m.id })
    const frame = (scope as unknown as { requestAnimationFrame?: (f: () => void) => number }).requestAnimationFrame
    if (frame) frame.call(scope, () => frame.call(scope, answer))
    else setTimeout(answer)
  } else if (m.t === 'stats') post({ t: 'stats', id: m.id, stats: { ...stats, ...gpu.stats, webgpu: 1, recovered, gaveUp: +gaveUp } })
}

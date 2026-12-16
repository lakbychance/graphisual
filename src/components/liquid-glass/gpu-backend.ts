// (Graphisual fork) The glass's drawing, on WebGPU, in the lane's worker (Liquid draws only this way):
// one GPU device draws every glass straight into that glass's own canvas (each handed-over canvas is a
// WebGPU canvas of the same device), with the pictures shared on the GPU. The kit drew each glass on one
// WebGL canvas and then copied it onto the glass's 2D canvas (in WebKit about 0.75 ms of the worker's
// time per glass and frame, and in Chrome a wait on the GPU for each copy); nothing is copied here. The
// kit's shader is the same maths (gpu-shader.ts, generated from FRAGMENT in engine.ts); its uniforms
// keep WebGL's rule that a value not sent stays as last set by any glass (one program for all of them).
//
// The board under the glass (the prototype's backdrop from the app's own data): pictures of the page may
// come without the graph (`hole`: its area left clear) and a board made from the graph's data is drawn
// under them here, on the GPU (board-gpu.ts), at the picture's place and scale.
import type { Packet } from './packet'
import { KIT_MEMBERS, KIT_WGSL } from './gpu-shader'
import { boardRenderer, type BoardData, type BoardRenderer } from './board-gpu'

/* eslint-disable @typescript-eslint/no-explicit-any -- WebGPU's types are not in this project's lib (no @webgpu/types): the few objects used are typed loosely here */
type Any = any
/* eslint-enable @typescript-eslint/no-explicit-any */

/** GPUTextureUsage (buffers: UNIFORM 0x40 | COPY_DST 0x08). */
const USAGE = { COPY_SRC: 0x01, COPY_DST: 0x02, TEXTURE_BINDING: 0x04, RENDER_ATTACHMENT: 0x10 }
const VS = `@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4<f32> { let p = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0)); return vec4<f32>(p[i], 0.0, 1.0); }`
const MIP = `@group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var samp: sampler;
struct V { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let p = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0)); var o: V; o.pos = vec4<f32>(p[i], 0.0, 1.0); o.uv = vec2<f32>(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o; }
@fragment fn fs(i: V) -> @location(0) vec4<f32> { return textureSampleLevel(src, samp, i.uv, 0.0); }`
const COPY = `@group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var samp: sampler;
struct V { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let p = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0)); var o: V; o.pos = vec4<f32>(p[i], 0.0, 1.0); o.uv = vec2<f32>(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o; }
@fragment fn fs(i: V) -> @location(0) vec4<f32> { return textureSampleLevel(src, samp, i.uv, 0.0); }`

/** Where each uniform lies in the block (WGSL's layout rules): its offset in floats and its size. */
function blockLayout(members: string[]) {
  const T: Record<string, [number, number, number]> = { float: [4, 4, 1], vec2: [8, 8, 2], vec3: [16, 12, 3], vec4: [16, 16, 4] }
  const at = new Map<string, { o: number; n: number }>()
  let o = 0
  let most = 16
  for (const m of members) {
    const [, type, name, len] = /^(\w+) (\w+)(?:\[(\d+)\])?;$/.exec(m)!
    const [align, size, n] = T[type]
    most = Math.max(most, align)
    o = Math.ceil(o / align) * align
    if (len) {
      o = Math.ceil(o / 16) * 16
      for (let i = 0; i < +len; i++) at.set(`${name}[${i}]`, { o: (o + i * 16) / 4, n })
      o += 16 * +len
    } else {
      at.set(name, { o: o / 4, n })
      o += size
    }
  }
  return { at, size: Math.ceil(o / most) * most }
}

type Tex = { tex: Any; view: Any; w: number; h: number; levels: number }
/** A picture of the page as the glass reads it: the bitmap's texture, or (with a board under it) the two put together. */
type Pic = { own: Tex | null; shown: Tex | null; board: number; at: { left: number; top: number; scale: number } | null; hole: boolean }
type Held = { back: Pic; front: Tex | null; around: Tex | null }
type Source = ImageBitmap | OffscreenCanvas

/** Why the glass cannot draw here (WebGPU missing, hidden from an address that is not secure, no adapter or device, its drawing not built), or gave up (lost twice, failing). */
export type GpuReason = 'no-webgpu' | 'insecure' | 'no-adapter' | 'no-device' | 'shader' | 'lost' | 'error'

/**
 * Where a frame is drawn: its canvas, at x, y. (Graphisual fork) `into`: a picture of the canvas's
 * size kept off the screen (`held`), shown on the canvas later (`present`), in place of the canvas itself.
 */
export type GpuTarget = { ctx: Any; x: number; y: number; into?: Any }
export type GpuBackend = {
  draw: (packet: Packet<Source>, target: GpuTarget) => void
  clear: (ctx: Any) => void
  /**
   * (Graphisual fork) A picture of a canvas's size kept off the screen, for a frame that is drawn
   * now and shown later (lane/glass.worker.ts: `hold`), and showing it on its canvas (it is then let go of).
   */
  held: (w: number, h: number) => Any
  present: (ctx: Any, tex: Any) => void
  surface: (canvas: OffscreenCanvas) => Any
  drop: (view: number) => void
  forget: (id: number) => void
  /** The graph's data, for the board under pictures that come without it. */
  board: (data: BoardData) => void
  lose: () => void
  dispose: () => void
  stats: { draws: number; uploads: number; boards: number; atlases: number }
  /** The device and the canvases' format, for the canvas controls' drawing in the same worker (controls/glass/gpu.ts). */
  device: Any
  format: string
}

/** The lane, or why not (`detail`: the browser's own words). */
export type GpuMade = { backend: GpuBackend; why?: undefined; detail?: undefined } | { backend?: undefined; why: GpuReason; detail?: string }

/**
 * The WebGPU lane, or why it cannot be had here. `onLost`: the device was lost (not by `dispose`);
 * `onError`: a draw failed (WebGPU reports errors on its own, after the fact).
 */
export async function createGpuBackend(onLost: (why: string) => void, onError: (message: string) => void): Promise<GpuMade> {
  const gpu = (navigator as Any).gpu
  if (!gpu) return { why: globalThis.isSecureContext === false ? 'insecure' : 'no-webgpu' }
  // (Asked twice, a moment apart: a browser may still be letting go of the device of a worker that was just ended.)
  const adapterOnce = () => gpu.requestAdapter().catch(() => null)
  const adapter = (await adapterOnce()) ?? (await pause(200).then(adapterOnce))
  if (!adapter) return { why: 'no-adapter', detail: 'requestAdapter() gave no adapter' }
  let refused = ''
  const deviceFrom = async (from: Any) => {
    try {
      return await from.requestDevice()
    } catch (e) {
      refused = String((e as Error)?.message ?? e)
      return null
    }
  }
  const device = (await deviceFrom(adapter)) ?? (await pause(200).then(adapterOnce).then((again: Any) => (again ? deviceFrom(again) : null)))
  if (!device) return { why: 'no-device', detail: refused || 'requestDevice() failed' }
  try {
    return { backend: await build(device, gpu, onLost, onError) }
  } catch (e) {
    console.warn('[liquid-glass] WebGPU lane failed to set up', (e as Error)?.message)
    device.destroy()
    return { why: 'shader', detail: String((e as Error)?.message ?? e) }
  }
}

const pause = (ms: number) => new Promise((done) => setTimeout(done, ms))

async function build(device: Any, gpu: Any, onLost: (why: string) => void, onError: (message: string) => void): Promise<GpuBackend> {
  const format = gpu.getPreferredCanvasFormat()
  const layout = blockLayout(KIT_MEMBERS)
  device.pushErrorScope('validation')
  const kitModule = device.createShaderModule({ code: KIT_WGSL })
  const vsModule = device.createShaderModule({ code: VS })
  const mipModule = device.createShaderModule({ code: MIP })
  const copyModule = device.createShaderModule({ code: COPY })
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, buffer: { type: 'uniform' } },
      ...[1, 2, 3, 4].map((binding) => ({ binding, visibility: 2, texture: {} })),
      { binding: 5, visibility: 2, sampler: {} },
    ],
  })
  const pipeLayout = device.createPipelineLayout({ bindGroupLayouts: [bgl] })
  const glassPipe = (fmt: string) =>
    device.createRenderPipelineAsync({ layout: pipeLayout, vertex: { module: vsModule, entryPoint: 'vs' }, fragment: { module: kitModule, entryPoint: 'main', targets: [{ format: fmt }] }, primitive: { topology: 'triangle-list' } })
  const blend = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } }
  const [mainPipe, prePipe, mipPipe, overPipe] = await Promise.all([
    glassPipe(format),
    glassPipe('rgba8unorm'),
    device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: mipModule, entryPoint: 'vs' }, fragment: { module: mipModule, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] } }),
    device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: copyModule, entryPoint: 'vs' }, fragment: { module: copyModule, entryPoint: 'fs', targets: [{ format: 'rgba8unorm', blend }] } }),
  ])
  const boards: BoardRenderer = await boardRenderer(device)
  const failed = await device.popErrorScope()
  if (failed) throw new Error(failed.message)
  device.addEventListener?.('uncapturederror', (e: Any) => {
    console.warn('[liquid-glass] WebGPU', e.error?.message)
    onError(String(e.error?.message ?? 'error'))
  })
  let gone = false
  // (A device this lane let go of on purpose, `dispose`, is lost as 'destroyed': that is no failure.)
  device.lost.then((info: Any) => {
    if (!gone) onLost(`${info?.reason ?? 'unknown'}${info?.message ? `: ${info.message}` : ''}`)
  })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' })
  const point = device.createSampler({ magFilter: 'nearest', minFilter: 'nearest' })
  const texture = (w: number, h: number, levels: number): Tex => {
    const tex = device.createTexture({ size: [w, h], format: 'rgba8unorm', mipLevelCount: levels, usage: USAGE.TEXTURE_BINDING | USAGE.COPY_DST | USAGE.RENDER_ATTACHMENT | USAGE.COPY_SRC })
    return { tex, view: tex.createView(), w, h, levels }
  }
  const blank = texture(1, 1, 1)
  const levelsOf = (w: number, h: number) => Math.floor(Math.log2(Math.max(w, h))) + 1
  /** Each mip level from the one above it (WebGPU has no generateMipmap). */
  const mipmap = (enc: Any, t: Tex) => {
    for (let l = 1; l < t.levels; l++) {
      const src = t.tex.createView({ baseMipLevel: l - 1, mipLevelCount: 1 })
      const dst = t.tex.createView({ baseMipLevel: l, mipLevelCount: 1 })
      const bg = device.createBindGroup({ layout: mipPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: src }, { binding: 1, resource: sampler }] })
      const p = enc.beginRenderPass({ colorAttachments: [{ view: dst, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] })
      p.setPipeline(mipPipe)
      p.setBindGroup(0, bg)
      p.draw(3)
      p.end()
    }
  }
  /** A picture into a texture (made for its size, with every mip level where it is seen blurred): flipped and premultiplied, as the kit's WebGL put a canvas up. */
  const upload = (to: Tex | null, from: Source, mipmapped: boolean, enc: Any): Tex => {
    const w = from.width
    const h = from.height
    let t = to
    if (!t || t.w !== w || t.h !== h) {
      t?.tex.destroy()
      t = texture(w, h, mipmapped ? levelsOf(w, h) : 1)
    }
    device.queue.copyExternalImageToTexture({ source: from, flipY: true }, { texture: t.tex, premultipliedAlpha: true }, [w, h])
    stats.uploads++
    if (mipmapped) mipmap(enc, t)
    return t
  }
  const stats = { draws: 0, uploads: 0, boards: 0, atlases: 0 }
  /** The board's data and its version (a picture whose board is older is put together again). */
  let board: BoardData | null = null
  let boardVersion = 0
  /** A picture with a board under it: the board drawn for the picture's part of the page, the picture over it, then its mip levels. */
  const compose = (pic: Pic, enc: Any) => {
    const own = pic.own!
    if (!pic.shown || pic.shown.w !== own.w || pic.shown.h !== own.h) {
      pic.shown?.tex.destroy()
      pic.shown = texture(own.w, own.h, own.levels)
    }
    const at = pic.at!
    const level0 = pic.shown.tex.createView({ baseMipLevel: 0, mipLevelCount: 1 })
    boards.draw(enc, level0, board, { left: at.left, top: at.top, scale: at.scale, w: own.w, h: own.h })
    const over = device.createBindGroup({ layout: overPipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: own.tex.createView({ baseMipLevel: 0, mipLevelCount: 1 }) }, { binding: 1, resource: point }] })
    const p = enc.beginRenderPass({ colorAttachments: [{ view: level0, loadOp: 'load', storeOp: 'store' }] })
    p.setPipeline(overPipe)
    p.setBindGroup(0, over)
    p.draw(3)
    p.end()
    mipmap(enc, pic.shown)
    pic.board = boardVersion
    stats.boards++
  }
  const newPic = (): Pic => ({ own: null, shown: null, board: -1, at: null, hole: false })
  const views = new Map<number, Held>()
  const heldOf = (view: number) => {
    let h = views.get(view)
    if (!h) views.set(view, (h = { back: newPic(), front: null, around: null }))
    return h
  }
  const shared = new Map<number, Pic>()
  const frost = { tex: null as Tex | null }
  // WebGL's uniforms: one program for all glass, a value not sent stays as last set (as the kit's WebGL drawing sent them).
  const block = new Float32Array(layout.size / 4)
  const set = (name: string, v: ArrayLike<number>, at = 0) => {
    const m = layout.at.get(name)
    if (!m) return
    for (let k = 0; k < m.n; k++) block[m.o + k] = v[at + k] ?? 0
  }
  const ubufs = [0, 1].map(() => device.createBuffer({ size: layout.size, usage: 0x40 | 0x08 }))
  const showOf = (pic: Pic | null) => (pic ? (pic.hole && board ? pic.shown : pic.own) : null)

  return {
    stats,
    device,
    format,
    surface: (canvas) => {
      const ctx = canvas.getContext('webgpu') as Any
      // (Graphisual fork) It also takes a frame drawn ahead (`present`).
      ctx?.configure({ device, format, alphaMode: 'premultiplied', usage: USAGE.RENDER_ATTACHMENT | USAGE.COPY_DST })
      return ctx
    },
    clear: (ctx) => {
      const enc = device.createCommandEncoder()
      enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }).end()
      device.queue.submit([enc.finish()])
    },
    draw: (packet, target) => {
      const { devW, devH, only } = packet
      const enc = device.createCommandEncoder()
      const p = packet.textured ? heldOf(packet.view) : views.get(packet.view)
      // What lies beneath: the shared picture (uploaded once per version) or the glass's own.
      let back: Pic | null = null
      if (packet.shared) {
        let s = shared.get(packet.shared.id)
        if (!s) shared.set(packet.shared.id, (s = newPic()))
        if (packet.shared.source) {
          s.own = upload(s.own, packet.shared.source, true, enc)
          s.board = -1
        }
        s.at = packet.shared.at ?? null
        s.hole = !!packet.shared.hole && !!s.at
        back = s
      } else if (p && packet.back) {
        p.back.own = upload(p.back.own, packet.back, true, enc)
        p.back.hole = false
        back = p.back
      } else if (packet.textured && p) back = p.back
      if (back?.own && back.hole && board && back.board !== boardVersion) compose(back, enc)
      let front: Tex | null = null
      if (p && packet.front && packet.fronted) front = p.front = upload(p.front, packet.front, false, enc)
      else if (packet.fronted) front = p?.front ?? null
      let around: Tex | null = null
      if (packet.around) {
        const h = heldOf(packet.view)
        around = h.around = upload(h.around, packet.around, true, enc)
      } else if (packet.mirrors) around = views.get(packet.view)?.around ?? null
      for (let i = 0; i < packet.names.length; i++) set(packet.names[i], packet.values, i * 4)
      const backTex = showOf(back) ?? blank
      const bind = (frostTex: Tex, ubuf: Any) =>
        device.createBindGroup({
          layout: bgl,
          entries: [
            { binding: 0, resource: { buffer: ubuf } },
            { binding: 1, resource: backTex.view },
            { binding: 2, resource: (front ?? blank).view },
            { binding: 3, resource: frostTex.view },
            { binding: 4, resource: (around ?? blank).view },
            { binding: 5, resource: sampler },
          ],
        })
      // The frost's own pass (FROST_PASS in engine.ts): drawn first into a smaller picture the glass then reads.
      const f = packet.frost
      if (f) {
        if (!frost.tex || frost.tex.w < f.fw || frost.tex.h < f.fh) {
          const w = Math.max(frost.tex?.w ?? 0, f.fw)
          const h = Math.max(frost.tex?.h ?? 0, f.fh)
          frost.tex?.tex.destroy()
          frost.tex = texture(w, h, 1)
        }
        const sx = 1 / (f.texel * frost.tex.w)
        const sy = 1 / (f.texel * frost.tex.h)
        // (Its rows are the glass's rows from the bottom, as the glass reads them back: uOrg's y not turned.)
        set('uOrg', [0, 0, 1, 1])
        set('uFrostPass', [1, f.texel, sx, sy])
        device.queue.writeBuffer(ubufs[0], 0, block)
        const pre = enc.beginRenderPass({ colorAttachments: [{ view: frost.tex.view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] })
        pre.setPipeline(prePipe)
        pre.setBindGroup(0, bind(blank, ubufs[0]))
        pre.setScissorRect(0, 0, f.fw, f.fh)
        pre.draw(3)
        pre.end()
        set('uFrostPass', [2, f.texel, sx, sy])
      } else set('uFrostPass', [0, 1, 0, 0])
      // The glass's corner on its canvas; the shader's y runs up from its bottom edge, as on its own WebGL canvas.
      set('uOrg', [target.x, target.y + devH, 1, -1])
      device.queue.writeBuffer(ubufs[1], 0, block)
      const canvasTex = target.into ?? target.ctx.getCurrentTexture()
      const W = canvasTex.width
      const H = canvasTex.height
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: canvasTex.createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] })
      pass.setPipeline(mainPipe)
      pass.setBindGroup(0, bind(f ? frost.tex! : blank, ubufs[1]))
      const r = only ? { x: target.x + only.x, y: target.y + only.y, w: only.w, h: only.h } : { x: target.x, y: target.y, w: devW, h: devH }
      const x0 = Math.max(0, Math.floor(r.x))
      const y0 = Math.max(0, Math.floor(r.y))
      const x1 = Math.min(W, Math.ceil(r.x + r.w))
      const y1 = Math.min(H, Math.ceil(r.y + r.h))
      if (x1 > x0 && y1 > y0) {
        pass.setScissorRect(x0, y0, x1 - x0, y1 - y0)
        pass.draw(3)
      }
      pass.end()
      device.queue.submit([enc.finish()])
      stats.draws++
    },
    held: (w, h) => device.createTexture({ size: [w, h], format, usage: USAGE.RENDER_ATTACHMENT | USAGE.COPY_SRC }),
    present: (ctx, tex) => {
      const enc = device.createCommandEncoder()
      enc.copyTextureToTexture({ texture: tex }, { texture: ctx.getCurrentTexture() }, [tex.width, tex.height])
      device.queue.submit([enc.finish()])
      tex.destroy()
    },
    drop: (view) => {
      const h = views.get(view)
      if (!h) return
      views.delete(view)
      for (const t of [h.back.own, h.back.shown, h.front, h.around]) t?.tex.destroy()
    },
    forget: (id) => {
      const s = shared.get(id)
      if (!s) return
      shared.delete(id)
      s.own?.tex.destroy()
      s.shown?.tex.destroy()
    },
    board: (data) => {
      // (An atlas not yet put on the GPU rides on with later data of the same atlas.)
      if (!data.atlas && board?.atlas && board.atlasVersion === data.atlasVersion) data.atlas = board.atlas
      if (data.atlas && data.atlas !== board?.atlas) stats.atlases++
      board = data
      boardVersion++
    },
    lose: () => device.destroy(),
    dispose: () => {
      gone = true
      device.destroy()
    },
  }
}

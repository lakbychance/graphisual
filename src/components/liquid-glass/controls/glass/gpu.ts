// (Graphisual fork) The canvas controls' drawing on WebGPU, in the glass's worker, on the same device
// as the clear glass (gpu-backend.ts): each control's canvas is a WebGPU canvas drawn straight into
// (the kit drew every control on one shared WebGL canvas and copied it onto the control's 2D canvas).
// The two layers go up as the kit's did (flipped and premultiplied, the backdrop with its mip levels
// for the blur); the shader is the kit's (gpu-shader.ts, made from CONTROLS_FRAGMENT in gl.ts); the
// quad is the one three's PlaneGeometry drew.
import { SIZES } from './gl'
import { CONTROLS_MEMBERS, CONTROLS_WGSL } from './gpu-shader'

/* eslint-disable @typescript-eslint/no-explicit-any -- WebGPU's types are not in this project's lib (no @webgpu/types): the few objects used are typed loosely here */
type Any = any
/* eslint-enable @typescript-eslint/no-explicit-any */

/** GPUTextureUsage. */
const USAGE = { COPY_DST: 0x02, TEXTURE_BINDING: 0x04, RENDER_ATTACHMENT: 0x10 }
// The quad: two triangles that meet on the same diagonal, each corner with its place in the layers (v = 1 at the top).
const VS = `struct V { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V {
  let p = array<vec4<f32>, 6>(vec4(-1.0, 1.0, 0.0, 1.0), vec4(-1.0, -1.0, 0.0, 0.0), vec4(1.0, 1.0, 1.0, 1.0), vec4(-1.0, -1.0, 0.0, 0.0), vec4(1.0, -1.0, 1.0, 0.0), vec4(1.0, 1.0, 1.0, 1.0));
  var o: V; o.pos = vec4<f32>(p[i].xy, 0.0, 1.0); o.uv = p[i].zw; return o;
}`
const MIP = `@group(0) @binding(0) var src: texture_2d<f32>; @group(0) @binding(1) var samp: sampler;
struct V { @builtin(position) pos: vec4<f32>, @location(0) uv: vec2<f32> };
@vertex fn vs(@builtin(vertex_index) i: u32) -> V { let p = array<vec2<f32>, 3>(vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0)); var o: V; o.pos = vec4<f32>(p[i], 0.0, 1.0); o.uv = vec2<f32>(p[i].x * 0.5 + 0.5, 0.5 - p[i].y * 0.5); return o; }
@fragment fn fs(i: V) -> @location(0) vec4<f32> { return textureSampleLevel(src, samp, i.uv, 0.0); }`

/** A layer on the GPU. */
export type ControlTex = { tex: Any; view: Any; w: number; h: number; levels: number }
type Layer = OffscreenCanvas

export type ControlsGpu = {
  /** A control's canvas, as a WebGPU canvas of this device. */
  surface: (canvas: OffscreenCanvas) => Any
  /** Uploads a layer into its texture (made for its size), the backdrop with its mip levels for the blur. */
  upload: (tex: ControlTex | null, layer: Layer, mipmapped: boolean) => ControlTex
  /** Draws a view (its two layers and its uniforms, `packUniforms`) onto its canvas. */
  present: (ctx: Any, bg: ControlTex | null, fg: ControlTex | null, values: Float32Array) => void
  drop: (tex: ControlTex | null) => void
}

/** Where each member of the block lies (WGSL's layout, std140's for these types): its offset in floats; and the block's size in bytes. */
function blockLayout(members: string[]) {
  const T: Record<string, [number, number]> = { float: [4, 4], vec2: [8, 8], vec3: [16, 12], vec4: [16, 16] }
  const at: number[] = []
  let o = 0
  for (const m of members) {
    const [align, size] = T[/^(\w+) /.exec(m)![1]]
    o = Math.ceil(o / align) * align
    at.push(o / 4)
    o += size
  }
  return { at, size: Math.ceil(o / 16) * 16 }
}

/** The drawing on `device`, whose canvases take `format`. Its pipelines are made ahead (the shader compiles off any frame). */
export async function createControlsGpu(device: Any, format: string): Promise<ControlsGpu> {
  const layout = blockLayout(CONTROLS_MEMBERS)
  const block = new Float32Array(layout.size / 4)
  const vsModule = device.createShaderModule({ code: VS })
  const fsModule = device.createShaderModule({ code: CONTROLS_WGSL })
  const mipModule = device.createShaderModule({ code: MIP })
  const bgl = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: 2, buffer: { type: 'uniform' } },
      { binding: 1, visibility: 2, texture: {} },
      { binding: 2, visibility: 2, texture: {} },
      { binding: 3, visibility: 2, sampler: {} },
    ],
  })
  const [pipe, mipPipe] = await Promise.all([
    // (The glass is opaque where it draws and the canvas is see-through elsewhere: nothing blends.)
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [bgl] }),
      vertex: { module: vsModule, entryPoint: 'vs' },
      fragment: { module: fsModule, entryPoint: 'main', targets: [{ format }] },
      primitive: { topology: 'triangle-list' },
    }),
    device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: mipModule, entryPoint: 'vs' }, fragment: { module: mipModule, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] } }),
  ])
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' })
  const levelsOf = (w: number, h: number) => Math.floor(Math.log2(Math.max(w, h))) + 1
  const texture = (w: number, h: number, levels: number): ControlTex => {
    const tex = device.createTexture({ size: [w, h], format: 'rgba8unorm', mipLevelCount: levels, usage: USAGE.TEXTURE_BINDING | USAGE.COPY_DST | USAGE.RENDER_ATTACHMENT })
    return { tex, view: tex.createView(), w, h, levels }
  }
  /** Each mip level from the one above it (WebGPU has no generateMipmap). */
  const mipmap = (t: ControlTex) => {
    const enc = device.createCommandEncoder()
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
    device.queue.submit([enc.finish()])
  }
  // (Each present is written and submitted on its own, in the queue's order: one buffer serves them all.)
  const ubuf = device.createBuffer({ size: layout.size, usage: 0x40 | 0x08 })

  return {
    surface: (canvas) => {
      const ctx = canvas.getContext('webgpu') as Any
      ctx?.configure({ device, format, alphaMode: 'premultiplied' })
      return ctx
    },
    upload(tex, layer, mipmapped) {
      const w = layer.width
      const h = layer.height
      let t = tex
      if (!t || t.w !== w || t.h !== h) {
        t?.tex.destroy()
        t = texture(w, h, mipmapped ? levelsOf(w, h) : 1)
      }
      // The layers are 2D canvases: top row at v = 1, colour already multiplied by alpha, untouched.
      device.queue.copyExternalImageToTexture({ source: layer, flipY: true }, { texture: t.tex, premultipliedAlpha: true }, [w, h])
      if (mipmapped) mipmap(t)
      return t
    },
    present(ctx, bg, fg, values) {
      if (!ctx || !bg || !fg) return
      // (The members' values, each where the block has it.)
      for (let i = 0, from = 0; i < SIZES.length; from += SIZES[i++]) {
        for (let k = 0; k < SIZES[i]; k++) block[layout.at[i] + k] = values[from + k]
      }
      device.queue.writeBuffer(ubuf, 0, block)
      const enc = device.createCommandEncoder()
      const bind = device.createBindGroup({
        layout: bgl,
        entries: [
          { binding: 0, resource: { buffer: ubuf } },
          { binding: 1, resource: bg.view },
          { binding: 2, resource: fg.view },
          { binding: 3, resource: sampler },
        ],
      })
      const pass = enc.beginRenderPass({ colorAttachments: [{ view: ctx.getCurrentTexture().createView(), loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] })
      pass.setPipeline(pipe)
      pass.setBindGroup(0, bind)
      pass.draw(6)
      pass.end()
      device.queue.submit([enc.finish()])
    },
    drop: (tex) => tex?.tex.destroy(),
  }
}

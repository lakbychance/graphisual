// (Graphisual fork) The board under the glass, drawn on the GPU in
// the lane's worker from the graph's data (src/liquid/board-data.ts makes it): the board's colour, its grid (lines, dots, depth),
// the edges (straight runs of a line; curves come as several), arrowheads, and sprites (each node and each
// weight's label, painted once by the app's own renderers into an atlas on the page, placed here every frame).
// One instanced draw, each primitive shaded by its distance in CSS px; drawn for a picture's part of the page
// at the picture's scale, rows from the bottom up as the kit's flipped pictures are.

/* eslint-disable @typescript-eslint/no-explicit-any -- WebGPU's types are not in this project's lib */
type Any = any
/* eslint-enable @typescript-eslint/no-explicit-any */

/**
 * 16 floats a primitive: a (4), b (4: b.z = kind), fill rgba, k (4). Kinds: 0 grid, 2 line, 6 triangle, 7 sprite (with a fill
 * of alpha 1, the board under it, the fill its colour: a weight's label with no plate, its box showing the board itself), 8 box.
 */
export const PRIM = 16
export const KIND = { grid: 0, line: 2, triangle: 6, sprite: 7, box: 8 } as const
export type BoardData = {
  /** The primitives, in CSS px of the viewport, drawn in order. */
  prims: Float32Array
  count: number
  /**
   * The grid: zoom, the screen position of the graph's origin, line width (graph units), minor and major steps, and colours; the
   * dots at its crossings (radius in graph units, its three inner rings' parts of it, the minor crossings' and the major ones' colours);
   * the depth (its colour at the middle of `depthBox`, the board's box in CSS px of the viewport, fading to nothing at its corners).
   */
  grid: {
    zoom: number; ox: number; oy: number; width: number; minor: number; major: number; minorColor: number[]; majorColor: number[]
    dot: number; rings: number[]; dotMinor: number[]; dotMajor: number[]; depth: number[]; depthBox: number[]
  }
  /** The sprite atlas (premultiplied by the upload), when it is new. */
  atlas?: ImageBitmap | null
  atlasVersion: number
}
export type BoardRenderer = {
  draw: (enc: Any, view: Any, data: BoardData | null, at: { left: number; top: number; scale: number; w: number; h: number }) => void
}

const WGSL = `
struct S { region: vec4<f32>, size: vec2<f32>, scale: f32, pad: f32, grid: vec4<f32>, steps: vec4<f32>, minor: vec4<f32>, major: vec4<f32>, dots: vec4<f32>, dotMinor: vec4<f32>, dotMajor: vec4<f32>, depth: vec4<f32>, depthBox: vec4<f32> };
@group(0) @binding(0) var<uniform> s: S;
@group(0) @binding(1) var atlas: texture_2d<f32>;
@group(0) @binding(2) var samp: sampler;
struct V { @builtin(position) pos: vec4<f32>, @location(0) p: vec2<f32>, @location(1) @interpolate(flat) a: vec4<f32>, @location(2) @interpolate(flat) b: vec4<f32>, @location(3) @interpolate(flat) f: vec4<f32>, @location(4) @interpolate(flat) k: vec4<f32> };
@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) a: vec4<f32>, @location(1) b: vec4<f32>, @location(2) f: vec4<f32>, @location(3) k: vec4<f32>) -> V {
  let c = vi % 6u; let q = vec2<f32>(select(0.0, 1.0, c == 1u || c == 2u || c == 4u), select(0.0, 1.0, c == 2u || c == 4u || c == 5u));
  let kind = b.z; let pad = 2.0 / s.scale;
  var lo = a.xy; var hi = a.zw;
  if (kind > 1.5 && kind < 2.5) { lo = min(a.xy, a.zw) - b.x - pad; hi = max(a.xy, a.zw) + b.x + pad; }
  else if (kind > 5.5 && kind < 6.5) { lo = min(min(a.xy, a.zw), b.xy) - pad; hi = max(max(a.xy, a.zw), b.xy) + pad; }
  var o: V; o.p = mix(lo, hi, q); o.a = a; o.b = b; o.f = f; o.k = k;
  let px = (o.p - s.region.xy) * s.scale;
  // rows from the bottom up: the picture's bottom edge is row 0 (clip y = +1 is the first row)
  o.pos = vec4<f32>(px.x / s.size.x * 2.0 - 1.0, px.y / s.size.y * 2.0 - 1.0, 0.0, 1.0);
  return o;
}
fn cover(d: f32) -> f32 { return clamp(0.5 - d * s.scale, 0.0, 1.0); }
fn gridLine(v: f32, st: f32, halfw: f32) -> f32 { let m = v - st * floor(v / st); let d = min(m, st - m) * s.grid.x; return cover(d - halfw); }
// a soft dot of radius s.dots.x (graph units) on each crossing st apart, of alpha a: four rings (of 1, s.dots.y, s.dots.z and
// s.dots.w of the radius), each laid over the last, its alpha building evenly to a in the middle, as the SVG and the canvas draw it
fn gridDot(w: vec2<f32>, st: f32, a: f32) -> f32 {
  let d = length(w - st * round(w / st));
  let parts = vec4<f32>(1.0, s.dots.yzw);
  var clear = 1.0; var under = 0.0;
  for (var i = 0; i < 4; i++) {
    let want = a * f32(i + 1) / 4.0;
    clear *= 1.0 - (want - under) / (1.0 - under) * cover((d - s.dots.x * parts[i]) * s.grid.x);
    under = want;
  }
  return 1.0 - clear;
}
// the depth's alpha at p: an ellipse with the board's proportions through its corners, fading evenly from its middle (as the CSS draws it)
fn depthAt(p: vec2<f32>) -> f32 {
  let half = (s.depthBox.zw - s.depthBox.xy) * 0.5;
  let e = (p - s.depthBox.xy - half) / max(half * 1.41421356, vec2<f32>(1e-3));
  return s.depth.a * max(0.0, 1.0 - length(e));
}
// the grid at p: its lines, the dots at their crossings over them, and the depth under them all (premultiplied; over the board's colour)
fn boardGrid(p: vec2<f32>) -> vec4<f32> {
  // minor lines, then major lines over them (each step in graph units)
  let w = (p - s.grid.yz) / s.grid.x; let hw = s.steps.z * s.grid.x * 0.5;
  let minorA = max(gridLine(w.x, s.steps.x, hw), gridLine(w.y, s.steps.x, hw));
  let majorA = max(gridLine(w.x, s.steps.y, hw), gridLine(w.y, s.steps.y, hw));
  let mn = vec4<f32>(s.minor.rgb * s.minor.a, s.minor.a) * minorA * (1.0 - majorA);
  let mj = vec4<f32>(s.major.rgb * s.major.a, s.major.a) * majorA;
  let lines = mj + mn * (1.0 - mj.a);
  // the dots at the crossings, a major crossing's in its own colour
  let atMajor = all(abs(w - s.steps.y * round(w / s.steps.y)) < vec2<f32>(s.steps.x * 0.5));
  let ink = select(s.dotMinor, s.dotMajor, atMajor);
  let dot = gridDot(w, s.steps.x, ink.a);
  let dots = vec4<f32>(ink.rgb * dot, dot);
  // under them all, the depth
  let da = depthAt(p);
  let under = lines + vec4<f32>(s.depth.rgb * da, da) * (1.0 - lines.a);
  return dots + under * (1.0 - dots.a);
}
fn cross(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 { return (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x); }
fn segD(p: vec2<f32>, a: vec2<f32>, b: vec2<f32>) -> f32 { let pa = p - a; let ba = b - a; let h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-6), 0.0, 1.0); return length(pa - ba * h); }
@fragment fn fs(i: V) -> @location(0) vec4<f32> {
  let kind = i.b.z;
  let uv = mix(i.k.xy, i.k.zw, clamp((i.p - i.a.xy) / max(i.a.zw - i.a.xy, vec2<f32>(1e-3)), vec2<f32>(0.0), vec2<f32>(1.0)));
  let tex = textureSampleLevel(atlas, samp, uv, 0.0);
  var c = vec4<f32>(0.0);
  if (kind < 0.5) {
    c = boardGrid(i.p);
  } else if (kind < 2.5) {
    // a line with butt ends: distance across it, cut at its two ends
    let ab = i.a.zw - i.a.xy; let len = max(length(ab), 1e-4); let t = ab / len; let pa = i.p - i.a.xy;
    let along = dot(pa, t); let across = abs(t.x * pa.y - t.y * pa.x);
    let a = cover(across - i.b.x) * cover(-along) * cover(along - len);
    c = vec4<f32>(i.f.rgb * i.f.a, i.f.a) * a;
  } else if (kind < 6.5) {
    let p0 = i.a.xy; let p1 = i.a.zw; let p2 = i.b.xy;
    let sgn = select(-1.0, 1.0, cross(p2, p0, p1) > 0.0);
    let inside = cross(i.p, p0, p1) * sgn >= 0.0 && cross(i.p, p1, p2) * sgn >= 0.0 && cross(i.p, p2, p0) * sgn >= 0.0;
    let d = min(min(segD(i.p, p0, p1), segD(i.p, p1, p2)), segD(i.p, p2, p0));
    let a = select(cover(d), clamp(0.5 + d * s.scale, 0.0, 1.0), inside);
    c = vec4<f32>(i.f.rgb * i.f.a, i.f.a) * a;
  } else if (kind < 7.5) {
    // a sprite; a weight's label with no plate over the board itself (the board's colour, its grid over it), as around it
    let g = boardGrid(i.p);
    let board = (g + vec4<f32>(i.f.rgb, 1.0) * (1.0 - g.a)) * i.f.a;
    c = tex + board * (1.0 - tex.a);
  } else {
    c = vec4<f32>(i.f.rgb * i.f.a, i.f.a);
  }
  return c;
}`

export async function boardRenderer(device: Any): Promise<BoardRenderer> {
  const module = device.createShaderModule({ code: WGSL })
  const blend = { color: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, alpha: { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' } }
  const pipe = await device.createRenderPipelineAsync({
    layout: 'auto',
    vertex: { module, entryPoint: 'vs', buffers: [{ arrayStride: PRIM * 4, stepMode: 'instance', attributes: [0, 1, 2, 3].map((k) => ({ shaderLocation: k, offset: k * 16, format: 'float32x4' })) }] },
    fragment: { module, entryPoint: 'fs', targets: [{ format: 'rgba8unorm', blend }] },
  })
  const sampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear' })
  let atlas = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: 0x04 | 0x02 | 0x10 })
  let atlasVersion = -1
  let inst: Any = null
  let instSize = 0
  let instData: Float32Array | null = null
  const ubufs: Any[] = []
  let used = 0
  return {
    draw: (enc, view, data, at) => {
      if (!data) {
        enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] }).end()
        return
      }
      if (data.atlas && data.atlasVersion !== atlasVersion) {
        atlas.destroy()
        atlas = device.createTexture({ size: [data.atlas.width, data.atlas.height], format: 'rgba8unorm', usage: 0x04 | 0x02 | 0x10 })
        device.queue.copyExternalImageToTexture({ source: data.atlas }, { texture: atlas, premultipliedAlpha: true }, [data.atlas.width, data.atlas.height])
        atlasVersion = data.atlasVersion
      }
      const bytes = Math.max(64, data.count * PRIM * 4)
      if (!inst || instSize < bytes) {
        inst?.destroy()
        instSize = Math.max(bytes, 2 * instSize, 4096)
        inst = device.createBuffer({ size: instSize, usage: 0x20 | 0x08 })
      }
      if (instData !== data.prims) {
        device.queue.writeBuffer(inst, 0, data.prims, 0, data.count * PRIM)
        instData = data.prims
      }
      // one uniform buffer per draw this frame (pictures of several places may be drawn in one go)
      const g = data.grid
      const u = new Float32Array([
        at.left, at.top, 0, 0, at.w, at.h, at.scale, 0, g.zoom, g.ox, g.oy, 0, g.minor, g.major, g.width, 0, ...g.minorColor, ...g.majorColor,
        g.dot, ...g.rings, ...g.dotMinor, ...g.dotMajor, ...g.depth, ...g.depthBox,
      ])
      if (used >= ubufs.length) ubufs.push(device.createBuffer({ size: u.byteLength, usage: 0x40 | 0x08 }))
      const ubuf = ubufs[used]
      used = (used + 1) % 8
      device.queue.writeBuffer(ubuf, 0, u)
      const bg = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: [{ binding: 0, resource: { buffer: ubuf } }, { binding: 1, resource: atlas.createView() }, { binding: 2, resource: sampler }] })
      const p = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', clearValue: [0, 0, 0, 0] }] })
      p.setPipeline(pipe)
      p.setBindGroup(0, bg)
      p.setVertexBuffer(0, inst)
      if (data.count) p.draw(6, data.count)
      p.end()
    },
  }
}

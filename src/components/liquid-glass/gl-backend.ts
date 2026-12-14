// (Graphisual fork) The engine's drawing, on its own: everything the engine asks of the GPU for a
// frame of one glass (its pictures put into textures, the frost's own pass, the draw, the copy onto
// the glass's canvas), cut out of engine.ts word for word, with no page in it. The engine works a
// frame out as it always has (its springs, the light, every uniform) and hands it over as a packet
// of numbers and pictures; this draws it. It runs on the page (the kit as it was), or in a worker
// (lane/glass.worker.ts), where the drawing is then off the page's thread.

/** A picture on the GPU, and the size its storage was made for (0 = none yet). */
type Picture = { tex: WebGLTexture | null; w: number; h: number }
/** A part of a picture, in its px, the top row first. */
export type Part = { x: number; y: number; w: number; h: number }
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas
/** A picture to put on the GPU: a canvas, or (in the lane, where the browser takes one as it takes a canvas) a bitmap. */
export type Source = AnyCanvas | ImageBitmap
/** What a frame is copied onto: a 2D canvas, and where the glass's canvas lies in it. */
export type Target = { ctx: Pick<CanvasRenderingContext2D, 'clearRect' | 'drawImage'>; x: number; y: number }

/** One frame of one glass, as the engine worked it out (see `draw` in engine.ts). */
export type Packet<S = Source> = {
  /** The glass: its own textures are kept under this number. */
  view: number
  devW: number
  devH: number
  /** The shared picture of the page it reads, by number; `source` when this version of it is new to the GPU. */
  shared?: { id: number; source: S | null; at?: { left: number; top: number; scale: number }; hole?: boolean }
  /** Its own picture of the page, painted on this frame; `part`: only that part of it is new. */
  back?: S | null
  part?: Part | null
  /** It reads a picture of the page at all (its own, kept from an earlier frame, if none is given). */
  textured: boolean
  /** What rides on top, painted on this frame; `fronted`: it has such a layer at all. */
  front?: S | null
  fronted: boolean
  /** Its surroundings, pictured on this frame; `mirrors`: it mirrors them at all. */
  around?: S | null
  mirrors: boolean
  /** Every uniform of the frame: name, size (1–4) and four values each. */
  names: string[]
  sizes: number[]
  values: ArrayLike<number>
  /** The frost's own pass: its texel in device px and the size of its picture; null = none. */
  frost: { texel: number; fw: number; fh: number } | null
  /** Only this part of the canvas is anything but empty; null = all of it. */
  only: Part | null
}

export type GlBackend = {
  /** Draws a frame and copies it onto its canvas. Returns the part of its own picture that was put on the GPU (null: all of it). */
  draw: (packet: Packet, target: Target) => Part | null
  /** A glass is gone: its textures are let go of. */
  drop: (view: number) => void
  /** A shared picture is no longer used. */
  forget: (id: number) => void
  /** Bitmaps are from here on put on the GPU as they are and turned upside down there (see `turn`). */
  turnBitmaps: () => void
  dispose: () => void
}

export function createGlBackend(glCanvas: AnyCanvas, makeCanvas: () => AnyCanvas, shaders: { vertex: string; fragment: string }, onLost: () => void): GlBackend | null {
  const gl = glCanvas.getContext('webgl2', { alpha: true, premultipliedAlpha: true, antialias: false }) as WebGL2RenderingContext | null
  if (!gl) return null
  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)
    if (!s) return null
    gl.shaderSource(s, src)
    gl.compileShader(s)
    return s
  }
  const vs = compile(gl.VERTEX_SHADER, shaders.vertex)
  const fs = compile(gl.FRAGMENT_SHADER, shaders.fragment)
  const program = gl.createProgram()
  if (!vs || !fs || !program) return null
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  // A shader's own status is asked for only when linking fails: every such question waits for
  // the GPU, and a program that linked has answered it.
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    for (const s of [vs, fs]) if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.warn('[liquid-glass] shader failed to compile', gl.getShaderInfoLog(s))
    return null
  }
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
  const attr = gl.getAttribLocation(program, 'a')
  gl.enableVertexAttribArray(attr)
  gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0)

  const filters = (mipmapped: boolean) => {
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mipmapped ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR)
  }
  const texture = (mipmapped: boolean) => {
    const tex = gl.createTexture()
    gl.bindTexture(gl.TEXTURE_2D, tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4))
    filters(mipmapped)
    if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D)
    return tex
  }
  /** The part to upload, copied out of its canvas pixel for pixel (see `upload`). */
  const stripCanvas = makeCanvas()
  const strip = { canvas: stripCanvas, ctx: stripCanvas.getContext('2d') as CanvasRenderingContext2D | null }
  /**
   * Puts a canvas into a picture, on the texture unit that is active. Its storage is made once
   * for a size (with every mip level, where the picture is seen blurred) and a canvas of that size
   * is then written into it in place: asking for a new image on every upload makes the GPU give
   * the texture new storage each time.
   * With `part`, only that part of the canvas is written, once the storage is there: the part it
   * wrote is returned, null for all of it. (The part is copied into a canvas of its own size and
   * that one is uploaded: browsers do not agree on which part of a canvas a sub-rectangle upload
   * takes once it is flipped, as these are.)
   */
  const upload = (to: Picture, from: Source, mipmapped: boolean, part?: Part | null): Part | null => {
    const w = from.width
    const h = from.height
    if (!to.tex || to.w !== w || to.h !== h) {
      if (to.tex) gl.deleteTexture(to.tex)
      to.tex = gl.createTexture()
      gl.bindTexture(gl.TEXTURE_2D, to.tex)
      filters(mipmapped)
      gl.texStorage2D(gl.TEXTURE_2D, mipmapped ? Math.floor(Math.log2(Math.max(w, h))) + 1 : 1, gl.RGBA8, w, h)
      to.w = w
      to.h = h
      part = null
    } else gl.bindTexture(gl.TEXTURE_2D, to.tex)
    if (part && strip.ctx) {
      // The canvas it is copied into only grows (a canvas given a new size is made anew): a part
      // smaller than it is widened to its size, more of the picture and never less.
      const sw = Math.min(w, Math.max(strip.canvas.width, part.w))
      const sh = Math.min(h, Math.max(strip.canvas.height, part.h))
      if (strip.canvas.width !== sw || strip.canvas.height !== sh) {
        strip.canvas.width = sw
        strip.canvas.height = sh
      }
      part = { x: Math.min(part.x, w - sw), y: Math.min(part.y, h - sh), w: sw, h: sh }
      const c = strip.ctx
      c.globalCompositeOperation = 'copy'
      c.imageSmoothingEnabled = false
      c.drawImage(from, part.x, part.y, part.w, part.h, 0, 0, part.w, part.h)
      // Flipped, the part's bottom row lands as many rows up as there are beneath it.
      gl.texSubImage2D(gl.TEXTURE_2D, 0, part.x, h - part.y - part.h, gl.RGBA, gl.UNSIGNED_BYTE, strip.canvas)
    } else if (turned && typeof ImageBitmap !== 'undefined' && from instanceof ImageBitmap) {
      part = null
      turn(to, from)
    } else {
      part = null
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, from)
    }
    if (mipmapped) gl.generateMipmap(gl.TEXTURE_2D)
    return part ?? null
  }
  // A bitmap, where the browser puts one on the GPU as it holds it (premultiplied, its top row first,
  // whatever is asked): it goes into a texture of its own and is copied from there into the
  // picture upside down, on the GPU, which is what a canvas put up flipped comes to.
  let turned = false
  const turning = { tex: null as WebGLTexture | null, from: null as WebGLFramebuffer | null, to: null as WebGLFramebuffer | null }
  const turn = (to: Picture, from: ImageBitmap) => {
    turning.tex ??= gl.createTexture()
    turning.from ??= gl.createFramebuffer()
    turning.to ??= gl.createFramebuffer()
    gl.bindTexture(gl.TEXTURE_2D, turning.tex)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, from)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, turning.from)
    gl.framebufferTexture2D(gl.READ_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, turning.tex, 0)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, turning.to)
    gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to.tex, 0)
    gl.blitFramebuffer(0, 0, to.w, to.h, 0, to.h, to.w, 0, gl.COLOR_BUFFER_BIT, gl.NEAREST)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, null)
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null)
    gl.bindTexture(gl.TEXTURE_2D, to.tex)
  }
  /** Each glass's own textures: the page behind it, what rides on top, its surroundings. */
  type Held = { back: Picture; front: Picture; around: Picture }
  const views = new Map<number, Held>()
  const heldOf = (view: number) => {
    let h = views.get(view)
    if (!h) views.set(view, (h = { back: { tex: null, w: 0, h: 0 }, front: { tex: null, w: 0, h: 0 }, around: { tex: null, w: 0, h: 0 } }))
    return h
  }
  /** The shared pictures of the page on the GPU. */
  const sharedPictures = new Map<number, Picture>()
  // What a lens without layers samples (and ignores): a texture unit is never left empty.
  const blank = { back: texture(true), front: texture(false) }
  // (The frost's picture has a texture unit of its own, never left empty either.)
  gl.activeTexture(gl.TEXTURE3)
  gl.bindTexture(gl.TEXTURE_2D, blank.front)
  gl.activeTexture(gl.TEXTURE0)
  gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
  gl.uniform1i(gl.getUniformLocation(program, 'uBack'), 0)
  gl.uniform1i(gl.getUniformLocation(program, 'uFront'), 1)
  gl.uniform1i(gl.getUniformLocation(program, 'uAround'), 2)
  gl.uniform1i(gl.getUniformLocation(program, 'uFrostPic'), 3)
  const frostPassAt = gl.getUniformLocation(program, 'uFrostPass')
  /** What uFrostPass.x holds now. */
  let frostPassHeld = 0
  const frostPic = { tex: null as WebGLTexture | null, fbo: null as WebGLFramebuffer | null, w: 0, h: 0, broken: false }
  /** Makes room in the frost's picture for w × h texels (it only grows). False where this GPU cannot draw into it. */
  const frostRoom = (w: number, h: number) => {
    if (frostPic.broken) return false
    if (frostPic.tex && frostPic.w >= w && frostPic.h >= h) return true
    const tw = Math.max(frostPic.w, w)
    const th = Math.max(frostPic.h, h)
    if (frostPic.tex) gl.deleteTexture(frostPic.tex)
    frostPic.tex = gl.createTexture()
    gl.activeTexture(gl.TEXTURE3)
    gl.bindTexture(gl.TEXTURE_2D, frostPic.tex)
    filters(false)
    gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, tw, th)
    frostPic.fbo ??= gl.createFramebuffer()
    gl.bindFramebuffer(gl.FRAMEBUFFER, frostPic.fbo)
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, frostPic.tex, 0)
    // Asked once for each size the picture grows to: the answer waits for the GPU.
    frostPic.broken = gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE
    gl.bindFramebuffer(gl.FRAMEBUFFER, null)
    frostPic.w = tw
    frostPic.h = th
    return !frostPic.broken
  }
  const locations = new Map<string, WebGLUniformLocation | null>()
  const u = (name: string) => {
    if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name))
    return locations.get(name) ?? null
  }
  // A frame's uniforms are sent with `send`: only those that differ from what the program (one
  // for every view) already holds.
  const held = new Map<string, [number, number, number, number]>()
  const send = (names: string[], sizes: number[], sent: ArrayLike<number>) => {
    for (let i = 0; i < names.length; i++) {
      const at = i * 4
      const a = sent[at]
      const b = sent[at + 1]
      const c = sent[at + 2]
      const d = sent[at + 3]
      let h = held.get(names[i])
      if (h && h[0] === a && h[1] === b && h[2] === c && h[3] === d) continue
      if (!h) held.set(names[i], (h = [a, b, c, d]))
      else [h[0], h[1], h[2], h[3]] = [a, b, c, d]
      const to = u(names[i])
      if (sizes[i] === 1) gl.uniform1f(to, a)
      else if (sizes[i] === 2) gl.uniform2f(to, a, b)
      else if (sizes[i] === 3) gl.uniform3f(to, a, b, c)
      else gl.uniform4f(to, a, b, c, d)
    }
  }
  const lost = () => onLost()
  glCanvas.addEventListener('webglcontextlost', lost)

  return {
    draw: (packet, target) => {
      const { devW, devH, only } = packet
      const p = packet.textured ? heldOf(packet.view) : views.get(packet.view)
      let wrote: Part | null = null
      // The shared GL canvas only grows; each view is drawn into its bottom-left corner.
      if (glCanvas.width < devW || glCanvas.height < devH) {
        glCanvas.width = Math.max(glCanvas.width, devW)
        glCanvas.height = Math.max(glCanvas.height, devH)
      }
      gl.viewport(0, 0, devW, devH)
      // What lies beneath, what rides on top and what surrounds the glass: the pictures taken on
      // this frame are uploaded, the others are the ones this view already has.
      gl.activeTexture(gl.TEXTURE0)
      if (packet.shared) {
        // The shared picture, uploaded once for each of its versions.
        let s = sharedPictures.get(packet.shared.id)
        if (!s) sharedPictures.set(packet.shared.id, (s = { tex: null, w: 0, h: 0 }))
        if (packet.shared.source) upload(s, packet.shared.source, true)
        else gl.bindTexture(gl.TEXTURE_2D, s.tex)
      } else if (p && packet.back) wrote = upload(p.back, packet.back, true, packet.part)
      else gl.bindTexture(gl.TEXTURE_2D, (packet.textured && p?.back.tex) || blank.back)
      gl.activeTexture(gl.TEXTURE1)
      if (p && packet.front && packet.fronted) upload(p.front, packet.front, false)
      else gl.bindTexture(gl.TEXTURE_2D, (packet.fronted && p?.front.tex) || blank.front)
      gl.activeTexture(gl.TEXTURE2)
      if (packet.around) upload(heldOf(packet.view).around, packet.around, true)
      else gl.bindTexture(gl.TEXTURE_2D, (packet.mirrors && views.get(packet.view)?.around.tex) || blank.back)
      send(packet.names, packet.sizes, packet.values)
      // The frost's own pass (FROST_PASS in engine.ts): on large, softly frosted glass the frost
      // is drawn first, into a smaller picture that the glass then reads.
      const frost = packet.frost
      if (frost && frostRoom(frost.fw, frost.fh)) {
        const { texel, fw, fh } = frost
        const sx = 1 / (texel * frostPic.w)
        const sy = 1 / (texel * frostPic.h)
        // The picture is not bound while it is drawn into.
        gl.activeTexture(gl.TEXTURE3)
        gl.bindTexture(gl.TEXTURE_2D, blank.front)
        gl.bindFramebuffer(gl.FRAMEBUFFER, frostPic.fbo)
        // Nothing of what it held is kept: a GPU that draws in tiles need not load it back.
        gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0])
        gl.viewport(0, 0, fw, fh)
        gl.uniform4f(frostPassAt, 1, texel, sx, sy)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.bindFramebuffer(gl.FRAMEBUFFER, null)
        gl.viewport(0, 0, devW, devH)
        gl.bindTexture(gl.TEXTURE_2D, frostPic.tex)
        gl.uniform4f(frostPassAt, 2, texel, sx, sy)
        frostPassHeld = 2
      } else if (frostPassHeld) {
        gl.uniform4f(frostPassAt, 0, 1, 0, 0)
        frostPassHeld = 0
      }
      // Only where this frame is anything but empty (see `shownOf`): the rest of the canvas is cleared.
      if (only) {
        gl.enable(gl.SCISSOR_TEST)
        gl.scissor(only.x, devH - only.y - only.h, only.w, only.h)
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      const { ctx, x, y } = target
      ctx.clearRect(x, y, devW, devH)
      if (only) {
        gl.disable(gl.SCISSOR_TEST)
        ctx.drawImage(glCanvas, only.x, glCanvas.height - devH + only.y, only.w, only.h, x + only.x, y + only.y, only.w, only.h)
      } else ctx.drawImage(glCanvas, 0, glCanvas.height - devH, devW, devH, x, y, devW, devH)
      return wrote
    },
    drop: (view) => {
      const h = views.get(view)
      if (!h) return
      views.delete(view)
      gl.deleteTexture(h.around.tex)
      gl.deleteTexture(h.back.tex)
      gl.deleteTexture(h.front.tex)
    },
    forget: (id) => {
      const s = sharedPictures.get(id)
      if (!s) return
      sharedPictures.delete(id)
      gl.deleteTexture(s.tex)
    },
    turnBitmaps: () => void (turned = true),
    dispose: () => {
      glCanvas.removeEventListener('webglcontextlost', lost)
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

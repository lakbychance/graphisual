// (Graphisual fork) What the engine hands its drawing for a frame of one glass: a packet of numbers
// and pictures (see `draw` in engine.ts). The engine works a frame out as it always has (its
// springs, the light, every uniform); the glass's lane sends the packet to its worker, which draws
// it with WebGPU (gpu-backend.ts). (These types stood in gl-backend.ts, the kit's WebGL drawing cut
// out of engine.ts, which Liquid no longer uses.)

/** A part of a picture, in its px, the top row first. */
export type Part = { x: number; y: number; w: number; h: number }
type AnyCanvas = HTMLCanvasElement | OffscreenCanvas
/** A picture to put on the GPU: a canvas, or (in the lane, where the browser takes one as it takes a canvas) a bitmap. */
export type Source = AnyCanvas | ImageBitmap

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

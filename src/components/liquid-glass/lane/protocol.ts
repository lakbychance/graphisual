// (Graphisual fork) What the page and the glass's lane (a worker that draws, lane/glass.worker.ts)
// say to each other. The page's engine works every frame out; the lane draws it.
import type { ControlsFromLane, ControlsToLane } from '../controls/glass/lane-worker'
import type { Packet } from '../gl-backend'

/** One thing for the lane to do, in the order the engine asked for it. */
export type Op =
  /**
   * A frame of one glass: drawn, and copied onto its canvas at x, y (the canvas is bufW × bufH px; `wipe`: all of it is cleared first).
   * `named`: the packet names its uniforms (and gives their sizes); otherwise they are the ones this glass's last frame named.
   */
  | { o: 'draw'; surface: number; bufW: number; bufH: number; x: number; y: number; wipe: boolean; named: boolean; packet: Packet<ImageBitmap> }
  /** A canvas is emptied. */
  | { o: 'clear'; surface: number }
  /** A glass is gone (its textures), a shared picture is no longer used, a canvas has left the page. */
  | { o: 'drop'; view: number }
  | { o: 'forget'; id: number }
  | { o: 'release'; surface: number }

export type ToLane =
  | { t: 'init'; debug: boolean }
  | { t: 'surface'; id: number; canvas: OffscreenCanvas }
  /** `seq`: the frame's number, answered with `ack` once it is drawn; 0 = nothing to answer. */
  | { t: 'frame'; seq: number; ops: Op[] }
  | { t: 'stats'; id: number }
  /** Answered with `shown` once what has been drawn so far has gone to the screen. */
  | { t: 'shown'; id: number }
  /** (For the tests.) The worker's drawing is taken from it, as the GPU may. */
  | { t: 'lose' }
  /** The canvas controls' frames (controls/glass/lane-worker.ts). */
  | ControlsToLane

export type FromLane =
  | { t: 'ready' }
  | { t: 'failed'; why: string }
  | { t: 'ack'; seq: number }
  | { t: 'lost' }
  | { t: 'shown'; id: number }
  | { t: 'stats'; id: number; stats: Record<string, number> }
  | ControlsFromLane

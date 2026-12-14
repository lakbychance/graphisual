// (Graphisual fork) What the page and the glass's lane (a worker that draws, lane/glass.worker.ts)
// say to each other. The page's engine works every frame out; the lane draws it.
import type { ControlsFromLane, ControlsToLane } from '../controls/glass/lane-worker'
import type { Packet } from '../gl-backend'
import type { BoardData } from '../board-gpu'
import type { GpuReason } from '@/theme/glassPreview'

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
  /** (Prototype, WebGPU lane) The graph's data, for the board drawn under pictures taken without it. */
  | { o: 'board'; board: BoardData }

export type ToLane =
  /**
   * `renderer: 'one'`: draw with WebGPU where the worker can (the new graphics), else as ever.
   * `fail` (tests): make the WebGPU lane fail as asked (no adapter, a shader error).
   */
  | { t: 'init'; debug: boolean; renderer?: 'one'; fail?: 'adapter' | 'shader' | 'slow' | 'delay' | 'linger' }
  | { t: 'surface'; id: number; canvas: OffscreenCanvas }
  /** `seq`: the frame's number, answered with `ack` once it is drawn; 0 = nothing to answer. */
  | { t: 'frame'; seq: number; ops: Op[] }
  | { t: 'stats'; id: number }
  /** Answered with `shown` once what has been drawn so far has gone to the screen. */
  | { t: 'shown'; id: number }
  /** (For the tests.) The worker's drawing is taken from it, as the GPU may. */
  | { t: 'lose' }
  /** The lane is ending: the worker lets go of its GPU (its WebGPU device, its WebGL context) at once, then says `disposed`. */
  | { t: 'dispose' }
  /** The canvas controls' frames (controls/glass/lane-worker.ts). */
  | ControlsToLane

export type FromLane =
  /**
   * The worker can draw: with WebGPU (`renderer`, and how long getting it ready took, ms), or as ever,
   * having been asked for WebGPU and found it unusable (`why`).
   */
  | { t: 'ready'; renderer?: 'webgpu'; ms?: number; why?: GpuReason; detail?: string }
  /** Asked for WebGPU, the worker is getting it ready (its shaders): its first frame may take a while. */
  | { t: 'preparing' }
  /**
   * WebGPU's device was lost and a new one is drawing: everything the worker had (pictures, the
   * glass's uniforms) is gone, and is to be sent again (`recovered`: how often on this load).
   */
  | { t: 'reset'; recovered: number }
  /** WebGPU can no longer draw here (lost again, or failing): the glass is to start afresh, drawn as ever. */
  | { t: 'gpu-failed'; why: GpuReason; detail?: string }
  /** The worker has let go of its GPU (`dispose`; `at`: when, on the shared clock): it can be ended. */
  | { t: 'disposed'; at: number }
  | { t: 'failed'; why: string }
  | { t: 'ack'; seq: number }
  | { t: 'lost' }
  | { t: 'shown'; id: number }
  | { t: 'stats'; id: number; stats: Record<string, number> }
  | ControlsFromLane

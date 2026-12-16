// (Graphisual fork) What the page and the glass's lane (a worker that draws, lane/glass.worker.ts)
// say to each other. The page's engine works every frame out; the lane draws it, with WebGPU.
import type { ControlsFromLane, ControlsToLane } from '../controls/glass/lane-worker'
import type { Packet } from '../packet'
import type { BoardData } from '../board-gpu'
import type { GpuReason } from '../gpu-backend'

/** One thing for the lane to do, in the order the engine asked for it. */
export type Op =
  /**
   * A frame of one glass: drawn, and copied onto its canvas at x, y (the canvas is bufW × bufH px; `wipe`: all of it is cleared first).
   * `named`: the packet names its uniforms (and gives their sizes); otherwise they are the ones this glass's last frame named.
   */
  /** (Graphisual fork) `hold`: drawn off the screen, and shown on its canvas when the page says (`present`). */
  | { o: 'draw'; surface: number; bufW: number; bufH: number; x: number; y: number; wipe: boolean; named: boolean; hold?: boolean; packet: Packet<ImageBitmap> }
  /** A canvas is emptied. */
  | { o: 'clear'; surface: number }
  /** A glass is gone (its textures), a shared picture is no longer used, a canvas has left the page. */
  | { o: 'drop'; view: number }
  | { o: 'forget'; id: number }
  | { o: 'release'; surface: number }
  /** The graph's data, for the board drawn under pictures taken without it. */
  | { o: 'board'; board: BoardData }

export type ToLane =
  /** WebGPU is made ready (answered `preparing`, then `ready` or `failed`). */
  | { t: 'init'; debug: boolean }
  | { t: 'surface'; id: number; canvas: OffscreenCanvas }
  /** `seq`: the frame's number, answered with `ack` once it is drawn; 0 = nothing to answer. */
  | { t: 'frame'; seq: number; ops: Op[] }
  | { t: 'stats'; id: number }
  /** (Graphisual fork) The frames these canvases were last drawn ahead (`hold`) go on them, now. */
  | { t: 'present'; surfaces: number[] }
  /** Answered with `shown` once what has been drawn so far has gone to the screen. */
  | { t: 'shown'; id: number }
  /** (For the tests, `?glassdebug`.) The worker's WebGPU device is taken from it, as the GPU may. */
  | { t: 'lose' }
  /** The lane is ending: the worker lets go of its GPU (its WebGPU device) at once, then says `disposed`. */
  | { t: 'dispose' }
  /** The canvas controls' frames (controls/glass/lane-worker.ts). */
  | ControlsToLane

export type FromLane =
  /** The worker can draw, with WebGPU (and how long getting it ready took, ms). */
  | { t: 'ready'; renderer: 'webgpu'; ms?: number }
  /** The worker is getting WebGPU ready (its shaders): its first frame may take a while. */
  | { t: 'preparing' }
  /**
   * WebGPU's device was lost and a new one is drawing: everything the worker had (pictures, the
   * glass's uniforms) is gone, and is to be sent again (`recovered`: how often on this load).
   */
  | { t: 'reset'; recovered: number }
  /** WebGPU can no longer draw here (lost again, or failing): nothing more is drawn (not handled further: the glass takes its plain look). */
  | { t: 'gpu-failed'; why: GpuReason; detail?: string }
  /** The worker has let go of its GPU (`dispose`; `at`: when, on the shared clock): it can be ended. */
  | { t: 'disposed'; at: number }
  /** WebGPU cannot be had in this worker (`why`: no WebGPU, no adapter or device, its drawing not built). */
  | { t: 'failed'; why: string }
  | { t: 'ack'; seq: number }
  | { t: 'shown'; id: number }
  | { t: 'stats'; id: number; stats: Record<string, number> }
  | ControlsFromLane

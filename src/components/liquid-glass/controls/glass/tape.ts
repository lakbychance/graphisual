// (Graphisual fork) A control's layers, painted in the glass's lane. A control paints its two
// layers with Canvas2D calls (`draw` in its spec: a track, a fill, a mark). Where the glass has a
// lane those calls are written down on the page (`recorder`), not painted, and played on the
// worker's own canvas (`play`): the painting, the upload and the draw are then all off the page's
// thread, and the control's own code is as the kit has it.
//
// A tape is one flat row: a call as its name, how many arguments, the arguments; a property set
// as '=' + its name, the value. What a worker cannot be sent (a Path2D, a gradient, an image) and
// what answers (`measureText`) cannot be taped: the three controls here use neither.

export type Tape = unknown[]

/** A stand-in for a layer's 2D context: what is called and set on it goes on the tape, in order. */
export function recorder() {
  let tape: Tape = []
  const calls = new Map<string, (...args: unknown[]) => void>()
  const set: Record<string, unknown> = {}
  const ctx = new Proxy(set, {
    get(_, name: string) {
      if (name in set) return set[name]
      let call = calls.get(name)
      if (!call) {
        call = (...args) => {
          tape.push(name, args.length)
          for (const arg of args) tape.push(arg)
        }
        calls.set(name, call)
      }
      return call
    },
    set(_, name: string, value) {
      set[name] = value
      tape.push('=' + name, value)
      return true
    },
  }) as unknown as CanvasRenderingContext2D
  return {
    ctx,
    /** The tape since the last one taken. */
    take() {
      const taken = tape
      tape = []
      for (const name in set) delete set[name]
      return taken
    },
  }
}

/** Do two tapes paint the same? (An argument that is a list, a dash pattern, is read through.) */
export function sameTape(a: Tape | null, b: Tape) {
  if (!a || a.length !== b.length) return false
  for (let i = 0; i < a.length; i++) {
    const x = a[i]
    const y = b[i]
    if (x === y) continue
    if (!Array.isArray(x) || !Array.isArray(y) || x.length !== y.length || x.some((v, k) => v !== y[k])) return false
  }
  return true
}

/** Plays a tape on a context. */
export function play(tape: Tape, ctx: OffscreenCanvasRenderingContext2D) {
  const target = ctx as unknown as Record<string, unknown>
  for (let i = 0; i < tape.length; ) {
    const name = tape[i++] as string
    if (name[0] === '=') target[name.slice(1)] = tape[i++]
    else {
      const n = tape[i++] as number
      const call = target[name]
      if (typeof call === 'function') call.apply(ctx, tape.slice(i, i + n))
      i += n
    }
  }
}

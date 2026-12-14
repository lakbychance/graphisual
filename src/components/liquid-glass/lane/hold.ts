// (Graphisual fork) Words wait for their glass. The engine works a frame out on the page and writes
// what lies on the glass as it goes, as the kit always has: a host's `translate` and `scale` (a
// pull, a press), the `--glass-*` properties that move, cut and fade a label or a list with its
// glass, the marks on a host (`data-glass-…`). In the lane the glass of that frame shows a moment
// later, once the worker has drawn it. So what a frame writes is held here, kept off the page and
// read back by the kit as if made, and applied when the lane says so (`applyHeld`: the worker has
// drawn the frame): what lies on the glass never shows ahead of it.
//
// The kit's code is not changed for this: it writes to `element.style` and `element.dataset` as
// before. The elements it writes on in a frame answer with a stand-in for each (`holdOn`): a
// glass's host and canvas, and what the kit takes from a host to write on (`holdAround`: its list,
// its droplets). Nothing else on the page is touched, and no style is worked out for this.

/** A held write: called, it goes on the page (unless written again since). */
type Entry = () => void
/** One frame's held writes, in the order they were made. */
export type Held = Entry[]

let holding = false
let frame: Held = []
/** What is held for each style (by CSS name) and each element's data (by key), until it is applied: the kit reads these back. */
const styles = new WeakMap<CSSStyleDeclaration, Map<string, { value: string; entry: Entry }>>()
const marks = new WeakMap<HTMLElement, Map<string, { value: string | undefined; entry: Entry }>>()

/** A style's CSS name, from the name script gives it (`transformOrigin`); kept, as the same few are asked on every frame. */
const kebabs = new Map<string, string>()
const kebab = (name: string) => {
  let out = kebabs.get(name)
  if (out === undefined) kebabs.set(name, (out = name.startsWith('--') ? name : name.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)))
  return out
}
/** The properties that move what lies on the glass. */
const moves = (name: string) => name === 'translate' || name === 'scale' || name === 'transform' || name.startsWith('--glass-')

const setNow = (style: CSSStyleDeclaration, name: string, value: string) => {
  if (value === '') style.removeProperty(name)
  else style.setProperty(name, value)
}

/**
 * A style write (`style`: the element's own, not its stand-in; `name`: the CSS name): held while a
 * frame is worked out, if it moves what lies on the glass. `always`: the lane's own write on a
 * canvas, held whatever it is. `now`: on the page at once, whatever it is (and what was held for it dropped).
 */
export function writeStyle(style: CSSStyleDeclaration, name: string, value: string, always = false, now = false) {
  let held = styles.get(style)
  if (holding && !now && (always || moves(name))) {
    if (!held) styles.set(style, (held = new Map()))
    const waiting = held
    const entry: Entry = () => {
      // (Unless it was written again since.)
      if (waiting.get(name)?.entry !== entry) return
      waiting.delete(name)
      setNow(style, name, value)
    }
    held.set(name, { value, entry })
    frame.push(entry)
    return
  }
  held?.delete(name)
  setNow(style, name, value)
}
/** A style as the kit reads it back: what is held for it, else what the page has. */
export function readStyle(style: CSSStyleDeclaration, name: string): string {
  const held = styles.get(style)?.get(name)
  return held ? held.value : style.getPropertyValue(name)
}

const held = new WeakSet<Element>()
/** The elements that have a stand-in, and the hosts that hand theirs out (`holdAround`): taken off again by `dropHolds`. */
let stood: WeakRef<HTMLElement>[] = []
let around: WeakRef<HTMLElement>[] = []
const noted = (list: WeakRef<HTMLElement>[], el: HTMLElement) => {
  // (Those that have left the page since are let go of now and then.)
  const out = list.length >= 256 ? list.filter((ref) => ref.deref()?.isConnected) : list
  out.push(new WeakRef(el))
  return out
}
/**
 * The glass is gone from the page (the kit's engine is shut down): every element is given its own
 * `style`, `dataset`, `querySelector` and `children` back.
 */
export function dropHolds() {
  type Own = { style?: unknown; dataset?: unknown; querySelector?: unknown; children?: unknown }
  for (const ref of stood) {
    const el = ref.deref()
    if (!el) continue
    delete (el as Own).style
    delete (el as Own).dataset
    held.delete(el)
  }
  for (const ref of around) {
    const host = ref.deref() as Own | undefined
    if (!host) continue
    delete host.querySelector
    delete host.children
  }
  stood = []
  around = []
}
/**
 * Stands in for an element's `style` and `dataset`: what the kit writes there while a frame is
 * worked out is held (the properties that move it, and its `data-glass-…` marks), everything else
 * goes straight through. `own`: a canvas's own handling of what the kit writes on it (see lane.ts).
 */
export function holdOn(el: HTMLElement, own?: { set: (name: string, value: string) => boolean; get: (name: string) => string | undefined }) {
  if (held.has(el)) return
  held.add(el)
  stood = noted(stood, el)
  const style = el.style
  const data = el.dataset
  const put = (name: string, value: string) => {
    if (own?.set(name, value)) return
    if (moves(name)) writeStyle(style, name, value)
    else setNow(style, name, value)
  }
  const got = (name: string) => own?.get(name) ?? (moves(name) ? readStyle(style, name) : style.getPropertyValue(name))
  const proxy = new Proxy(style, {
    get: (_, prop) => {
      if (typeof prop !== 'string') return Reflect.get(style, prop)
      if (prop === 'setProperty')
        return (name: string, value: string | null, priority?: string) => {
          if (priority && !moves(name)) style.setProperty(name, value, priority)
          else put(name, value ?? '')
        }
      if (prop === 'removeProperty')
        return (name: string) => {
          const was = got(name)
          put(name, '')
          return was
        }
      if (prop === 'getPropertyValue') return got
      const name = kebab(prop)
      const mine = own?.get(name)
      if (mine !== undefined) return mine
      if (moves(name)) return readStyle(style, name)
      const value = Reflect.get(style, prop)
      return typeof value === 'function' ? value.bind(style) : value
    },
    set: (_, prop, value) => {
      if (typeof prop !== 'string') return Reflect.set(style, prop, value)
      const name = kebab(prop)
      const text = value === null || value === undefined ? '' : String(value)
      if (own?.set(name, text)) return true
      if (moves(name)) writeStyle(style, name, text)
      else Reflect.set(style, prop, value)
      return true
    },
  })
  Object.defineProperty(el, 'style', { configurable: true, get: () => proxy, set: (value) => void (style.cssText = String(value)) })

  const set = (key: string, value: string | undefined) => {
    if (value === undefined) delete data[key]
    else data[key] = value
  }
  const mark = (key: string, value: string | undefined) => {
    let waiting = marks.get(el)
    // (Not `glassReady`: the kit lifts it off a host for a moment to read the host's own fill, and puts it back.)
    if (holding && key.startsWith('glass') && key !== 'glassReady') {
      if (!waiting) marks.set(el, (waiting = new Map()))
      const mine = waiting
      const entry: Entry = () => {
        if (mine.get(key)?.entry !== entry) return
        mine.delete(key)
        set(key, value)
      }
      waiting.set(key, { value, entry })
      frame.push(entry)
      return
    }
    waiting?.delete(key)
    set(key, value)
  }
  const marked = (key: string) => {
    const waiting = marks.get(el)?.get(key)
    return waiting ? waiting.value : data[key]
  }
  const marksProxy = new Proxy(data, {
    get: (_, key) => (typeof key === 'string' ? marked(key) : Reflect.get(data, key)),
    has: (_, key) => (typeof key === 'string' ? marked(key) !== undefined : Reflect.has(data, key)),
    set: (_, key, value) => {
      if (typeof key === 'string') mark(key, String(value))
      return true
    },
    deleteProperty: (_, key) => {
      if (typeof key === 'string') mark(key, undefined)
      return true
    },
  })
  Object.defineProperty(el, 'dataset', { configurable: true, get: () => marksProxy })
}

const childrenOf = typeof Element === 'undefined' ? undefined : Object.getOwnPropertyDescriptor(Element.prototype, 'children')?.get
/**
 * A glass's host, and the elements the kit takes from it to write on as its glass moves: the one
 * it asks the host for by selector (a popup's list), and the host's droplets (its
 * `data-glass-drop` children, each riding its own drop of glass).
 */
export function holdAround(host: HTMLElement) {
  if (held.has(host)) return
  holdOn(host)
  around = noted(around, host)
  const query = host.querySelector
  host.querySelector = function (this: HTMLElement, selectors: string) {
    const found = query.call(this, selectors)
    if (found instanceof HTMLElement) holdOn(found)
    return found
  } as typeof host.querySelector
  if (!childrenOf) return
  Object.defineProperty(host, 'children', {
    configurable: true,
    get(this: HTMLElement) {
      const all = childrenOf.call(this) as HTMLCollection
      for (let i = 0; i < all.length; i++) {
        const child = all[i]
        if (child instanceof HTMLElement && !held.has(child) && child.hasAttribute('data-glass-drop')) holdOn(child)
      }
      return all
    },
  })
}

/** A frame is worked out from here… */
export function beginHold() {
  holding = true
}
/**
 * …to here. `shown`: the worker is to draw it, so what the frame wrote is returned, to apply once
 * its glass is drawn (`applyHeld`); otherwise it goes on the page now.
 */
export function endHold(shown: boolean): Held {
  holding = false
  const out = frame
  frame = []
  if (shown) return out
  applyHeld(out)
  return []
}
export function applyHeld(writes: Held) {
  for (const entry of writes) entry()
}

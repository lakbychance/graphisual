// (Graphisual fork) A popup that changes size while it is open (a menu that grows a row as a box is
// ticked, a tab that holds more, a pop-up that gains a button) keeps showing what it showed until its
// glass of the new size is drawn, then shows both at once.
//
// The page lays the popup out anew in the same frame as the change, but the worker draws its glass of
// the new size a frame or more later (on an iPhone several), or, where the page is slow, ahead of the
// page's own frame. So that frame of the glass is drawn ahead and kept off the screen (lane.ts:
// `holdGlassFrame`), and until it is drawn the page shows the popup as it was: what stayed is put
// back where it was, what came is hidden, what went is shown again where it was (it is no part of the
// page any more, and goes once the new glass shows), and the glass and its shadow stay where they
// were. On the page's next frame after the drawing is done, all of that goes and the new glass goes
// on its canvas: the change shows in one frame, glass and all.
//
// Where it was is read when a press or a key goes down in the popup, before anything it does changes
// the popup. A change with no press or key just before it (none of the popups' changes) is shown as
// it comes. Nothing is done while the popup opens or closes: the glass's own motion handles that.
import type { GlassSizeHold } from './lane'

/** What is read and written as a whole (a glass control's own parts are its own), and what is no part of the page's layout. */
const WHOLE = '[data-glass-host],[data-glass-control],svg'
/** How long a reading of where things lie stays good for the change it may come before, ms. */
const FRESH = 3000
/** The longest a page waits for its glass, ms (the lane gives a worker that does not answer no longer). */
const LONGEST = 400

/** How far (CSS px) past a side of the glass that does not move its cut leaves room (for the surface's shadow), and past one that does. */
const ROOM = 96
const EDGE = 1.5

type Box = { left: number; top: number; width: number; height: number }
const snap = (v: number) => {
  const k = window.devicePixelRatio || 1
  return Math.round(v * k) / k
}
const boxOf = (el: Element): Box => {
  const r = el.getBoundingClientRect()
  return { left: r.left, top: r.top, width: r.width, height: r.height }
}

/**
 * Watches `surface` (a popup's glass host) for as long as it is on the page. `list`: what lies on its
 * glass; `settled`: the popup is open and its glass at rest; `wake`: the glass is to work a frame out.
 * Call `measured` with the surface's size each time a frame of its glass measures it: it gives what
 * to hold that frame by (`holdGlassFrame`), if anything. `undo` stops it.
 */
export function watchSizeHold(surface: HTMLElement, list: () => HTMLElement | null, settled: () => boolean, wake: () => void) {
  /** The size its glass shows (border box, CSS px). */
  let shownW = 0
  let shownH = 0
  /** Where everything lay when a press or a key last went down (viewport, CSS px), and what has left the popup since. */
  let read: { at: number; host: Box; boxes: Map<Element, Box>; canvas: Box | null; shadow: Box | null } | null = null
  let gone: { node: HTMLElement; parent: Node }[] = []
  /** What is written while the page shows the popup as it was, to undo. */
  let undo: (() => void)[] | null = null
  /** Where the surface lay as it was held (it may be put on a pixel after; see `follow`), and how to put what is held back by how far it went. */
  let heldAt: Box | null = null
  let nudge: ((dx: number, dy: number) => void) | null = null
  /** The surface's size as it was (border box), while the page shows it so. */
  let was: Box | null = null
  /** A cut is written (see `cut`). */
  let isCut = false
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  /**
   * Where everything lay as the screen still shows it, from the change until the page's frame that
   * lets go of it: a press there is meant for what the screen shows (see `onPress`).
   */
  let screen: Map<Element, Box> | null = null
  /** A change is held or on its way to the screen (until `onScreen`). */
  let showing = false

  const canvasOf = () => surface.querySelector<HTMLElement>(':scope > canvas')
  const shadowOf = () => surface.querySelector<HTMLElement>(':scope > [data-glass-card-shadow]')
  const take = () => {
    // (Not while a change shows: what lies where is the screen's, kept in `screen`.)
    if (screen) return
    const el = list()
    if (!el || !settled()) return void (read = null)
    const boxes = new Map<Element, Box>()
    const walk = (parent: Element) => {
      boxes.set(parent, boxOf(parent))
      if (parent.matches(WHOLE)) return
      for (const child of parent.children) if (child.tagName !== 'CANVAS') walk(child)
    }
    walk(el)
    const canvas = canvasOf()
    const shadow = shadowOf()
    read = { at: performance.now(), host: boxOf(surface), boxes, canvas: canvas && boxOf(canvas), shadow: shadow && boxOf(shadow) }
    gone = []
  }
  const onDown = (ev: Event) => {
    if (ev.target instanceof Node && surface.contains(ev.target)) take()
  }
  surface.addEventListener('pointerdown', onDown, true)
  surface.addEventListener('keydown', onDown, true)
  // What leaves the popup after the reading (it is shown again where it was while the page waits),
  // and a change is worked out on the glass's next frame, not a frame later (when it is seen resized).
  const mo = new MutationObserver((records) => {
    if (!read) return
    screen = read.boxes
    for (const r of records) for (const node of r.removedNodes) if (node instanceof HTMLElement && read.boxes.has(node)) gone.push({ node, parent: r.target })
    wake()
  })
  const watchList = () => {
    const el = list()
    if (el) mo.observe(el, { childList: true, subtree: true })
  }
  watchList()

  const fresh = () => !!read && performance.now() - read.at < FRESH

  // A press in the popup while the screen shows it as it was (the page has changed, the screen has
  // yet to): meant for what the screen shows there. If the page has something else there, the press
  // goes nowhere, and a tap acts on the control the screen showed (as if it were tapped).
  const ACT = 'button,input,select,textarea,a[href],label,[role=button],[role=checkbox],[role=switch],[role=radio],[role=tab],[role=slider],[role=menuitem],[role=option]'
  const shownAt = (x: number, y: number) => {
    let hit: Element | null = null
    if (screen) for (const [node, b] of screen) if (x >= b.left && x < b.left + b.width && y >= b.top && y < b.top + b.height) hit = node
    return hit
  }
  /** The control a press on `node` acts on, if any (inside a glass control: its own). */
  const controlOf = (node: Element) => {
    const ctl = node.closest(ACT) ?? (node.matches(WHOLE) ? node.querySelector(ACT) : null)
    return ctl instanceof HTMLElement && surface.contains(ctl) ? ctl : null
  }
  /** Whether the screen showed `node` (or the glass control it lies in). */
  const wasShown = (node: Element) => {
    for (let e: Element | null = node; e && e !== surface; e = e.parentElement) if (screen?.has(e)) return e === node || e.matches(WHOLE)
    return false
  }
  let swallow = false
  let replay: HTMLElement | null = null
  let replaying = false
  const onPress = (ev: Event) => {
    if (replaying) return
    const target = ev.target
    if (ev.type === 'pointerdown') {
      swallow = false
      replay = null
      if (screen && target instanceof Element && surface.contains(target) && ev instanceof PointerEvent) {
        const shown = shownAt(ev.clientX, ev.clientY)
        const meant = shown && controlOf(shown)
        const real = controlOf(target)
        if (real !== meant || (real && !wasShown(real))) {
          swallow = true
          replay = meant && meant.isConnected && !meant.closest('[inert],[aria-hidden=true]') ? meant : null
        }
      }
    }
    if (!swallow) return
    ev.stopPropagation()
    if (ev.cancelable && ev.type !== 'touchstart') ev.preventDefault()
    // (The tap acts once it ends, on what the screen showed; what the browser makes of it after is
    // eaten: its click, or, where there is none, whatever comes in the next moments.)
    if (ev.type === 'click') swallow = false
    if (ev.type === 'pointerup' || ev.type === 'pointercancel') setTimeout(() => (swallow = false), 400)
    if (ev.type === 'pointerup') {
      const ctl = replay
      replay = null
      if (ctl?.isConnected) {
        replaying = true
        try {
          ctl.click()
        } finally {
          replaying = false
        }
      }
    }
  }
  const PRESS = ['pointerdown', 'pointerup', 'pointercancel', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'click'] as const
  for (const type of PRESS) window.addEventListener(type, onPress, true)
  /** The new glass is on the screen. */
  const onScreen = () => {
    showing = false
    uncut()
  }

  /**
   * Nothing of the surface shows past `box` (CSS px from the surface's border box) on the sides
   * where it differs from `other`, the box the glass has or is to have: a drawing of the other size
   * that reaches the screen a frame before or after the page's own is cut where the page shows the
   * surface's edge. The glass's corners there are kept round; elsewhere its shadow keeps its room.
   */
  const cut = (box: Box, other: Box, late = false) => {
    const at = { l: box.left > other.left + 0.5, t: box.top > other.top + 0.5, r: box.left + box.width < other.left + other.width - 0.5, b: box.top + box.height < other.top + other.height - 0.5 }
    // (A hair past the edge, where the glass's rim lies.)
    // (`late`: the old glass, bigger, cut to the new size: it has no rim where it is cut, so the
    // surface draws one there, on the edge itself.)
    const edge = late ? 0 : EDGE
    const L = box.left - edge
    const T = box.top - edge
    const R = box.left + box.width + edge
    const B = box.top + box.height + edge
    const r = Math.min((parseFloat(getComputedStyle(surface).borderTopLeftRadius) || 0) + edge, (R - L) / 2, (B - T) / 2)
    if (!at.l && !at.t && !at.r && !at.b) return uncut()
    const n = (v: number) => +v.toFixed(2)
    // The box with round corners, and a band of room along each side that does not move (all
    // clockwise: together they are one shape), stopping short of a round corner at a side that does.
    const rect = (x0: number, y0: number, x1: number, y1: number) => (x1 > x0 && y1 > y0 ? `M${n(x0)} ${n(y0)}H${n(x1)}V${n(y1)}H${n(x0)}Z` : '')
    const parts = [`M${n(L + r)} ${n(T)}H${n(R - r)}A${n(r)} ${n(r)} 0 0 1 ${n(R)} ${n(T + r)}V${n(B - r)}A${n(r)} ${n(r)} 0 0 1 ${n(R - r)} ${n(B)}H${n(L + r)}A${n(r)} ${n(r)} 0 0 1 ${n(L)} ${n(B - r)}V${n(T + r)}A${n(r)} ${n(r)} 0 0 1 ${n(L + r)} ${n(T)}Z`]
    const y0 = at.t ? T + r : T - ROOM
    const y1 = at.b ? B - r : B + ROOM
    const x0 = at.l ? L + r : L - ROOM
    const x1 = at.r ? R - r : R + ROOM
    if (!at.l) parts.push(rect(L - ROOM, y0, L, y1))
    if (!at.r) parts.push(rect(R, y0, R + ROOM, y1))
    if (!at.t) parts.push(rect(x0, T - ROOM, x1, T))
    if (!at.b) parts.push(rect(x0, B, x1, B + ROOM))
    // (The surface's `clip-path`, through a property of the kit's own that its observer of the surface's style lets pass.)
    surface.style.setProperty('--glass-cut', `path(nonzero, "${parts.join(' ')}")`)
    if (late) {
      surface.style.setProperty('--glass-cut-rim', [at.t, at.r, at.b, at.l].map((side) => (side ? '1px' : '0')).join(' '))
      surface.style.setProperty('--glass-cut-rim-on', 'solid')
    } else noRim()
    isCut = true
  }
  /** (A rim drawn by the surface takes a layer of its own: only from the frame that holds a glass that shrinks, until its new glass shows.) */
  const noRim = () => {
    surface.style.removeProperty('--glass-cut-rim')
    surface.style.removeProperty('--glass-cut-rim-on')
  }
  const uncut = () => {
    noRim()
    if (!isCut) return
    surface.style.removeProperty('--glass-cut')
    isCut = false
  }

  /** The page shows the popup as it was at the reading. */
  const apply = () => {
    if (undo || stopped || !read) return
    const el = list()
    if (!el) return
    const { boxes } = read
    const done: (() => void)[] = []
    undo = done
    // Read first, then write: where each thing lies now, and how far it is to go back (less what
    // its parent's move already carries it).
    const moves: [HTMLElement | SVGElement, number, number][] = []
    const hide: (HTMLElement | SVGElement)[] = []
    const visit = (node: Element, px: number, py: number) => {
      if (!(node instanceof HTMLElement || node instanceof SVGElement)) return
      const was = boxes.get(node)
      const now = node.getBoundingClientRect()
      // (Nothing that takes no room: a closed tooltip, a hidden input.)
      if (now.width * now.height < 1 && (!was || was.width * was.height < 1)) return
      if (!was) {
        hide.push(node)
        return
      }
      // (By whole device px between the pixels it lay on and lies on: it is drawn as it was, not a px aside.)
      const dx = snap(was.left) - snap(now.left)
      const dy = snap(was.top) - snap(now.top)
      let ax = px
      let ay = py
      if (Math.abs(dx - px) > 0.5 || Math.abs(dy - py) > 0.5) {
        moves.push([node, dx - px, dy - py])
        ax = dx
        ay = dy
      }
      if (node.matches(WHOLE)) return
      for (const child of node.children) if (child.tagName !== 'CANVAS') visit(child, ax, ay)
    }
    visit(el, 0, 0)
    const transforms = moves.map(([node]) => getComputedStyle(node).transform)
    // (Not what a glass control lost from its own parts. The popup itself may lie inside a bar's glass.)
    const whole = (node: Element) => {
      const w = node.closest(WHOLE)
      return !!w && el.contains(w)
    }
    const lost = gone.filter(({ node, parent }) => !node.isConnected && parent instanceof HTMLElement && parent.isConnected && el.contains(parent) && !whole(parent))
    gone = []
    const canvas = canvasOf()
    const shadow = shadowOf()
    const canvasNow = canvas && read.canvas && boxOf(canvas)
    const canvasZoom = canvas ? parseFloat(getComputedStyle(canvas).zoom) || 1 : 1
    const shadowNow = shadow && read.shadow && boxOf(shadow)
    const hostNow = boxOf(surface)
    // The surface's box as it was, from its border box as it is now.
    was = { left: read.host.left - hostNow.left, top: read.host.top - hostNow.top, width: read.host.width, height: read.host.height }

    const keep = (node: HTMLElement | SVGElement, name: string) => {
      const value = node.style.getPropertyValue(name)
      const priority = node.style.getPropertyPriority(name)
      done.push(() => (value ? node.style.setProperty(name, value, priority) : node.style.removeProperty(name)))
    }
    moves.forEach(([node, dx, dy], i) => {
      keep(node, 'transform')
      const own = transforms[i] && transforms[i] !== 'none' ? ` ${transforms[i]}` : ''
      node.style.setProperty('transform', `translate(${+dx.toFixed(3)}px, ${+dy.toFixed(3)}px)${own}`, 'important')
    })
    for (const node of hide) {
      keep(node, 'visibility')
      node.style.setProperty('visibility', 'hidden', 'important')
    }
    // What went, where it was: on the surface itself, out of the flow (back in its old place it would
    // change how what stayed is laid out), with the type its old place gave it.
    const inherited = lost.map(({ parent }) => {
      const cs = getComputedStyle(parent as Element)
      return `color:${cs.color};font:${cs.font};letter-spacing:${cs.letterSpacing};text-align:${cs.textAlign}`
    })
    lost.forEach(({ node }, i) => {
      const was = boxes.get(node)!
      node.inert = true
      node.setAttribute('aria-hidden', 'true')
      node.style.cssText += `;${inherited[i]};position:absolute!important;left:0!important;top:0!important;margin:0!important;box-sizing:border-box!important;width:${was.width}px!important;height:${was.height}px!important;pointer-events:none!important;transform:none!important`
      surface.insertBefore(node, el.parentElement === surface ? el : null)
      const now = node.getBoundingClientRect()
      node.style.setProperty('transform', `translate(${snap(was.left) - snap(now.left)}px, ${snap(was.top) - snap(now.top)}px)`, 'important')
      done.push(() => node.remove())
    })
    // The glass already drawn stays where it was (its canvas is placed from the surface's edge, which may have moved).
    let canvasX = 0
    let canvasY = 0
    if (canvas && canvasNow && read.canvas) {
      canvasX = read.canvas.left - canvasNow.left
      canvasY = read.canvas.top - canvasNow.top
      if (Math.abs(canvasX) > 0.25 || Math.abs(canvasY) > 0.25) {
        keep(canvas, 'translate')
        canvas.style.setProperty('translate', `${(canvasX / canvasZoom).toFixed(3)}px ${(canvasY / canvasZoom).toFixed(3)}px`)
      }
    }
    // And the surface's shadow, which goes with its box.
    let shadowAt: ((dx: number, dy: number) => string) | null = null
    if (shadow && shadowNow && read.shadow && shadowNow.width > 0 && shadowNow.height > 0) {
      const was = read.shadow
      if (Math.abs(was.left - shadowNow.left) > 0.25 || Math.abs(was.top - shadowNow.top) > 0.25 || Math.abs(was.width - shadowNow.width) > 0.25 || Math.abs(was.height - shadowNow.height) > 0.25) {
        keep(shadow, 'transform')
        keep(shadow, 'transform-origin')
        shadow.style.setProperty('transform-origin', '0 0')
        const scale = `scale(${(was.width / shadowNow.width).toFixed(4)}, ${(was.height / shadowNow.height).toFixed(4)})`
        shadowAt = (dx, dy) => `translate(${(was.left - shadowNow.left + dx).toFixed(2)}px, ${(was.top - shadowNow.top + dy).toFixed(2)}px) ${scale}`
        shadow.style.setProperty('transform', shadowAt(0, 0))
      }
    }
    // A glass of the new size that shows before the page lets go is cut to the old size.
    const size = { left: 0, top: 0, width: hostNow.width, height: hostNow.height }
    cut(was, size)
    if (was.width > size.width + 0.5 || was.height > size.height + 0.5) surface.style.setProperty('--glass-cut-rim-on', 'solid')
    heldAt = hostNow
    // The surface put elsewhere since (by a hair): everything held goes back by as much.
    const wasAt = was
    let kept = false
    nudge = (dx, dy) => {
      if (!kept) {
        kept = true
        keep(el, 'translate')
        if (canvas && !(Math.abs(canvasX) > 0.25 || Math.abs(canvasY) > 0.25)) keep(canvas, 'translate')
      }
      el.style.setProperty('translate', `${dx}px ${dy}px`)
      for (const { node } of lost) node.style.setProperty('translate', `${dx}px ${dy}px`)
      if (canvas) canvas.style.setProperty('translate', `${((canvasX + dx) / canvasZoom).toFixed(3)}px ${((canvasY + dy) / canvasZoom).toFixed(3)}px`)
      if (shadow && shadowAt) shadow.style.setProperty('transform', shadowAt(dx, dy))
      was = { ...wasAt, left: wasAt.left + dx, top: wasAt.top + dy }
      cut(was, size)
    }
    follow.observe(surface, { attributeFilter: ['style'] })
    if (surface.parentElement) follow.observe(surface.parentElement, { attributeFilter: ['style'] })
    // (Never for long: a frame that is never shown lets the page go on.)
    clearTimeout(timer)
    timer = setTimeout(() => {
      release()
      uncut()
      screen = null
      showing = false
    }, LONGEST)
  }
  /** The page shows the popup as it is: the glass as it was, until the new one shows (`shown`), is cut to it. */
  const release = () => {
    clearTimeout(timer)
    // (The page's frame that lets go is on the screen by the next.)
    const seen = screen
    if (seen)
      requestAnimationFrame(() => {
        if (screen === seen) screen = null
      })
    follow.disconnect()
    const done = undo
    undo = null
    nudge = null
    if (done) for (let i = done.length - 1; i >= 0; i--) done[i]()
    read = null
    heldAt = null
    const old = was
    was = null
    if (old && !stopped) cut({ left: 0, top: 0, width: surface.offsetWidth, height: surface.offsetHeight }, old, true)
    else uncut()
  }

  // The surface put elsewhere after it was held (its menu put on the side it stands on, on a whole
  // pixel): what it holds goes with it, so it is put back by as much (the observer answers before
  // the page is shown).
  const follow = new MutationObserver(() => {
    if (!undo || !heldAt) return
    const now = boxOf(surface)
    if (Math.abs(now.left - heldAt.left) < 0.01 && Math.abs(now.top - heldAt.top) < 0.01) return
    nudge?.(snap(heldAt.left) - snap(now.left), snap(heldAt.top) - snap(now.top))
  })

  // A size seen before the glass works its frame out (the observer answers after the layout, before
  // the page is shown): the page shows the popup as it was from this very frame.
  const ro = new ResizeObserver(([entry]) => {
    const box = entry.borderBoxSize?.[0]
    const w = box ? box.inlineSize : surface.offsetWidth
    const h = box ? box.blockSize : surface.offsetHeight
    if (shownW === 0 && shownH === 0) return
    if ((Math.abs(w - shownW) > 0.5 || Math.abs(h - shownH) > 0.5) && settled() && fresh()) apply()
  })
  ro.observe(surface)

  return {
    /**
     * A frame of the glass measured the surface at this size: what to hold that frame by, where it has
     * changed while the popup rests (else null). `held`: whether the lane took it.
     */
    measured: (width: number, height: number): GlassSizeHold | null => {
      const changed = Math.abs(width - shownW) > 0.5 || Math.abs(height - shownH) > 0.5
      const first = shownW === 0 && shownH === 0
      const grows = width > shownW + 0.5 || height > shownH + 0.5
      if (!changed) {
        // (A change that left the size as it was shows as it comes.)
        if (!showing) screen = null
        return null
      }
      shownW = width
      shownH = height
      watchList()
      if (first || !settled() || (!fresh() && !undo)) {
        release()
        read = null
        screen = null
        return null
      }
      showing = true
      return { apply, release, shown: onScreen, grows }
    },
    /** The lane would not hold the frame: the page shows the popup as it is. */
    notHeld: () => {
      release()
      uncut()
      screen = null
      showing = false
    },
    undo: () => {
      stopped = true
      surface.removeEventListener('pointerdown', onDown, true)
      surface.removeEventListener('keydown', onDown, true)
      mo.disconnect()
      ro.disconnect()
      for (const type of PRESS) window.removeEventListener(type, onPress, true)
      release()
      uncut()
      screen = null
      showing = false
    },
  }
}

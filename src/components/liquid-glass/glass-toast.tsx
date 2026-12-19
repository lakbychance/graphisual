'use client'

// GlassToast — news that arrives on the page. The page leans in towards the place the toast
// is about to stand, the toast comes up out of it, and a ripple runs out as the page lets go
// (glass-gather.ts). Toasts pile up behind the newest one. Press the pile and it opens into a
// list under a header of two glass buttons: one shows less (the list folds back into the pile),
// one clears it. Each toast is swiped away, closed from its corner, or leaves by itself.
//
//   <GlassToaster />                                   // once, near the root of your app
//
//   toast('Event created')                             // from anywhere
//   toast.success('Changes saved', { description: 'Friday at 10:00' })
//   toast('Message archived', { action: { label: 'Undo', onAction: restore } })
//   toast.promise(save(), { loading: 'Saving…', success: 'Saved', error: 'Could not save' })
//
// A toast shows its type's icon, its title, its description, its action and a close button in
// its corner. For a toast of your own (an avatar, a second line), render it yourself:
//
//   <GlassToaster>
//     {(item) => (
//       <GlassToast icon={<Avatar user={item.data} />}>
//         <GlassToastTitle />
//         <GlassToastDescription />
//         <GlassToastAction />
//       </GlassToast>
//     )}
//   </GlassToaster>
//
// `side` and `align` place the stack (top end by default), `maxVisible` is how many show at once,
// `title` names the open list, `labels` puts its buttons' words in the page's language, `expanded`
// keeps it a list, and `gather={false}` leaves the page still as a toast arrives. `createToaster()` makes a second
// queue for a second `<GlassToaster toaster={…}>`.
// UI SDK owns the behaviour (the queue and its timers, the top layer, the stack's measures, the
// swipe, F6 and Escape, the announcements); the kit's engine owns the material: the glass of
// every surface that opens over the page. Needs @ui-sdk/core and @ui-sdk/react.
// Without WebGL2 it is a plain frosted panel and the page stays still.
// COPY VERBATIM. MIT — https://github.com/bilalgursen/liquid-glass
// Graphisual fork of bd3f621 (each change is marked "(Graphisual fork)"; no constant changed):
// the page stays still as a toast arrives (owner's decision, 2026-12-12), so the page's lean
// (glass-gather.ts, a WebGL context of its own) is not brought along: `gather` is always off, and
// what it read from that file stands here as the little it needs (`canGather`, `GATHER`, `gatherPage`).
// The corner's close button is named (`data-glass-toast-close`) for the page's 44 px touch area, and the
// stack can keep a distance of its own from its side's edge (`sideOffset`), clear of a bar there (2026-12-18).

import { Toast, ToastAction, ToastClose, ToastDescription, ToastRegion, ToastTitle, toast as pageToaster, type ToastData, type ToastItem, type ToastRegionProps } from '@ui-sdk/react/toast'
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentProps, type CSSProperties, type FocusEvent, type MouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

import { getGlassEngine } from './engine'
import { GlassButton } from './glass-button'
// (Graphisual fork) The page's lean is not vendored (see the header): it can never begin, so its time is never waited for.
const GATHER = { in: 0 }
const canGather = () => false
const gatherPage = (_at: { x: number; y: number }, _how: { skip: (el: Element) => boolean; haze: number }) => {}
import { GLASS_REVEAL, GlassLayer, GlassReveal, type GlassOptics } from './glass-layer'

export { createToaster, toast } from '@ui-sdk/react/toast'
export type { ToastData as GlassToastData } from '@ui-sdk/react/toast'

export type GlassToasterProps = {
  /** Renders each toast, with `GlassToast` and its parts. Left out, every toast is a `GlassToast` with its icon, title, description, cancel button and action. */
  children?: (toast: ToastData<ReactNode>, item: ToastItem<ReactNode>) => ReactNode
  /** The page leans in towards a toast as it arrives, and ripples as it lets go (default `true`). `false` leaves the page still. */
  gather?: boolean
  /** How far the stack keeps from the edges of the screen, in px (default 16). */
  offset?: number
  /** (Graphisual fork) How far the stack keeps from the edge of its `side` (top or bottom), in px, where that differs from `offset` (a bar there to keep clear of). */
  sideOffset?: number
  /** A name for the list, shown at the start of its header while the stack is open (Notifications, an app's name). Left out, the header is its two buttons alone. */
  title?: ReactNode
  /** The words on the header's buttons, in the page's language (default `{ less: 'Show less', clear: 'Clear' }`). */
  labels?: { less?: string; clear?: string }
  /** The toasts' glass: how much tint covers the page (0–1, default 0.6: white on a light page, black on a dark one). */
  tint?: number
  /** The toasts' glass: how much the page is frosted, in px like CSS `blur()` (default 10.25). */
  blur?: number
  /** Fine-tuning of the toasts' glass, merged over their own. */
  optics?: GlassOptics
  /** Classes for the region: `w-[min(22.5rem,calc(100vw-2rem))]` by default. */
  className?: string
} & Pick<ToastRegionProps, 'toaster' | 'side' | 'align' | 'maxVisible' | 'expanded' | 'shortcut' | 'pendingAnnouncement' | 'container' | 'aria-label'>

export type GlassToastProps = {
  /** The toast's content: its parts, and anything of yours. Left out: the title, the description and the action. */
  children?: ReactNode
  /** What stands before the text, in place of the type's icon (an avatar, an app's mark). `null`: nothing. */
  icon?: ReactNode
  /** Classes for the toast: `rounded-[22px]` by default. */
  className?: string
} & Omit<ComponentProps<typeof Toast>, 'children' | 'className' | 'render' | 'style'>

/**
 * The toast's own glass: that of every surface that opens over the page (Dialog's pane,
 * GlassPopup's surfaces and the accordion have the same values). Card's saturation under a 60%
 * tint (white, or black on a dark page), a 10.25 px frost that lets 11% of the sharp page through
 * and is a little heavier at the rim, a bend that stays close to the edge, and a 0.3 px line:
 * black at 8% on light glass, white at 79% on dark. No light of its own: a toast is a surface.
 */
const TINT = 0.6
const BLUR = 10.25
const OPTICS: GlassOptics = {
  bendMode: 'radial',
  borderColor: '#000000',
  borderAlpha: 0.08,
  borderWidth: 0.3,
  frostMix: 0.89,
  frostEdge: 1.15,
  saturation: 1.5,
  refraction: 1,
  bendDepth: 0.7,
  bendCurve: 12,
  dispersion: 0,
  magnify: 0,
  light: 0,
  cursorLight: false,
  shadow: 0,
}
const DARK = { tintColor: '#000000', borderColor: '#ffffff', borderAlpha: 0.79 }
/**
 * The toasts travel over a page that stays where it is: back as a newer one arrives, apart as
 * the stack opens, aside under a swipe. Each takes its picture of that page this many px wider
 * than itself and reads from it while it moves, instead of picturing the page again on every
 * frame; one that goes further takes one more. A toast keeps its width (`fixedWidth`), so its
 * canvas ends 8 px past it: on a phone a toast stands 16 px from the edge of the screen, and
 * nothing of it may reach past that edge (iOS would count it into the width of the page).
 */
const SLACK = { x: 96, y: 240, fixedWidth: true }
/** The gap between the toasts of an open stack (px). (Closed, each toast behind the newest shows 10 px past the one before it and is 5% smaller: PLACE, below.) */
const GAP = 10
/** The header of an open list: how tall its row is, and the room it takes with the gap under it (px). */
const ROW = 44
const HEAD = ROW + 10
/**
 * The header's row has no glass to show: no tint, no line, no bend, no light and no shadow, and
 * no edge. It only frosts the page behind it, so the list's name reads over whatever the list
 * covers, and the frost has nowhere it begins: it reaches `x` px past the row on either side,
 * `top` px above it and `bottom` px below, and grows from nothing at that edge to `peak` of the
 * toasts' own blur `rampX` px in from the sides, `rampTop` px in from the top and `rampBottom`
 * px in from the bottom. It is `layers` layers of the page's own backdrop blur, each more
 * blurred than the one before it and begun a step further in, so the blur grows instead of a
 * blurred page fading in over a sharp one. Each blurs what the ones before it left, so in the
 * middle they add up to that blur (the square root of the sum of their squares). The least
 * blurred stays near 2 px: WebKit draws a blur of under two device px badly. The stack stands
 * 16 px from the edges of the screen, nearer than `x`: the frost is cut where the screen ends
 * (iOS would count what reaches past the edge into the width of the page), and its masks keep the
 * places they have uncut (`cut`). With no `rampBottom` it ends under the first toast. Read as the
 * header renders, so /toast-lab can tune it.
 */
export const HAZE = { x: 40, top: 50, bottom: 40, rampX: 143, rampTop: 120, rampBottom: 0, layers: 4, peak: 2 }
/** HAZE's layers for the toasts' blur of `blur` px, cut by `cut` px at the sides: how blurred each is, and its mask. */
function hazeLayers(blur: number, cut: { left: number; right: number }) {
  const n = Math.max(1, Math.round(HAZE.layers))
  // (1² + 2² + … + n²: layer k is k times as blurred as the first.)
  const squares = (n * (n + 1) * (2 * n + 1)) / 6
  const most = Math.max(0, blur * HAZE.peak)
  return Array.from({ length: n }, (_, i) => {
    // From nothing at the edge to whole a step further in, on each side of an axis.
    const at = (length: number, step: number, less = 0) => `${((Math.max(0, length) * step) / n - less).toFixed(1)}px`
    const across = `linear-gradient(to right, transparent ${at(HAZE.rampX, i, cut.left)}, #000 ${at(HAZE.rampX, i + 1, cut.left)}, #000 calc(100% - ${at(HAZE.rampX, i + 1, cut.right)}), transparent calc(100% - ${at(HAZE.rampX, i, cut.right)}))`
    const down = `linear-gradient(to bottom, transparent ${at(HAZE.rampTop, i)}, #000 ${at(HAZE.rampTop, i + 1)}, #000 calc(100% - ${at(HAZE.rampBottom, i + 1)}), transparent calc(100% - ${at(HAZE.rampBottom, i)}))`
    return { blur: `blur(${((most * (i + 1)) / Math.sqrt(squares)).toFixed(2)}px)`, mask: `${across}, ${down}` }
  })
}
/**
 * A toast comes up once the page has leant in half way: `wait` is that share of the lean's time
 * (GATHER.in). It then grows from `from` of its size on a spring, a little past its size and
 * settled, while it fades up; the page lets go under it as it lands. The spring is the one
 * Dialog's pane rises on: mass 1, stiffness 256, damping 19.2 (omega 16, zeta 0.6). The page
 * softens around the place it leans in towards in a ring of blur `haze` px wide, wider for a
 * toast than for anything else that leans the page (GATHER.haze in glass-gather.ts, which Sweep
 * keeps). Read as each toast arrives, so /toast-lab can tune them.
 */
export const ARRIVE = { wait: 0.5, from: 0.8, mass: 1, stiffness: 256, damping: 19.2, haze: 40 }
/**
 * A toast goes where it stands, as a notification does when its cross is pressed: within `time`
 * seconds what it says blurs away (to `blur` px, a fifth of that on the very first frame), and
 * the glass fades as it grows to `scale` of its size, so the page shows sharp through it before
 * it has gone. The cross in its corner is gone on that first frame. Closed from its corner or
 * with a button, left by itself or cleared with the list, every toast goes this way; one that is
 * swiped away does too, on its way off to the side. Read as each toast arrives, so /toast-lab
 * can tune them.
 */
export const LEAVE = { time: 0.15, blur: 10, scale: 1.03 }
/** How long after a toast is shown the page begins to lean in for it (ms): by then a toast that was only passing through has gone. */
const LEAD = 48

/**
 * A spring from 0 to 1 as a CSS `linear()` easing and the time it is sampled over (s): until it
 * is within a five-hundredth of its rest, in 24 steps. CSS runs it, so the toast needs no frame
 * of script to arrive.
 */
function springEasing({ mass, stiffness, damping }: { mass: number; stiffness: number; damping: number }) {
  const omega = Math.sqrt(Math.max(1, stiffness) / Math.max(0.05, mass))
  const zeta = Math.max(0.05, damping / (2 * Math.sqrt(Math.max(1, stiffness) * Math.max(0.05, mass))))
  const time = Math.min(3, Math.max(0.15, Math.log(500) / (Math.min(zeta, 1) * omega)))
  const at = (t: number) => {
    if (zeta < 1) {
      const wd = omega * Math.sqrt(1 - zeta * zeta)
      return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t))
    }
    // Critically damped (heavier damping is drawn as this: it only arrives later).
    return 1 - Math.exp(-omega * t) * (1 + omega * t)
  }
  const steps = 24
  const points = Array.from({ length: steps + 1 }, (_, i) => (i === steps ? 1 : Number(at((time * i) / steps).toFixed(3))))
  return { time, easing: `linear(${points.join(',')})` }
}

// The look before the glass draws (first paint, and the permanent look without WebGL2).
// Text follows the glass's own tone once it draws, so it reads on any backdrop.
const FALLBACK =
  'border border-black/8 bg-white/(--glass-toast-tint) text-neutral-900 backdrop-blur-(--glass-toast-blur) backdrop-saturate-150 dark:border-white/8 dark:bg-black/(--glass-toast-tint) dark:text-white data-[glass-tone=dark]:text-white data-[glass-tone=light]:text-neutral-900'
/**
 * A toast's place in the stack, from what UI SDK measures (`--toast-index`, `--toast-offset`,
 * `--toast-height`, `--toast-front-height`, and the region's `--toast-count` and
 * `--toast-stack-height`). Closed, the toasts behind the newest are as tall as it, a little
 * smaller each, and show 10 px under it; open, each stands under the ones before it, below the
 * list's header. The stack looks the same on both sides of the screen, the newest on top and the
 * rest under it: at the top it hangs from its place (FROM_TOP), at the bottom it stands on it
 * (FROM_BOTTOM), so the newest is lifted by whatever is under it. Which of the two it
 * is, pile or list, is one number the toaster writes (`--glass-toast-open`, 0 or 1): every measure here is
 * mixed by it, so the stack opens and closes as one transition. A swipe moves a toast by
 * `--toast-swipe-x` / `-y`, with no transition. It leaves the way it was swiped, or goes where
 * it stands (LEAVE, above): a little larger than the size its place in the stack gives it.
 * A toast on its way out keeps the place it had (`--glass-toast-index`, `--glass-toast-offset`,
 * `--glass-toast-count` and `--glass-toast-stack`, written by GlassToast as it begins to leave): UI SDK lays out only the toasts that stay, and
 * one dismissed along with those in front of it is handed the front's place as it goes.
 */
// (One literal: Tailwind reads class names from the source as they are written.)
const PLACE =
  'absolute inset-x-0 origin-bottom z-[calc(100-var(--glass-toast-index,var(--toast-index)))] h-[calc(var(--glass-toast-open)*var(--toast-height)+(1-var(--glass-toast-open))*var(--toast-front-height))] data-[front]:h-(--toast-height) [translate:var(--toast-swipe-x,0px)_calc(var(--y)+var(--toast-swipe-y,0px))] [scale:calc(1-(1-var(--glass-toast-open))*var(--glass-toast-index,var(--toast-index))*0.05)]'
/** From the top of the region, downwards: by the toasts before it and the header (a list), or 10 px for each (a pile). */
const FROM_TOP =
  'top-0 [--y:calc(var(--glass-toast-open)*(var(--glass-toast-offset,var(--toast-offset))+var(--glass-toast-index,var(--toast-index))*var(--glass-toast-gap)+var(--glass-toast-head))+(1-var(--glass-toast-open))*var(--glass-toast-index,var(--toast-index))*10px)]'
/** From the bottom of the region, upwards: by the toasts after it (`--glass-toast-after` is how many), which is the stack less itself and those before it (a list), or 10 px for each (a pile). */
const FROM_BOTTOM =
  'bottom-0 [--glass-toast-after:max(0,var(--glass-toast-count,var(--toast-count))-1-var(--glass-toast-index,var(--toast-index)))] [--y:calc(-1*(var(--glass-toast-open)*(var(--glass-toast-stack,var(--toast-stack-height))-var(--glass-toast-offset,var(--toast-offset))-var(--toast-height,0px)+var(--glass-toast-after)*var(--glass-toast-gap))+(1-var(--glass-toast-open))*var(--glass-toast-after)*10px))]'
const MOTION =
  '[transition:translate_.45s_cubic-bezier(.22,1,.36,1),scale_.45s_cubic-bezier(.22,1,.36,1),height_.45s_cubic-bezier(.22,1,.36,1),opacity_.25s_ease-out] data-[arriving]:[transition:opacity_.2s_ease-out_var(--glass-toast-wait),scale_var(--glass-toast-time,.6s)_var(--glass-toast-spring,linear(0,0.094,0.303,0.54,0.752,0.914,1.02,1.076,1.094,1.089,1.07,1.048,1.027,1.011,1,0.993,0.991,0.991,0.993,0.995,1))_var(--glass-toast-wait),translate_.45s_cubic-bezier(.22,1,.36,1),height_.45s_cubic-bezier(.22,1,.36,1)] data-[starting-style]:opacity-0 data-[starting-style]:[transition:none] data-[starting-style]:data-[front]:[scale:var(--glass-toast-from,0.8)] data-[ending-style]:opacity-0 motion-safe:data-[ending-style]:[scale:calc((1-(1-var(--glass-toast-open))*var(--glass-toast-index,var(--toast-index))*0.05)*var(--glass-toast-leave-scale,1.03))] data-[ending-style]:[transition:opacity_var(--glass-toast-leave,.15s)_ease-out,scale_var(--glass-toast-leave,.15s)_ease-out,translate_.3s_cubic-bezier(.32,.72,0,1)] data-[ending-style]:data-[swipe-direction=left]:[translate:-110%_var(--y)] data-[ending-style]:data-[swipe-direction=right]:[translate:110%_var(--y)] data-[ending-style]:data-[swipe-direction=up]:[translate:0_calc(var(--y)-100%)] data-[ending-style]:data-[swipe-direction=down]:[translate:0_calc(var(--y)+100%)] data-[swiping]:[transition:none] motion-reduce:[transition-property:opacity]! motion-reduce:[transition-delay:0s]!'
/** The buttons on a toast: the action is a soft pill in the toast's own tone, the cancel plain text. */
const BUTTON =
  'inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-full px-3.5 text-[13px] font-semibold whitespace-nowrap outline-none transition-[background-color,scale,opacity] duration-150 select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF] active:scale-[0.97] motion-reduce:active:scale-100 data-[pending]:opacity-60'

type Glass = { tint: number; blur: number; optics: GlassOptics; side: 'top' | 'bottom'; gather: boolean; moved: (host: HTMLElement | null) => void; seen: (region: HTMLElement) => void }
const GlassContext = createContext<Glass | null>(null)

/**
 * The glass follows its host. A toast is moved by CSS (the stack's transitions, a swipe), so
 * nothing tells its glass: while any toast may be moving, every host is measured at the start of
 * the engine's frame, before the glass draws, and one that changed is told (`glass-measure`): it
 * is then drawn where it is on that same frame, from the picture it already has. A quarter of a
 * second after the last of them came to rest, the measuring stops.
 */
function useFollow() {
  const hosts = useRef(new Set<HTMLElement>())
  const placed = useRef(new WeakMap<HTMLElement, string>())
  const state = useRef({ running: false, still: 0, release: null as (() => void) | null })
  useEffect(() => () => state.current.release?.(), [])
  return (host: HTMLElement | null) => {
    if (host) hosts.current.add(host)
    const s = state.current
    s.still = 0
    if (s.running) return
    const engine = getGlassEngine()
    if (!engine) return
    s.running = true
    s.release = engine.drive((dt) => {
      let moved = false
      for (const el of hosts.current) {
        if (!el.isConnected) {
          hosts.current.delete(el)
          continue
        }
        const box = el.getBoundingClientRect()
        const at = `${box.left.toFixed(2)}|${box.top.toFixed(2)}|${box.width.toFixed(2)}|${box.height.toFixed(2)}`
        if (at === placed.current.get(el)) continue
        placed.current.set(el, at)
        el.dispatchEvent(new Event('glass-measure'))
        moved = true
      }
      s.still = moved ? 0 : s.still + dt
      s.running = s.still < 0.25
      return s.running
    })
  }
}

/**
 * One place on the screen has news at a time. Every toaster on the page stands here with its
 * queue and its place (`side` and `align`); when a toast arrives in one of them (a toast it has
 * not shown before, not one updated), those standing elsewhere with a queue of their own are
 * cleared, and their toasts leave as they always do (`dismiss()`, as the list's Clear button
 * has it). A stack in the same place, or one showing the same queue, is left alone.
 */
type Stand = { toaster: typeof pageToaster; place: string }
const stands = new Set<Stand>()
function useOneStand(toaster: typeof pageToaster, place: string) {
  useEffect(() => {
    const stand: Stand = { toaster, place }
    stands.add(stand)
    let seen = new Set(toaster.toasts().map((item) => item.id))
    const stop = toaster.subscribe(() => {
      const ids = toaster.toasts().map((item) => item.id)
      const arrived = ids.some((id) => !seen.has(id))
      seen = new Set(ids)
      if (!arrived) return
      for (const other of stands) {
        if (other.place !== place && other.toaster !== toaster && other.toaster.toasts().length) other.toaster.dismiss()
      }
    })
    return () => {
      stop()
      stands.delete(stand)
    }
  }, [toaster, place])
}

/**
 * The stack of toasts. Place it once, near the root of your app; `toast()` then shows a toast
 * from anywhere. It stands in the top layer, 16 px from the edges of the screen: at the end of the top
 * edge (the top right corner), or on the side and the end you give it.
 */
export function GlassToaster({ children, gather = true, offset = 16, sideOffset, title, labels, tint = TINT, blur = BLUR, optics, className = '', side = 'top', align = 'end', expanded = false, toaster, ...rest }: GlassToasterProps) {
  const moved = useFollow()
  useOneStand(toaster ?? pageToaster, `${side} ${align}`)
  // The stack is a pile until it is pressed, then a list until it is told to show less.
  const [listed, setListed] = useState(false)
  const [region, setRegion] = useState<HTMLElement | null>(null)
  // How many toasts there are, those on their way out included, and how many of them are staying.
  const [count, setCount] = useState(0)
  const [staying, setStaying] = useState(0)
  const open = expanded || (listed && count > 1)
  // What the stack measured while it had a header to show (two toasts or more that stay): the
  // header of a list at the bottom stands on the list, and stays up there while the list goes.
  const held = useRef({ stack: 0, count: 1 })
  // The list's own children, counted as they come, begin to leave and go.
  useEffect(() => {
    const list = region?.querySelector('[data-slot="toast-list"]')
    if (!region || !list) return
    const read = () => {
      const stay = list.querySelectorAll(':scope > :not([data-ending-style])').length
      setCount(list.children.length)
      setStaying(stay)
      const stack = parseFloat(region.style.getPropertyValue('--toast-stack-height'))
      if (stay > 1 && stack > 0 && Number(region.style.getPropertyValue('--toast-count')) === stay) held.current = { stack, count: stay }
    }
    read()
    const watch = new MutationObserver(read)
    watch.observe(list, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-ending-style'] })
    // (UI SDK writes the stack's measures on the region.)
    watch.observe(region, { attributes: true, attributeFilter: ['style'] })
    return () => watch.disconnect()
  }, [region])
  // A list of one is a toast: it closes by itself. Not before the others have gone, though: a
  // list that folded while its toasts were leaving threw them at the edge as they faded.
  useEffect(() => {
    if (count < 2) setListed(false)
  }, [count])
  // The header goes with the toasts it is about, and is kept for as long as it takes to fade.
  const [kept, setKept] = useState(false)
  useEffect(() => {
    if (count > 1) return setKept(true)
    const timer = window.setTimeout(() => setKept(false), 320)
    return () => clearTimeout(timer)
  }, [count])
  // Yours over the toast's own; a line colour or opacity of yours applies to dark glass too.
  const glass = useMemo<Glass>(
    () => ({
      tint,
      blur,
      side,
      gather,
      moved,
      seen: setRegion,
      optics: { ...OPTICS, ...optics, dark: { ...DARK, ...(optics?.borderColor ? { borderColor: optics.borderColor } : null), ...(optics?.borderAlpha !== undefined ? { borderAlpha: optics.borderAlpha } : null), ...optics?.dark } },
    }),
    // (`moved` does the same for as long as the toaster lives.)
    [tint, blur, side, gather, optics],
  )
  // A press on the pile opens it: on a toast, not on one of its buttons, and not at the end of a swipe.
  const down = useRef({ x: 0, y: 0 })
  const press = (event: MouseEvent<HTMLElement>) => {
    if (open || count < 2) return
    if ((event.target as Element).closest('button, a, input, textarea, select')) return
    if (Math.hypot(event.clientX - down.current.x, event.clientY - down.current.y) > 6) return
    setListed(true)
  }
  // So does the keyboard's focus coming into it (F6, Tab): the toasts behind the newest can then be reached.
  const focus = (event: FocusEvent<HTMLElement>) => {
    if (!open && count > 1 && event.target.matches(':focus-visible')) setListed(true)
  }
  const head = open && count > 1
  const headed = head && staying > 1
  // The header of a list at the bottom: above the list, a gap over its newest toast. It follows the
  // list as toasts come and go, and keeps the last place it had once there is no list to head.
  const lift =
    side === 'bottom'
      ? headed
        ? `calc(-1 * (var(--toast-stack-height, 0px) + (var(--toast-count, 1) - 1) * ${GAP}px + ${HEAD - ROW}px))`
        : `${-(held.current.stack + (held.current.count - 1) * GAP + HEAD - ROW)}px`
      : undefined
  // Where the region stands. Written here, not left to the stylesheet: it is a popover, and the
  // browser's own rule for one (`inset: 0; margin: auto`) would otherwise centre it.
  const edge = `${Math.max(0, offset)}px`
  const sideEdge = `${Math.max(0, sideOffset ?? offset)}px` // (Graphisual fork)
  const place: Record<string, string | number> = {
    inset: 'auto',
    [side]: side === 'top' ? `calc(env(safe-area-inset-top, 0px) + ${sideEdge})` : `calc(var(--keyboard-inset, 0px) + env(safe-area-inset-bottom, 0px) + ${sideEdge})`,
    ...(align === 'center' ? { left: '50%', translate: '-50% 0' } : align === 'start' ? { insetInlineStart: `calc(env(safe-area-inset-left, 0px) + ${edge})` } : { insetInlineEnd: `calc(env(safe-area-inset-right, 0px) + ${edge})` }),
    '--glass-toast-gap': `${GAP}px`,
    // A pile (0) or a list (1), the room the list's header takes, and whether the toasts behind the newest have their corner buttons.
    '--glass-toast-open': open ? 1 : 0,
    '--glass-toast-head': head ? `${HEAD}px` : '0px',
    '--glass-toast-behind': open ? 'visible' : 'hidden',
    // The look before the glass draws reads these (FALLBACK).
    '--glass-toast-tint': `${Math.min(1, Math.max(0, tint)) * 100}%`,
    '--glass-toast-blur': `${Math.max(0, blur)}px`,
  }
  return (
    <GlassContext.Provider value={glass}>
      <ToastRegion
        // No glass pictures the toasts: they stand over the page, and they move.
        data-glass-skip=""
        data-listed={open ? '' : undefined}
        toaster={toaster}
        side={side}
        align={align}
        expanded={open}
        style={place as CSSProperties}
        onPointerDown={(event: ReactPointerEvent<HTMLElement>) => (down.current = { x: event.clientX, y: event.clientY })}
        onClick={press}
        onFocus={focus}
        // (`contain: layout`: what reaches past the region, a toast as it lands a little larger than its size or one swiped off to the side, is paint and no part of the page's width. iOS would otherwise let the page be dragged sideways for as long as it does.)
        // (`interpolate-size: numeric-only`: UI SDK measures a toast by setting its height to `auto` for a moment and reading it. On a page that sets `interpolate-size: allow-keywords`, the toast's height transition would run towards `auto` from the height it has, and what is read is where it starts: a toast behind the newest, which is as tall as the newest in a pile, was measured as tall as the newest, and stood cut to that height in the open list.)
        className={`group/toaster m-0 h-(--toast-front-height) [contain:layout] [-webkit-tap-highlight-color:transparent] [interpolate-size:numeric-only] w-[min(22.5rem,calc(100vw-2rem))] overflow-visible border-0 bg-transparent p-0 text-inherit data-[listed]:h-[calc(var(--toast-stack-height)+(var(--toast-count)-1)*var(--glass-toast-gap)+var(--glass-toast-head))] ${className}`}
        {...rest}
      >
        {children ??
          ((item) => (
            <GlassToast>
              <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-0.5">
                <GlassToastTitle />
                <GlassToastDescription />
              </div>
              {item.cancel && <GlassToastClose action={item.cancel.onCancel}>{item.cancel.label}</GlassToastClose>}
              <GlassToastAction />
            </GlassToast>
          ))}
      </ToastRegion>
      {/* The list's header stands in the region itself, so the pointer on it is still on the stack: the toasts' timers wait. */}
      {region &&
        (count > 1 || kept) &&
        createPortal(
          <ToastHead
            shown={headed}
            side={side}
            lift={lift}
            title={title}
            less={expanded ? undefined : (labels?.less ?? 'Show less')}
            clear={labels?.clear ?? 'Clear'}
            moved={moved}
            onLess={() => setListed(false)}
            // (The list stays a list while its toasts go: it closes once they have.)
            onClear={() => (toaster ?? pageToaster).dismiss()}
          />,
          region,
        )}
    </GlassContext.Provider>
  )
}

/**
 * What a header button shows: its word or its icon, changing as GlassReveal has it. `at` says
 * when it shows the word: while the clear button is reached for (`reach`) or while it is not
 * (`rest`). It reads that from the header (Reaching) and is not handed it: a button builds what
 * it shows anew when that is given something else (GlassSwap), and a face built anew has
 * nothing to change from.
 */
const Reaching = createContext(false)
function Face({ word, at, children }: { word: string; at: 'rest' | 'reach'; children: ReactNode }) {
  return (
    <GlassReveal word={word} shown={useContext(Reaching) === (at === 'reach')}>
      {children}
    </GlassReveal>
  )
}

/**
 * The header of an open list, as a notification centre has it: the list's name, a button that
 * folds the list back into a pile, and one that clears it. The clear button is a cross until the
 * pointer or focus is on it; then it opens into its word, and the other folds into an arrow.
 * Both are GlassButtons, small and solid (tint 1), so they read over whatever the list covers:
 * buttons, so they take the light of a press. The row they stand in frosts the page behind it,
 * with no edge where the frost begins (HAZE), and is nothing else: the name reads on it, in the
 * tone of the toasts' glass. It stands over the list on both sides of the screen: at the top of the
 * region, or lifted from its bottom by the list under it (`lift`).
 * (The row and its frost fade layer by layer: a backdrop blur inside an element that fades sees
 * nothing of the page until the fade is over.)
 */
function ToastHead({ shown, side, lift, title, less, clear, moved, onLess, onClear }: { shown: boolean; side: 'top' | 'bottom'; lift?: string; title: ReactNode; less?: string; clear: string; moved: (host: HTMLElement | null) => void; onLess: () => void; onClear: () => void }) {
  const row = useRef<HTMLDivElement>(null)
  const glass = useContext(GlassContext)
  const blur = glass?.blur ?? BLUR
  // How far the frost reaches past the row's sides, and how much of that would be past the edges of the screen (`cut`): it is cut there.
  const reach = Math.max(0, HAZE.x)
  const [cut, setCut] = useState({ left: 0, right: 0 })
  useLayoutEffect(() => {
    const el = row.current
    if (!el) return
    const measure = () => {
      const box = el.getBoundingClientRect()
      const left = Math.max(0, Math.ceil(reach - box.left))
      const right = Math.max(0, Math.ceil(reach - (document.documentElement.clientWidth - box.right)))
      setCut((was) => (was.left === left && was.right === right ? was : { left, right }))
    }
    measure()
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [reach])
  const haze = hazeLayers(blur, cut)
  const [clearing, setClearing] = useState(false)
  // The buttons change width by CSS, and the row is moved by it: their glass follows as the toasts' does.
  useEffect(() => {
    const el = row.current
    if (!el) return
    const follow = () => el.querySelectorAll<HTMLElement>('[data-glass-host]').forEach(moved)
    follow()
    el.addEventListener('transitionrun', follow)
    return () => el.removeEventListener('transitionrun', follow)
  }, [moved])
  useEffect(() => {
    if (!shown) setClearing(false)
  }, [shown])
  const icon = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.5, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true, className: 'pointer-events-none size-3' } as const
  const pill = `gap-0! transition-[padding] ${GLASS_REVEAL}`
  const fade = `transition-opacity duration-300 ease-out ${shown ? 'opacity-100' : 'opacity-0'}`
  return (
    <div
      ref={row}
      inert={!shown}
      className={`absolute inset-x-0 h-11 transition-[translate] duration-300 ease-out motion-reduce:transition-none ${side === 'top' ? 'top-0' : 'bottom-0'} ${shown ? '' : `pointer-events-none ${lift ? '' : 'translate-y-2'}`}`}
      // (Hidden, it waits 8 px nearer the list, as it does at the top.)
      style={lift ? { translate: `0 calc(${lift} + ${shown ? 0 : 8}px)` } : undefined}
    >
      <span aria-hidden className="pointer-events-none absolute" style={{ top: -HAZE.top, bottom: -HAZE.bottom, left: cut.left - reach, right: cut.right - reach }}>
        {haze.map((layer, i) => (
          <span key={i} className={`absolute inset-0 ${fade}`} style={{ backdropFilter: layer.blur, WebkitBackdropFilter: layer.blur, maskImage: layer.mask, WebkitMaskImage: layer.mask, maskComposite: 'intersect', WebkitMaskComposite: 'source-in' }} />
        ))}
      </span>
      {/* The name in the tone of the toasts' glass (the page's own colour before it draws, and without WebGL2). */}
      <div className={`relative flex h-full items-center gap-2 pr-1.5 pl-4 group-has-[[data-glass-toast][data-glass-tone=dark]]/toaster:text-white group-has-[[data-glass-toast][data-glass-tone=light]]/toaster:text-neutral-900 ${fade}`}>
        <span className="min-w-0 flex-1 truncate text-[15px] font-semibold">{title}</span>
        <Reaching.Provider value={clearing}>
          {less !== undefined && (
            <GlassButton size="sm" tint={1} pull={false} aria-label={less} onClick={onLess} className={`${pill} ${clearing ? 'px-2.5!' : 'px-3.5!'}`}>
              <Face word={less} at="rest">
                <svg {...icon}>
                  {/* Towards the pile: the list folds up at the top of the screen, down at the bottom. */}
                  <path d={side === 'top' ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6'} />
                </svg>
              </Face>
            </GlassButton>
          )}
          <GlassButton
            size="sm"
            tint={1}
            pull={false}
            aria-label={clear}
            onClick={onClear}
            onPointerEnter={() => setClearing(true)}
            onPointerLeave={() => setClearing(false)}
            onFocus={(event: FocusEvent<HTMLElement>) => event.target.matches(':focus-visible') && setClearing(true)}
            onBlur={() => setClearing(false)}
            className={`${pill} ${clearing ? 'px-3.5!' : 'px-2.5!'}`}
          >
            <Face word={clear} at="reach">
              <svg {...icon}>
                <path d="M6 6l12 12M18 6L6 18" />
              </svg>
            </Face>
          </GlassButton>
        </Reaching.Provider>
      </div>
    </div>
  )
}

/** One toast: a pane of glass in the stack. Inside a `GlassToaster` only. */
export function GlassToast({ children, icon, className = '', ...rest }: GlassToastProps) {
  const glass = useContext(GlassContext)
  if (!glass) throw new Error('GlassToast must be used inside <GlassToaster>.')
  const inner = useRef<HTMLDivElement>(null)
  const [arriving, setArriving] = useState(true)
  const { side, gather, moved, seen } = glass

  useEffect(() => {
    const host = inner.current?.parentElement
    if (!host) return
    moved(host)
    // Whatever moves a toast (a transition of the stack, a swipe under the pointer) has its glass follow.
    const follow = () => moved(host)
    const drag = (event: PointerEvent) => event.buttons && moved(host)
    host.addEventListener('transitionrun', follow)
    host.addEventListener('pointerdown', follow)
    host.addEventListener('pointermove', drag)
    // A toast on its way out stays where it was. Its place is remembered a frame after UI SDK
    // writes it, and only while it stays: dismissed with every other toast, each is first made
    // the front one and then sent off, all before that frame, so what is remembered is where it
    // stood. As it begins to leave, that place is written over the one it was handed.
    // (At the bottom a toast stands on the ones after it, so it keeps the stack's count and height too.)
    const region = host.closest<HTMLElement>('[data-slot="toast-region"]')
    let stood = { index: '', offset: '', count: '', stack: '' }
    let frame = 0
    const remember = () => {
      frame = 0
      if (host.hasAttribute('data-ending-style')) return
      stood = { index: host.style.getPropertyValue('--toast-index'), offset: host.style.getPropertyValue('--toast-offset'), count: region?.style.getPropertyValue('--toast-count') ?? '', stack: region?.style.getPropertyValue('--toast-stack-height') ?? '' }
    }
    const watch = new MutationObserver(() => {
      if (!host.hasAttribute('data-ending-style')) return void (frame ||= requestAnimationFrame(remember))
      if (!stood.index || host.style.getPropertyValue('--glass-toast-index')) return
      host.style.setProperty('--glass-toast-index', stood.index)
      host.style.setProperty('--glass-toast-offset', stood.offset || '0px')
      if (stood.count) host.style.setProperty('--glass-toast-count', stood.count)
      if (stood.stack) host.style.setProperty('--glass-toast-stack', stood.stack)
    })
    watch.observe(host, { attributes: true, attributeFilter: ['style', 'data-ending-style'] })
    if (region) watch.observe(region, { attributes: true, attributeFilter: ['style'] })
    remember()
    // The newest toast is met by the page: it leans in towards the middle of where the toast
    // will stand (its place in the region, whatever size it has while it grows). Only a toast
    // that has come to stay: when every toast is dismissed at once, those that were waiting for
    // room are shown and taken away again within a few milliseconds, and the page would lean in
    // and ripple for toasts nobody sees. So the lean begins LEAD ms after the toast is shown, if
    // it is still there, and the toast waits that much longer to come up.
    if (region) seen(region)
    const met = gather && !!region && host.hasAttribute('data-front') && !host.hasAttribute('data-ending-style') && canGather()
    const begin = window.setTimeout(() => {
      if (!met || !region || !host.isConnected || host.hasAttribute('data-ending-style')) return
      const box = region.getBoundingClientRect()
      const height = host.offsetHeight
      // At the bottom the newest stands on the toasts behind it: under the header of a list, 10 px over each in a pile.
      const behind = Math.max(0, (Number(region.style.getPropertyValue('--toast-count')) || 1) - 1)
      const y = side === 'top' ? box.top + height / 2 : region.hasAttribute('data-listed') ? box.top + HEAD + height / 2 : box.bottom - behind * 10 - height / 2
      gatherPage({ x: box.left + box.width / 2, y }, { skip: (el) => el === region, haze: ARRIVE.haze })
    }, LEAD)
    // With the page leaning in, the toast waits for it; otherwise it comes at once.
    const wait = met ? LEAD + Math.round(GATHER.in * ARRIVE.wait) : 0
    const spring = springEasing(ARRIVE)
    host.style.setProperty('--glass-toast-wait', `${wait}ms`)
    host.style.setProperty('--glass-toast-from', String(ARRIVE.from))
    host.style.setProperty('--glass-toast-time', `${spring.time.toFixed(3)}s`)
    host.style.setProperty('--glass-toast-spring', spring.easing)
    // How it will go, when it does.
    host.style.setProperty('--glass-toast-leave', `${LEAVE.time}s`)
    host.style.setProperty('--glass-toast-leave-blur', `${LEAVE.blur}px`)
    host.style.setProperty('--glass-toast-leave-scale', String(LEAVE.scale))
    // It counts as arriving for its wait and its spring.
    const timer = window.setTimeout(() => setArriving(false), wait + spring.time * 1000 + 50)
    return () => {
      clearTimeout(timer)
      clearTimeout(begin)
      cancelAnimationFrame(frame)
      watch.disconnect()
      host.removeEventListener('transitionrun', follow)
      host.removeEventListener('pointerdown', follow)
      host.removeEventListener('pointermove', drag)
    }
    // (Once, as the toast arrives.)
  }, [])

  // Rounded unless you bring your own corners (the stylesheet's order, not the class order, would otherwise decide which one wins).
  const corners = /(^|\s)!?rounded-/.test(className) ? '' : 'rounded-[22px]'
  return (
    <Toast
      data-glass-host=""
      data-glass-toast=""
      data-arriving={arriving ? '' : undefined}
      className={`group/toast ${side === 'top' ? FROM_TOP : FROM_BOTTOM} ${PLACE} ${MOTION} ${corners} ${FALLBACK} text-sm outline-none select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF] ${className}`}
      {...rest}
    >
      {/* The glass layer must be the host's first child. */}
      <GlassLayer material="clear" tint={glass.tint} blur={glass.blur} swell={false} slack={SLACK} optics={glass.optics} />
      {/* A soft shadow under the glass: the toast stands off the page. An outer box-shadow never paints inside its own box. */}
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] shadow-[0_10px_30px_rgb(0_0_0/0.1)]" style={{ zIndex: -2 }} />
      {/* What the toast says. It is cut to the toast's height: a toast behind the newest is as tall as the newest, and says nothing until the pile is opened into a list. (It goes quiet a moment late: by then the newer toast has come up over it.) As the toast goes it blurs away, and the blur begins a fifth of the way in: one that grew from nothing would be under a pixel on its first frame, which WebKit draws badly on an element that is also cut. */}
      <div
        ref={inner}
        className="flex h-full items-center gap-3 overflow-hidden rounded-[inherit] py-3 pr-3 pl-4 transition-opacity duration-200 group-[:not([data-front])]/toast:opacity-(--glass-toast-open) group-[:not([data-front])]/toast:[transition-delay:calc((1-var(--glass-toast-open))*300ms)] motion-safe:group-data-[ending-style]/toast:[filter:blur(var(--glass-toast-leave-blur,10px))] motion-safe:group-data-[ending-style]/toast:[transition:filter_var(--glass-toast-leave,.15s)_linear(0.2,0.55,0.8,0.93,1)]"
      >
        <ToastContent icon={icon}>{children}</ToastContent>
      </div>
      <ToastCorner />
    </Toast>
  )
}

/** The icon, the text and the buttons, side by side. */
function ToastContent({ icon, children }: { icon: ReactNode; children: ReactNode }) {
  return (
    <>
      {icon === undefined ? <TypeIcon /> : icon}
      {children ?? (
        <>
          <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-0.5">
            <GlassToastTitle />
            <GlassToastDescription />
          </div>
          <GlassToastAction />
        </>
      )}
    </>
  )
}

/** The toast's title (a `div`); its `title` when it has no children. Put it in a column with the description. */
export function GlassToastTitle({ className = '', ...rest }: { className?: string } & Omit<ComponentProps<typeof ToastTitle>, 'className' | 'render'>) {
  return <ToastTitle className={`leading-snug font-semibold ${className}`} {...rest} />
}

/** More detail under the title (a `div`); the toast's `description` when it has no children. */
export function GlassToastDescription({ className = '', ...rest }: { className?: string } & Omit<ComponentProps<typeof ToastDescription>, 'className' | 'render'>) {
  return <ToastDescription className={`leading-snug opacity-70 ${className}`} {...rest} />
}

/**
 * The toast's action, like Undo: a soft pill in the toast's own tone, a link when the action has
 * an `href`. Its label is the action's own unless you give it children. A Promise from its
 * handler keeps the toast open and the button pending. A press lights the toast where it lands.
 */
export function GlassToastAction({ className = '', ...rest }: { className?: string } & Omit<ComponentProps<typeof ToastAction>, 'className' | 'render'>) {
  return <ToastAction data-glass-pick="" className={`${BUTTON} bg-current/10 hover:bg-current/15 ${className}`} {...rest} />
}

/** A button that closes the toast, as plain text beside the action (Dismiss, Got it). Its `action` runs first; a Promise from it keeps the toast open until it settles. */
export function GlassToastClose({ className = '', ...rest }: { className?: string } & Omit<ComponentProps<typeof ToastClose>, 'className' | 'render'>) {
  return <ToastClose data-glass-pick="" className={`${BUTTON} -mx-1.5 px-2.5 opacity-70 hover:opacity-100 ${className}`} {...rest} />
}

/**
 * The close button in the toast's corner, as a notification has it: it shows while the pointer
 * is on the toast or the keyboard's focus is in it, and always where there is no pointer to hover with.
 * It is gone the moment the toast begins to leave.
 */
function ToastCorner() {
  return (
    <ToastClose
      aria-label="Close"
      // (Graphisual fork) Named for the page: a finger's tap beside it reaches it (src/liquid/tap-slop.ts).
      data-glass-toast-close=""
      className="absolute -top-1.5 -left-1.5 z-[1] grid size-5.5 cursor-pointer place-items-center rounded-full bg-white text-neutral-600 opacity-0 shadow-[0_0_0_0.5px_rgb(0_0_0/0.12),0_2px_6px_rgb(0_0_0/0.12)] outline-none transition-[opacity,scale] duration-150 group-hover/toast:opacity-100 group-focus-visible/toast:opacity-100 group-has-[:focus-visible]/toast:opacity-100 hover:text-neutral-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#3291FF] active:scale-[0.92] motion-reduce:active:scale-100 group-[:not([data-front])]/toast:[visibility:var(--glass-toast-behind)] group-data-[ending-style]/toast:invisible! group-data-[glass-tone=dark]/toast:bg-neutral-800 group-data-[glass-tone=dark]/toast:text-neutral-300 group-data-[glass-tone=dark]/toast:shadow-[0_0_0_0.5px_rgb(255_255_255/0.2),0_2px_6px_rgb(0_0_0/0.3)] group-data-[glass-tone=dark]/toast:hover:text-white [@media(hover:none)]:opacity-100"
    >
      <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.75} strokeLinecap="round" className="pointer-events-none size-2.5">
        <path d="M6 6l12 12M18 6L6 18" />
      </svg>
    </ToastClose>
  )
}

/** The icon of the toast's type: only the one that matches `data-type` shows. A plain toast has none. */
function TypeIcon() {
  const show = 'hidden size-5 shrink-0'
  const stroke = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round', 'aria-hidden': true } as const
  return (
    <>
      <svg {...stroke} className={`${show} group-data-[type=success]/toast:block`}>
        <circle cx="12" cy="12" r="9" opacity="0.35" />
        <path data-glass-draw="" d="M8 12.5l2.75 2.75L16 9.5" />
      </svg>
      <svg {...stroke} className={`${show} group-data-[type=info]/toast:block`}>
        <circle cx="12" cy="12" r="9" opacity="0.35" />
        <path d="M12 11v5.5M12 7.75v.01" />
      </svg>
      <svg {...stroke} className={`${show} group-data-[type=warning]/toast:block`}>
        <path d="M12 4.5l8.5 14.5h-17z" opacity="0.35" />
        <path d="M12 10.5v3.75M12 16.9v.01" />
      </svg>
      <svg {...stroke} className={`${show} group-data-[type=error]/toast:block`}>
        <circle cx="12" cy="12" r="9" opacity="0.35" />
        <path d="M9 9l6 6M15 9l-6 6" />
      </svg>
      <svg {...stroke} data-glass-spin="" className={`${show} group-data-[type=loading]/toast:block`}>
        <circle cx="12" cy="12" r="9" opacity="0.2" />
        <path d="M21 12a9 9 0 0 0-9-9" />
      </svg>
    </>
  )
}

export default GlassToaster

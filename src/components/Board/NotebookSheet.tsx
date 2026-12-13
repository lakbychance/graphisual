/**
 * The notebook on an upright phone: a sheet along the bottom with two heights (a phone on its side keeps
 * the full-height side panel, D36). Peek shows its head whole: the grabber and the step's text (its
 * headline and tally line, see `StepText`), as tall as the run's longest so the sheet stays still from
 * step to step; the tally line's list, opened, grows the head. Half adds the Code / State pages under
 * it (a phone has no timeline: its step keys step, jump and count). A run opens at peek.
 *
 * The head opens and closes it: drag it up or down (it settles on the nearer height, or the one it was
 * flicked towards), or tap the grabber or the headline. The grabber is a button: Enter or Space opens or
 * closes it, the up and down arrows open and close it. Dragging the sheet never moves the graph, nor
 * the other way round: the graph listens only on itself. With reduced motion the sheet snaps at once.
 * In glass (the Liquid theme) the sheet is frosted glass that moves as that glass does: dragged past
 * either height it stretches a little way and no further, and let go it settles on the glass's spring.
 *
 * Open, or at peek with the step's list of edges open, the sheet tells the run fit how far up it reaches
 * (`useSheetRoom`), so the graph makes room for it as it opens and takes it back as it closes.
 */
import { use, useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import * as m from "motion/react-m";
import { useIsPresent, useReducedMotion } from "motion/react";
import { useSheetRoom, useWindowSize } from "../../hooks/useRunFit";
import type { Run } from "../../utils/visualization/runView";
import { useFrost } from "@/components/ui-sdk";
import { GlassContext } from "@/components/ui-sdk/glass";
import { Notebook } from "./Notebook";

/** How much of the window the open sheet takes along the bottom of an upright phone. */
const HALF_SHARE = 0.45;
/** The least height of the open sheet along the bottom, in pixels. */
const HALF_LEAST = 300;
/** The least room the open sheet keeps under its head for the Code / State tabs and a few lines of the page, in pixels. */
const PAGES_LEAST = 100;
/** Room kept clear at the top of an upright phone, where the step keys sit, in pixels. */
const STEP_KEYS_ROOM = 88;
/** How far a finger moves before a press on the head is a drag, not a tap, in pixels. */
const DRAG_SLOP = 6;
/** How fast a flick must be to carry the sheet to the height it is flicked towards, in pixels per millisecond. */
const FLICK = 0.4;
/** How long a finger rests before letting go for the release not to count as a flick, in milliseconds. */
const HELD = 100;

/**
 * The sheet's two heights now: peek, its head whole; open (half), a share of the window, short of the
 * step keys above. Half depends on the window alone, so the graph's room stays put from step to step,
 * unless a long list of edges opened in the head leaves the pages too little room under it: then half
 * reaches up far enough to keep their tabs and a few lines of the page in sight.
 */
function heightsOf(dock: HTMLElement, head: HTMLElement) {
  const peek = Math.ceil(head.offsetTop + head.offsetHeight);
  // The sheet's foot is fixed to the window, whatever its height.
  const foot = dock.offsetTop + dock.offsetHeight;
  const half = Math.min(foot - STEP_KEYS_ROOM, Math.max(HALF_SHARE * window.innerHeight, HALF_LEAST, peek + PAGES_LEAST));
  return { peek, half: Math.max(peek, Math.round(half)), foot };
}

/**
 * How far up from the window's foot the sheet takes room from the graph (see `useSheetRoom`): open, up to
 * half; at peek only while the step's list of edges is open in the head (it keeps room for the run's
 * longest, so this stays put from step to step), else none: the graph was fitted above the head at rest.
 */
function roomAt(opened: boolean, head: HTMLElement, { peek, half, foot }: ReturnType<typeof heightsOf>) {
  if (opened) return window.innerHeight - foot + half;
  return head.querySelector(".nb-tally[aria-expanded='true']") ? window.innerHeight - foot + peek : null;
}

/**
 * Whether a press lands on a control in the head other than the grabber (the tally line, say), which keeps
 * its own tap and never drags the sheet, or on the step's opened list of edges, which scrolls on its own.
 */
const onControl = (target: EventTarget) =>
  target instanceof Element && !!target.closest("button:not(.nb-grab), a, input, [role='slider'], .nb-checks");

export interface NotebookSheetProps {
  run: Run;
  index: number;
  onScrub: (index: number) => void;
}

export function NotebookSheet({ run, index, onScrub }: NotebookSheetProps) {
  const dock = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const bodyId = useId();
  const size = useWindowSize();
  // Open (half) for the run it was opened in: a new run opens at peek.
  const [openRun, setOpenRun] = useState<Run | null>(null);
  const open = openRun === run;
  // A press on the head: where it began, the sheet's height then, and how fast the sheet last moved.
  const drag = useRef<{ id: number; y: number; from: number; height: number; at: number; speed: number; moved: boolean } | null>(null);
  // A drag ends in a click on the head, which must not open or close the sheet again.
  const dragged = useRef(false);
  const reduceMotion = useReducedMotion();
  // Leaving (its exit playing, say as the phone turns), the sheet no longer takes room from the graph.
  const present = useIsPresent();
  // In glass the sheet is frosted glass, and its panel steps aside.
  const [frost, frostGlass] = useFrost();
  // Glass moves the sheet on its own spring (null: the stylesheet's glide, as in every other theme).
  const motion = use(GlassContext)?.sheet ?? null;
  // That spring: where the sheet is on its way between its heights (it may pass them) and how fast, where it is going, and what stops it.
  const spring = useRef({ x: 0, v: 0, to: -1, stop: null as (() => void) | null });
  useEffect(() => () => spring.current.stop?.(), []);
  /** The height shown for a place on the way: between the two heights itself, a little way past either. */
  const shown = (at: number, { peek, half }: { peek: number; half: number }) =>
    !motion ? Math.min(half, Math.max(peek, at)) : at < peek ? peek - motion.stretch(peek - at) : at > half ? half + motion.stretch(at - half) : at;
  /** In glass: the sheet goes to `to` on the glass's spring, from where it is, at the speed it has (`speed`, px/s: a flick's). */
  const settle = (el: HTMLElement, top: HTMLElement, to: number, speed?: number) => {
    const s = spring.current;
    if (!motion) return;
    if (speed !== undefined) s.v = speed;
    if (s.stop && s.to === to) return;
    s.stop?.();
    s.to = to;
    s.x = el.offsetHeight;
    s.stop = motion.drive((dt) => {
      const moving = motion.settle(s, to, dt);
      el.style.height = `${shown(s.x, heightsOf(el, top))}px`;
      motion.moved(el);
      if (!moving) s.stop = null;
      return moving;
    });
  };

  // The sheet's height: peek or half, kept up to date as the step text's room or the window changes
  // (never in the middle of a drag). Set before the first paint, so the run fit measures it at rest.
  useLayoutEffect(() => {
    const el = dock.current;
    const top = head.current;
    if (!el || !top) return;
    const fit = () => {
      if (drag.current?.moved) return;
      const heights = heightsOf(el, top);
      const height = open ? heights.half : heights.peek;
      // (In glass it springs there, but for its first height and with reduced motion.)
      if (motion && !reduceMotion && el.style.height) settle(el, top, height);
      else {
        spring.current.stop?.();
        spring.current.stop = null;
        el.style.height = `${height}px`;
      }
      useSheetRoom.setState({ room: present ? roomAt(open, top, heights) : null });
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(top);
    return () => watch.disconnect();
    // (`settle` and `motion` are read as they are when the height changes.)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, present, size]);
  useEffect(() => () => useSheetRoom.setState({ room: null }), []);

  const toggle = () => setOpenRun(open ? null : run);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragged.current = false;
    if (e.button !== 0 || onControl(e.target) || !dock.current) return;
    const height = dock.current.offsetHeight;
    // (Caught on its way, the sheet is held where it is.)
    spring.current.stop?.();
    spring.current.stop = null;
    drag.current = { id: e.pointerId, y: e.clientY, from: height, height, at: e.timeStamp, speed: 0, moved: false };
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = dock.current;
    if (!d || d.id !== e.pointerId || !el || !head.current) return;
    const lift = d.y - e.clientY;
    if (!d.moved) {
      if (Math.abs(lift) < DRAG_SLOP) return;
      d.moved = true;
      e.currentTarget.setPointerCapture(e.pointerId);
      el.dataset.dragging = "";
    }
    const height = shown(d.from + lift, heightsOf(el, head.current));
    if (e.timeStamp > d.at) d.speed = (height - d.height) / (e.timeStamp - d.at);
    d.height = height;
    d.at = e.timeStamp;
    el.style.height = `${height}px`;
    motion?.moved(el);
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = dock.current;
    if (!d.moved || !el || !head.current) return;
    dragged.current = true;
    delete el.dataset.dragging;
    const heights = heightsOf(el, head.current);
    const { peek, half } = heights;
    // A finger held still before it lets go has not flicked.
    const speed = e.timeStamp - d.at > HELD ? 0 : d.speed;
    const opens = speed > FLICK || (speed >= -FLICK && d.height - peek > (half - peek) / 2);
    // It glides on from where the finger left it (the layout effect does this too when the height changes).
    if (motion && !reduceMotion) settle(el, head.current, opens ? half : peek, speed * 1000);
    else el.style.height = `${opens ? half : peek}px`;
    useSheetRoom.setState({ room: roomAt(opens, head.current, heights) });
    setOpenRun(opens ? run : null);
  };

  return (
    <m.div
      ref={dock}
      data-run-fit-avoid={present ? "" : undefined}
      data-place="sheet"
      className="nb-dock"
      {...frost}
      initial={{ opacity: 0, ...(reduceMotion ? {} : { y: 12 }) }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, ...(reduceMotion ? {} : { y: 12 }) }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      {frostGlass}
      <Notebook
        run={run}
        index={index}
        desktop={false}
        shareable
        onScrub={onScrub}
        sheet={{
          open,
          bodyId,
          headRef: head,
          head: {
            onPointerDown,
            onPointerMove,
            onPointerUp: onPointerEnd,
            onPointerCancel: onPointerEnd,
            onClick: (e) => {
              const afterDrag = dragged.current;
              dragged.current = false;
              // (A click from the keyboard, Enter or Space on the grabber, always counts.)
              if (afterDrag && e.detail > 0) return;
              if (!onControl(e.target)) toggle();
            },
          },
          grabber: (
            <button
              type="button"
              className="nb-grab"
              aria-label="Code and state"
              aria-expanded={open}
              aria-controls={bodyId}
              onKeyDown={(e) => {
                if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
                e.preventDefault();
                setOpenRun(e.key === "ArrowUp" ? run : null);
              }}
            >
              <span className="nb-grab-bar" aria-hidden="true" />
            </button>
          ),
        }}
      />
    </m.div>
  );
}

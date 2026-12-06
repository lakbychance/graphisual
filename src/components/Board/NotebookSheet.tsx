/**
 * The notebook on an upright phone: a sheet along the bottom with two heights (a phone on its side keeps
 * the full-height side panel, D36). Peek shows its head whole: the grabber and the step's sentence, as
 * tall as the run's longest sentence so the sheet stays still from step to step. Half adds the Code /
 * State pages and the timeline under it. A run opens at peek.
 *
 * The head opens and closes it: drag it up or down (it settles on the nearer height, or the one it was
 * flicked towards), or tap the grabber or the sentence. The grabber is a button: Enter or Space opens or
 * closes it, the up and down arrows open and close it. Dragging the sheet never moves the graph, nor
 * the other way round: the graph listens only on itself. With reduced motion the sheet snaps at once.
 *
 * Open, the sheet tells the run fit how far up it reaches (`useSheetRoom`), so the graph makes room for
 * it as it opens and takes it back as it closes.
 *
 * The rework lab passes a step layout (`steps`, see `StepText`) on to the notebook: its head then holds
 * the step's headline (and, by layout, its tally line or its list) in place of the sentence; in the fit
 * layout peek is as tall as the step on screen, up to 40% of the window.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type PointerEvent } from "react";
import * as m from "motion/react-m";
import { useIsPresent, useReducedMotion } from "motion/react";
import { useSheetRoom, useWindowSize } from "../../hooks/useRunFit";
import type { Run } from "../../utils/visualization/runView";
import { Notebook } from "./Notebook";
import type { StepLayout } from "./StepText";

/** How much of the window the open sheet takes along the bottom of an upright phone. */
const HALF_SHARE = 0.45;
/** The least height of the open sheet along the bottom, in pixels. */
const HALF_LEAST = 300;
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
 * step keys above. Half depends on the window alone, so the graph's room stays put from step to step.
 */
function heightsOf(dock: HTMLElement, head: HTMLElement) {
  const peek = Math.ceil(head.offsetTop + head.offsetHeight);
  // The sheet's foot is fixed to the window, whatever its height.
  const foot = dock.offsetTop + dock.offsetHeight;
  const half = Math.min(foot - STEP_KEYS_ROOM, Math.max(HALF_SHARE * window.innerHeight, HALF_LEAST));
  return { peek, half: Math.max(peek, Math.round(half)), foot };
}

/**
 * Whether a press lands on a control in the head other than the grabber, which keeps its own tap and never
 * drags the sheet, or on a step's list of edges in the head (lab layouts), which scrolls on its own.
 */
const onControl = (target: EventTarget) =>
  target instanceof Element && !!target.closest("button:not(.nb-grab), a, input, [role='slider'], .nb-checks");

export interface NotebookSheetProps {
  run: Run;
  index: number;
  onScrub: (index: number) => void;
  /** The lab's step layout (see `StepText`); without it, the sentence. */
  steps?: StepLayout;
}

export function NotebookSheet({ run, index, onScrub, steps }: NotebookSheetProps) {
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

  // The sheet's height: peek or half, kept up to date as the sentence's room or the window changes
  // (never in the middle of a drag). Set before the first paint, so the run fit measures it at rest.
  useLayoutEffect(() => {
    const el = dock.current;
    const top = head.current;
    if (!el || !top) return;
    const fit = () => {
      if (drag.current?.moved) return;
      const { peek, half, foot } = heightsOf(el, top);
      el.style.height = `${open ? half : peek}px`;
      useSheetRoom.setState({ room: open && present ? window.innerHeight - foot + half : null });
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(top);
    return () => watch.disconnect();
  }, [open, present, size]);
  useEffect(() => () => useSheetRoom.setState({ room: null }), []);

  const toggle = () => setOpenRun(open ? null : run);

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    dragged.current = false;
    if (e.button !== 0 || onControl(e.target) || !dock.current) return;
    const height = dock.current.offsetHeight;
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
    const { peek, half } = heightsOf(el, head.current);
    const height = Math.min(half, Math.max(peek, d.from + lift));
    if (e.timeStamp > d.at) d.speed = (height - d.height) / (e.timeStamp - d.at);
    d.height = height;
    d.at = e.timeStamp;
    el.style.height = `${height}px`;
  };
  const onPointerEnd = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const el = dock.current;
    if (!d.moved || !el || !head.current) return;
    dragged.current = true;
    delete el.dataset.dragging;
    const { peek, half, foot } = heightsOf(el, head.current);
    // A finger held still before it lets go has not flicked.
    const speed = e.timeStamp - d.at > HELD ? 0 : d.speed;
    const opens = speed > FLICK || (speed >= -FLICK && d.height - peek > (half - peek) / 2);
    // It glides on from where the finger left it (the layout effect does this too when the height changes).
    el.style.height = `${opens ? half : peek}px`;
    useSheetRoom.setState({ room: opens ? window.innerHeight - foot + half : null });
    setOpenRun(opens ? run : null);
  };

  return (
    <m.div
      ref={dock}
      data-run-fit-avoid={present ? "" : undefined}
      data-place="sheet"
      className="nb-dock"
      initial={{ opacity: 0, ...(reduceMotion ? {} : { y: 12 }) }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, ...(reduceMotion ? {} : { y: 12 }) }}
      transition={{ duration: 0.2, ease: "easeOut" }}
    >
      <Notebook
        run={run}
        index={index}
        desktop={false}
        shareable
        steps={steps}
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

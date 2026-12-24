import {
  NumberInput as UINumberInput,
  NumberInputControl,
  NumberInputDecrement,
  NumberInputGroup,
  NumberInputIncrement,
  NumberInputScrubArea,
  NumberInputScrubAreaCursor,
} from "@ui-sdk/react/number-input";
import { Minus, Plus } from "lucide-react";
import { useEffect, useRef, type ComponentProps, type PointerEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { playPressSound } from "./press-sound";
import { useFrost } from "./surface";

export interface StepperProps extends ComponentProps<typeof UINumberInput> {
  label: string;
  /** Visible label that also acts as a scrub area (drag it to change the value). */
  scrubLabel?: ReactNode;
  controlClassName?: string;
}

/** Held this long (ms), each repeat moves by this many steps: a jog key that picks up speed. */
const HOLD_GEARS: [number, number][] = [[3400, 10], [2200, 5], [1200, 2]];

/**
 * Makes sure a pressed step key lets go when the finger does.
 *
 * ui-sdk starts a step key's repeat on pointerdown and stops it only when that
 * pointer's own pointerup / pointercancel reaches the document (or the key or
 * window blurs). Phones do not always deliver one: a touch release can arrive
 * only as a touch event, at a target that has left the page, or not at all
 * when the page is sent to the background. Then the repeat never stops. This
 * watches every other sign that the press is over and, once the real event has
 * had its turn, ends a press ui-sdk still holds (`data-holding`) the way it
 * understands: a release, so a tap still counts once, or a cancel when the page
 * is hidden; failing both, a blur. A press ui-sdk already ended is left alone.
 */
function guardRelease(key: HTMLElement, down: globalThis.PointerEvent): () => void {
  const doc = key.ownerDocument;
  const view = doc.defaultView ?? window;
  const { pointerId, pointerType } = down;
  const target = down.composedPath()[0] ?? key;
  let timer = 0;

  const finish = (type: "pointerup" | "pointercancel") => {
    stop();
    if (!key.hasAttribute("data-holding")) return;
    key.dispatchEvent(new view.PointerEvent(type, { pointerId, pointerType, isPrimary: true, bubbles: true, composed: true }));
    // Whatever swallowed the real event swallowed that one too: losing focus ends a press as well.
    if (key.hasAttribute("data-holding")) key.dispatchEvent(new view.FocusEvent("blur"));
  };
  // Let the real event reach ui-sdk first, then look.
  const later = (type: "pointerup" | "pointercancel") => {
    view.clearTimeout(timer);
    timer = view.setTimeout(() => finish(type));
  };
  const onPointer = (event: Event) => {
    if ((event as globalThis.PointerEvent).pointerId === pointerId) later(event.type === "pointerup" ? "pointerup" : "pointercancel");
  };
  const onTouch = (event: Event) => {
    if (event.type === "touchcancel") later("pointercancel");
    else if ((event as TouchEvent).touches.length === 0) later("pointerup");
  };
  const onHidden = () => {
    if (doc.visibilityState === "hidden") finish("pointercancel");
  };
  const onPageHide = () => finish("pointercancel");

  const capture = { capture: true } as const;
  // On the window for releases that bubble; on the pressed node itself for one that has left the page.
  const hosts: EventTarget[] = target === key ? [view] : [view, target];
  for (const host of hosts) {
    for (const type of ["pointerup", "pointercancel"]) host.addEventListener(type, onPointer, capture);
    for (const type of ["touchend", "touchcancel"]) host.addEventListener(type, onTouch, capture);
  }
  doc.addEventListener("visibilitychange", onHidden);
  view.addEventListener("pagehide", onPageHide);

  function stop() {
    view.clearTimeout(timer);
    for (const host of hosts) {
      for (const type of ["pointerup", "pointercancel"]) host.removeEventListener(type, onPointer, capture);
      for (const type of ["touchend", "touchcancel"]) host.removeEventListener(type, onTouch, capture);
    }
    doc.removeEventListener("visibilitychange", onHidden);
    view.removeEventListener("pagehide", onPageHide);
  }
  return stop;
}

/**
 * Stepper — ui-sdk NumberInput: typed values clamp and snap on commit, the
 * step buttons repeat while held, arrow keys / Page keys step, and the
 * optional label is a scrub area you can drag.
 *
 * ui-sdk repeats a held step key at a steady pace. Here the longer the key is
 * held the further each repeat moves (2, 5, then 10 steps), and each repeat
 * ticks in the theme's sound kit, a little higher as it speeds up.
 */
export function Stepper({ label, scrubLabel, className, controlClassName, value, onValueChange, ...props }: StepperProps) {
  const hold = useRef<{ since: number; key: HTMLElement } | null>(null);
  const unguard = useRef<(() => void) | null>(null);
  // In glass the well is the kit's frosted field glass, the step keys plain inside it.
  const [frost, glass] = useFrost("field");
  // A press still held when the stepper goes away (its menu closed) stops watching too.
  useEffect(() => () => unguard.current?.(), []);

  const startHold = (event: PointerEvent<HTMLElement>) => {
    hold.current = { since: performance.now(), key: event.currentTarget };
    unguard.current?.();
    unguard.current = guardRelease(event.currentTarget, event.nativeEvent);
  };
  const endHold = () => {
    hold.current = null;
  };

  const handleValueChange: NonNullable<StepperProps["onValueChange"]> = (next, ...rest) => {
    const held = hold.current;
    if (!held || typeof next !== "number" || typeof value !== "number") {
      onValueChange?.(next, ...rest);
      return;
    }
    const heldFor = performance.now() - held.since;
    const gear = HOLD_GEARS.find(([after]) => heldFor >= after)?.[1] ?? 1;
    const min = typeof props.min === "number" ? props.min : -Infinity;
    const max = typeof props.max === "number" ? props.max : Infinity;
    const geared = Math.max(min, Math.min(max, value + (next - value) * gear));
    // The first step is voiced by the key press itself; every repeat after it ticks.
    if (heldFor > 200) playPressSound(held.key, "tick", 1.05 - 0.07 * gear);
    onValueChange?.(geared as typeof next, ...rest);
  };

  return (
    <UINumberInput className={cn("gs-stepper", className as string)} value={value} onValueChange={handleValueChange} {...props}>
      {scrubLabel && (
        <NumberInputScrubArea className="gs-scrub" aria-label={`${label} (drag to adjust)`}>
          {scrubLabel}
          <NumberInputScrubAreaCursor className="gs-scrub-cursor">
            <svg width="22" height="12" viewBox="0 0 22 12" fill="currentColor" aria-hidden="true">
              <path d="M0 6l6-5v10L0 6zm22 0l-6-5v10l6-5z" />
            </svg>
          </NumberInputScrubAreaCursor>
        </NumberInputScrubArea>
      )}
      <NumberInputGroup className="gs-stepper-group" {...frost}>
        {glass}
        <NumberInputDecrement className="gs-stepper-button" aria-label={`Decrease ${label}`} onPointerDown={startHold} onPointerUp={endHold} onPointerCancel={endHold} onPointerLeave={endHold}>
          <Minus aria-hidden="true" />
        </NumberInputDecrement>
        <NumberInputControl className={cn("gs-stepper-control", controlClassName)} aria-label={label} />
        <NumberInputIncrement className="gs-stepper-button" aria-label={`Increase ${label}`} onPointerDown={startHold} onPointerUp={endHold} onPointerCancel={endHold} onPointerLeave={endHold}>
          <Plus aria-hidden="true" />
        </NumberInputIncrement>
      </NumberInputGroup>
    </UINumberInput>
  );
}

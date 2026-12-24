import { createContext, use, useCallback, useState, type ReactNode } from "react";
import {
  GlassBodyContext,
  GlassContext,
  GlassPlaceContext,
  GlassPopupScopeContext,
  type GlassChangeCause,
  type GlassPopupHandle,
  type GlassPopupKind,
  type GlassQueue,
} from "./glass";

/**
 * Around a popup's root (Menu, Select, Popover): while the glass is on, the popup is made of the
 * kit's glass. A popup whose button is on its own (not inside another popup) is the kit's popup,
 * coming out of that button; one whose button is a key of a body of glass (a toolbar) comes out of
 * that whole body, as the kit's menu does out of a GlassButtonGroup; any other is a card of glass. The kit's popup is
 * made beside the root (`PopupMaker`), so switching themes never remounts the root, its button or
 * what has focus.
 */
export function PopupScope({ kind, children }: { kind: GlassPopupKind; children?: ReactNode }) {
  const glass = use(GlassContext);
  const place = use(GlassPlaceContext);
  const [popup, setPopup] = useState<GlassPopupHandle | null>(null);
  const [anchors, setAnchors] = useState(0);
  const body = use(GlassBodyContext);
  const inBody = place === "body" && !!body;
  const anchored = !!glass && (place === null || inBody);
  return (
    <>
      {anchored && <glass.PopupMaker kind={kind} body={inBody} onPopup={setPopup} />}
      <GlassPopupScopeContext
        value={glass ? { popup: anchored ? popup : null, anchors, setAnchors, body: inBody ? body : null } : null}
      >
        {children}
      </GlassPopupScopeContext>
    </>
  );
}

/**
 * A ref for a popup's list in glass: gives its items their places in the queue they arrive in
 * (`--glass-i`, see `GlassQueue`), again whenever the list's items change. Nothing without a queue.
 */
export function useGlassQueue(queue: GlassQueue | undefined) {
  return useCallback(
    (list: HTMLElement | null) => {
      if (!list || !queue) return;
      const place = () => {
        const items = queue === "children" ? list.children : list.querySelectorAll("[role=option]");
        for (let i = 0; i < items.length; i++) (items[i] as HTMLElement).style.setProperty("--glass-i", String(i));
      };
      place();
      const watch = new MutationObserver(place);
      watch.observe(list, { childList: true, subtree: queue === "options" });
      return () => watch.disconnect();
    },
    [queue],
  );
}

/**
 * The chosen value of a segmented control, a tab list or a toggle group, for the glass's lens: the
 * option holding it carries the lens's flat highlight. Follows `value` when it is given, else what
 * was chosen since `defaultValue`.
 */
export function useChoice<T>(value: T | undefined, defaultValue: T | undefined) {
  const [chosen, setChosen] = useState(defaultValue);
  return [value !== undefined ? value : chosen, setChosen] as const;
}

/** The chosen value(s) of the group around an option, while the glass is on. */
export const ChoiceContext = createContext<{ value: string | number | null; chosen: (value: unknown) => boolean; size: "sm" | "md" } | null>(null);

/**
 * The details a glass control's change hands to `onCheckedChange` / `onValueChange`, shaped as UI
 * SDK's own: its details as they are when its control made the change, else made from the glass's
 * gesture (its reason, event and source, plus `extra`, like a slider's `thumb`). By then the glass has already moved: `cancel()` only
 * marks the details canceled.
 */
export function changeDetails(cause: GlassChangeCause | undefined, extra?: object) {
  if (cause && "cancel" in cause) return cause;
  const event = cause?.event;
  let canceled = false;
  const details = {
    reason: cause?.reason ?? "imperative",
    event,
    source:
      typeof PointerEvent !== "undefined" && event instanceof PointerEvent
        ? (event.pointerType as "mouse" | "touch" | "pen") || "mouse"
        : typeof KeyboardEvent !== "undefined" && event instanceof KeyboardEvent
          ? "keyboard"
          : event
            ? "virtual"
            : "programmatic",
    cancel: () => {
      canceled = true;
    },
    get canceled() {
      return canceled;
    },
  };
  return Object.assign(details, extra);
}

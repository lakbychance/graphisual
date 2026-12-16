import {
  Popover as UIPopover,
  PopoverClose,
  PopoverContent as UIPopoverContent,
  PopoverDescription,
  PopoverTitle as UIPopoverTitle,
  PopoverTrigger,
} from "@ui-sdk/react/popover";
import { use, useState, type ComponentProps, type CSSProperties, type ReactNode } from "react";
import { cn } from "@/lib/utils";

import { GlassContext, GlassPlaceContext } from "./glass";
import { PopupScope } from "./glass-scope";
import { POPUP_CLEARANCE } from "./popup-clearance";

/** Popover. In glass mode it is made of the kit's glass (`PopupScope`): GlassPopover out of a button on its own, else a card. */
export function Popover(props: ComponentProps<typeof UIPopover>) {
  return (
    <PopupScope kind="popover">
      <UIPopover {...props} />
    </PopupScope>
  );
}
export { PopoverTrigger, PopoverClose, PopoverDescription };

/**
 * A popover that opens upward (the toolbar is at the bottom on phones) stands
 * on its bottom edge. ui-sdk places it by its top and re-measures a frame or
 * two after its content changes height, so for those frames it would grow
 * downward over its trigger and then jump back up. This moves the top in the
 * same frame the height changes, before anything is painted; ui-sdk then
 * arrives at the same position. Each time ui-sdk moves it, that place is
 * remembered, so a later height change is measured from where it really
 * stands and not from an older spot.
 */
function standOnBottomEdge(el: HTMLElement | null) {
  if (!el || typeof ResizeObserver === "undefined") return;
  let lastHeight = 0;
  let lastBottom = NaN;
  const remember = (top: number, height: number) => {
    lastHeight = height;
    lastBottom = top + height;
  };
  const stand = () => {
    let top = parseFloat(el.style.top);
    const height = el.offsetHeight;
    // Still where it was before its height changed (ui-sdk has not re-placed it yet): keep the bottom edge put.
    const notYetMoved = lastHeight > 0 && height !== lastHeight && Math.abs(top + lastHeight - lastBottom) < 2;
    if (notYetMoved && el.getAttribute("data-side") === "top") {
      top = lastBottom - height;
      el.style.top = `${top}px`;
    }
    remember(top, height);
  };
  const observer = new ResizeObserver(stand);
  // Its content changed (a row came or went): it stands on its bottom edge from that moment, before
  // anything reads the page for the next frame (the glass measures its surface at the start of the
  // frame, ahead of the resize observer, and drew it a frame where it is not).
  const content = new MutationObserver(() => {
    if (lastHeight > 0 && el.getAttribute("data-side") === "top") stand();
  });
  // Only when it was really moved: its style is also written for other reasons (glass writes its
  // motion there on every frame, ui-sdk writes the same place again), and measuring its height
  // each time made the browser work out the page's styles again, several times a frame. A real
  // move is measured afresh: ui-sdk may have re-placed it for a height the observer above has not
  // seen yet. (A move of less than a pixel is the glass putting it on the pixel the browser's own
  // anchoring would have: its height is the one already known.)
  let lastTop = el.style.top;
  const moved = new MutationObserver(() => {
    const top = el.style.top;
    if (top === lastTop) return;
    // (Nor while it closes: it follows its button out, at the height it already has.)
    const small = lastHeight > 0 && (Math.abs(parseFloat(top) - parseFloat(lastTop)) < 1 || el.hasAttribute("data-ending-style"));
    lastTop = top;
    remember(parseFloat(top), small ? lastHeight : el.offsetHeight);
  });
  observer.observe(el);
  moved.observe(el, { attributeFilter: ["style"] });
  content.observe(el, { childList: true, subtree: true });
  return () => {
    observer.disconnect();
    moved.disconnect();
    content.disconnect();
  };
}

/**
 * The side of its button a popover opened on: above when there is no room below (phones, where the
 * toolbar is at the bottom), else below. Returns `[side, watchSide]`: pass `side` to PopoverContent
 * and `watchSide` as the ref of an element inside it. The side is kept while the popover is open, so
 * content that grows or shrinks never tips it over to the other side, and it is found afresh each
 * time the popover opens. A menu with tabs puts its tab row on the side it actually stands on
 * (`group-data-[side=top]`), the edge that stays put.
 */
export function useOpenedSide(open: boolean) {
  const [opened, setOpened] = useState<"top" | "bottom">();
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setOpened(undefined);
  }
  const watchSide = (el: HTMLElement | null) => {
    const popup = el?.closest<HTMLElement>(".gs-popover");
    if (!popup) return;
    const lock = () => {
      const side = popup.dataset.side;
      if (side === "top" || side === "bottom") setOpened((locked) => locked ?? side);
    };
    lock();
    const observer = new MutationObserver(lock);
    observer.observe(popup, { attributeFilter: ["data-side"] });
    return () => observer.disconnect();
  };
  return [opened ?? "bottom", watchSide] as const;
}

/**
 * One row of a popover's content (its tab row, its cards), for the glass: where the popover grows out
 * of a toolbar, its rows come in once the glass has opened, one after another (`place`: its turn,
 * the top row first), as a menu's items do. Nothing in the other themes. Put it on an element with
 * no transition of its own on opacity or translate.
 */
export function glassRow(place: number) {
  return { "data-glass-row": "", style: { "--glass-i": place } as CSSProperties };
}

/**
 * An `initialFocus` for a popover that opens on a filled text field the learner nudges rather than
 * retypes (a stepper's number): focus lands with the caret at the end and nothing selected. ui-sdk
 * selects a filled text field right after giving it initial focus, which on a phone shows the
 * selection highlight and menu; this puts the caret back once it has, before anything is painted.
 * Fields meant to be retyped (a node's label) keep ui-sdk's selection: don't use this there.
 */
export function focusWithCaretAtEnd(field: () => HTMLInputElement | null | undefined) {
  return () => {
    const el = field();
    if (el) {
      queueMicrotask(() => {
        if (el.ownerDocument.activeElement === el) el.setSelectionRange(el.value.length, el.value.length);
      });
    }
    return el;
  };
}

/**
 * PopoverContent — raised panel with the skin's texture; animates via starting/ending styles. In
 * glass mode its surface is the kit's glass: GlassPopover's, lying edge on edge with its button,
 * or a card (from a toolbar's key, or at a point on the graph).
 */
export function PopoverContent({ className, sideOffset = 10, children, ...props }: ComponentProps<typeof UIPopoverContent>) {
  const glass = use(GlassContext);
  // A popover anchored to a point (edge / node popups) has no toolbar plate to clear.
  const clearance = props.anchor ? 0 : POPUP_CLEARANCE;
  if (!glass) {
    return (
      <UIPopoverContent
        ref={standOnBottomEdge}
        sideOffset={Number(sideOffset) + clearance}
        className={cn("gs-popover gs-panel", className as string)}
        {...props}
      >
        {children}
      </UIPopoverContent>
    );
  }
  const point = !!props.anchor && !(typeof Element !== "undefined" && props.anchor instanceof Element) && typeof props.anchor !== "function";
  // The point itself, where the anchor is one (the tapped spot of an edge, a node): the glass grows out of it.
  const at = point && "x" in (props.anchor as object) ? (props.anchor as { x: number; y: number }) : undefined;
  return (
    <glass.Surface kind="popover" point={point} at={at}>
      {({ props: { sideOffset: over, ...surface }, glass: layer }) => (
        <UIPopoverContent
          ref={standOnBottomEdge}
          sideOffset={over ?? Number(sideOffset) + clearance}
          className={cn("gs-popover gs-panel", className as string)}
          {...surface}
          {...props}
        >
          {layer}
          <GlassPlaceContext value="surface">
            <div data-glass-list="">{children as ReactNode}</div>
          </GlassPlaceContext>
        </UIPopoverContent>
      )}
    </glass.Surface>
  );
}

export function PopoverTitle({ className, ...props }: ComponentProps<typeof UIPopoverTitle>) {
  return <UIPopoverTitle className={cn("gs-popover-title", className as string)} {...props} />;
}

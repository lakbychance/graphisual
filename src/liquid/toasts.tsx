/**
 * The Liquid theme's notifications: the kit's own toaster (frosted panes that pile up, open into a
 * list and are swiped away), in the corner the app's notifications have always had. While it is on
 * the page it takes over what the app says (`src/utils/toast.ts`): the same words, ids, buttons and
 * time on screen. The page stays still as one arrives (the owner's decision: no lean).
 *
 * On a phone they come in at the top, as iOS's banners do (the owner's decision, 2026-12-18): upright,
 * across the top below the Settings key; on its side, at the top of the graph's area, on its left,
 * below the toolbar and the "Select…" hint and as narrow as the room beside a run's Notebook
 * (`SIDEWAYS`; set it to null to put them back in the bottom corner there). Elsewhere they keep
 * their corner.
 */
import { useLayoutEffect } from "react";
import { createToaster, GlassToaster } from "@/components/liquid-glass/glass-toast";
import { takeToasts, type ToastStand } from "@/utils/toast";
import { useIsPhone, useIsShortWindow } from "@/hooks/useMediaQuery";

/** As long on screen as the app's notifications are in every other theme. */
const SHOWN_MS = 4000;
const toaster = createToaster({ duration: SHOWN_MS });

/** From the top of the safe area on an upright phone: past the Settings key (16 px down at least, 48 tall), with a gap. */
const UPRIGHT_TOP = 72;
/**
 * On a phone on its side: from the top of the safe area, past the toolbar (20 px down, 52 tall) and
 * the hint under it (to 128 px down), with a gap; from the left edge; and the width class that keeps
 * the stack left of a run's Notebook (`liquid.css`).
 */
const SIDEWAYS: { top: number; className: string } | null = { top: 136, className: "lq-toasts-aside" };

const STAND: ToastStand = {
  show: (kind, message, { id, action, onDismiss, onAutoClose }) => {
    toaster({
      id,
      type: kind,
      title: message,
      action: action && { label: action.label, onAction: action.onClick },
      onDismiss: (details) => (details.reason === "timeout" ? onAutoClose : onDismiss)?.(),
    });
  },
  dismiss: (id) => toaster.dismiss(id),
};

export function LiquidToasts() {
  const phone = useIsPhone();
  // (A phone on its side: short and wide, where a run's Notebook stands the full height beside the graph.)
  const short = useIsShortWindow() && phone;
  const sideways = short && SIDEWAYS !== null;
  useLayoutEffect(() => {
    takeToasts(STAND);
    return () => takeToasts(null);
  }, []);
  return (
    // (The kit's utility classes apply inside this tree only: `kit-utilities.css`.)
    <div data-glass-kit="" style={{ display: "contents" }}>
      <GlassToaster
        toaster={toaster}
        side={sideways || (phone && !short) ? "top" : "bottom"}
        align={sideways ? "start" : "end"}
        sideOffset={sideways ? SIDEWAYS?.top : phone && !short ? UPRIGHT_TOP : undefined}
        className={sideways ? SIDEWAYS?.className : undefined}
        gather={false}
        aria-label="Notifications"
      />
    </div>
  );
}

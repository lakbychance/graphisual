/**
 * The Liquid theme's notifications: the kit's own toaster (frosted panes that pile up, open into a
 * list and are swiped away), in the corner the app's notifications have always had. While it is on
 * the page it takes over what the app says (`src/utils/toast.ts`): the same words, ids, buttons and
 * time on screen. The page stays still as one arrives (the owner's decision: no lean).
 */
import { useLayoutEffect } from "react";
import { createToaster, GlassToaster } from "@/components/liquid-glass/glass-toast";
import { takeToasts, type ToastStand } from "@/utils/toast";

/** As long on screen as the app's notifications are in every other theme. */
const SHOWN_MS = 4000;
const toaster = createToaster({ duration: SHOWN_MS });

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
  useLayoutEffect(() => {
    takeToasts(STAND);
    return () => takeToasts(null);
  }, []);
  return (
    // (The kit's utility classes apply inside this tree only: `kit-utilities.css`.)
    <div data-glass-kit="" style={{ display: "contents" }}>
      <GlassToaster toaster={toaster} side="bottom" align="end" gather={false} aria-label="Notifications" />
    </div>
  );
}

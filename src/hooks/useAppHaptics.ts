import { useWebHaptics } from "web-haptics/react";
import { useEffect, useRef, useState } from "react";

/**
 * The app's haptics, with one identity for the life of the component. Callbacks built on them (an
 * edge's click handler, say) are passed to every edge and node, so if this object changed on each
 * render, every edge and node would be redrawn with it. `useWebHaptics` returns a new object on
 * every render, so the object here is made once and calls through to the latest library functions.
 */
export function useAppHaptics() {
  const { trigger, cancel } = useWebHaptics();
  const latest = useRef({ trigger, cancel });
  useEffect(() => {
    latest.current = { trigger, cancel };
  });

  const [haptics] = useState(() => ({
    destroy: () => latest.current.cancel(),
    light: () => latest.current.trigger("light"),
    medium: () => latest.current.trigger("medium"),
    selection: () => latest.current.trigger("selection"),
    success: () => latest.current.trigger("success"),
    warning: () => latest.current.trigger("warning"),
    error: () => latest.current.trigger("error"),
  }));
  return haptics;
}

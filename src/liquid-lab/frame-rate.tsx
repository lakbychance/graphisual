/**
 * A frame-rate readout for the glass lab, for the owner to read a number off a phone: frames drawn
 * in the last second and the longest frame among them. Only with `?fps` in the address. It counts
 * its own animation frames (the browser runs them as often as it draws) and writes the numbers
 * straight into its text twice a second, so it costs the page next to nothing. The glass leaves it
 * out of its picture of the page (`data-glass-skip`).
 */
import { useEffect, useRef, type CSSProperties } from "react";

/**
 * Its look, inline from the theme's tokens: classes of its own would land in the app's stylesheet,
 * which every page loads.
 */
const STYLE: CSSProperties = {
  position: "fixed",
  top: "max(0.5rem, env(safe-area-inset-top))",
  right: "max(0.5rem, env(safe-area-inset-right))",
  zIndex: 50,
  pointerEvents: "none",
  padding: "0.25rem 0.5rem",
  borderRadius: "0.375rem",
  background: "var(--color-surface)",
  color: "var(--color-text)",
  font: "0.75rem/1rem var(--font-mono)",
};

/** `style`: where it sits, over its own (top right). */
export function FrameRate({ style }: { style?: CSSProperties } = {}) {
  const text = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let raf = 0;
    let last = 0;
    let shown = 0;
    const frames: { at: number; took: number }[] = [];
    const tick = (now: number) => {
      if (last) frames.push({ at: now, took: now - last });
      last = now;
      while (frames.length && frames[0].at < now - 1000) frames.shift();
      if (now - shown >= 500 && text.current) {
        shown = now;
        const worst = frames.reduce((most, f) => Math.max(most, f.took), 0);
        text.current.textContent = `${frames.length} fps · worst ${Math.round(worst)} ms`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div
      ref={text}
      data-glass-skip=""
      aria-hidden
      style={style ? { ...STYLE, ...style } : STYLE}
    >
      …
    </div>
  );
}

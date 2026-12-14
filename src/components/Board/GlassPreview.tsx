import { Check, Gauge, Sparkles } from "lucide-react";
import { useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { MenuCheckboxItem, MenuGroup, MenuGroupLabel, MenuItemIcon, MenuItemIndicator, MenuSeparator } from "@/components/ui-sdk";
import { FrameRate } from "@/liquid-lab/frame-rate";
import {
  forcedOn, glassPreview, glassRenderer, GPU_FAILED_KEY, rendererDetail, rendererStatus, restartGlass, setGlassPreview, watchGlassPreview, watchGlassRenderer,
} from "@/theme/glassPreview";
import { liquidPageHeld } from "@/theme/liquidEntry";

/** The status line's look, inline from the theme's tokens (classes of its own would land in the app's stylesheet, which every build loads): under its switch's label. */
const STATUS: CSSProperties = { margin: "-4px 0 0", padding: "0 8px 6px 32px", fontSize: "11px", lineHeight: "16px", color: "var(--color-text-muted)" };
/** The technical line under it (what the browser said went wrong): smaller, in the code font, wrapping anywhere. */
const DETAIL: CSSProperties = { margin: "-4px 0 0", padding: "0 8px 6px 32px", font: "10px/14px var(--font-mono)", color: "var(--color-text-muted)", overflowWrap: "anywhere" };

/**
 * Liquid's preview switches in its Settings menu, for the owner to try on a phone (builds with
 * `__LIQUID_THEME__` only: the caller asks that first): "New graphics" (the glass drawn with WebGPU)
 * with a line saying what this device actually draws with, and the "Smoothness meter".
 */
export function GlassPreviewItems() {
  const prefs = useSyncExternalStore(watchGlassPreview, glassPreview);
  const renderer = useSyncExternalStore(watchGlassRenderer, glassRenderer);
  const forced = forcedOn();
  const on = forced || prefs.newGraphics;
  const setNewGraphics = (next: boolean) => {
    // (Turned on by hand, the new graphics are tried again even if they failed in this tab.)
    try {
      if (next) sessionStorage.removeItem(GPU_FAILED_KEY);
    } catch {
      /* (No storage.) */
    }
    setGlassPreview({ newGraphics: next });
    // The glass starts afresh with the other drawing (in a worker again, even if that failed earlier
    // in this tab); the page is held meanwhile, the graph stays.
    restartGlass(true);
  };
  return (
    <>
      <MenuSeparator />
      <MenuGroup>
        <MenuGroupLabel>Preview</MenuGroupLabel>
        <MenuCheckboxItem value="new-graphics" checked={on} disabled={forced} onCheckedChange={setNewGraphics}>
          <MenuItemIcon><Sparkles aria-hidden="true" /></MenuItemIcon>
          New graphics
          <MenuItemIndicator><Check className="h-3.5 w-3.5" aria-hidden="true" /></MenuItemIndicator>
        </MenuCheckboxItem>
        <div role="status" data-glass-preview-status="" style={STATUS}>
          {rendererStatus(on, renderer)}
        </div>
        {rendererDetail(on, renderer) && (
          <div data-glass-preview-detail="" style={DETAIL}>
            {rendererDetail(on, renderer)}
          </div>
        )}
        <MenuCheckboxItem value="smoothness-meter" checked={prefs.meter} onCheckedChange={(meter) => setGlassPreview({ meter })}>
          <MenuItemIcon><Gauge aria-hidden="true" /></MenuItemIcon>
          Smoothness meter
          <MenuItemIndicator><Check className="h-3.5 w-3.5" aria-hidden="true" /></MenuItemIndicator>
        </MenuCheckboxItem>
        <div data-glass-preview-meter-note="" style={STATUS}>On in every theme; turn off here</div>
      </MenuGroup>
    </>
  );
}

/**
 * Liquid's Settings menu scrolls inside its glass where the window is too short for it (a phone on
 * its side): the glass's popup lets nothing scroll itself, so its content does, held to the height
 * the menu's list has (the room the window gives the menu). The list's glass cuts off the menu's
 * padding at its foot; the scroller ends with as much room, given back outside so a menu that fits
 * keeps its height.
 */
const SCROLL: CSSProperties = { maxHeight: "inherit", overflowY: "auto", overscrollBehavior: "contain", paddingBottom: "var(--menu-pad)", marginBottom: "calc(-1 * var(--menu-pad))" };
/** Once scrolled, the rows passing out at the top fade away rather than show a cut sliver. */
const FADE = "linear-gradient(to bottom, transparent, #000 12px)";
export function GlassPreviewScroll({ children }: { children?: ReactNode }) {
  return (
    <div style={SCROLL} onScroll={(event) => void (event.currentTarget.style.maskImage = event.currentTarget.scrollTop > 0 ? FADE : "")}>
      {children}
    </div>
  );
}

/**
 * Keeps Liquid's Settings menu open while the page is held for the glass to start afresh (a tap on
 * the switch): a tap meanwhile lands on the held picture of the page, outside the menu, and is let
 * go, also when the picture goes away before the finger comes up.
 */
export function keepOpenWhileHeld(open: boolean, details: { reason: string; cancel: () => void }) {
  if (!open && liquidPageHeld() && (details.reason === "outside-press" || details.reason === "focus-out" || details.reason === "window-blur")) details.cancel();
}

/**
 * The frame-rate readout, while Liquid's "Smoothness meter" is on (in every theme, to compare): a
 * slim line in the strip along the window's foot that the app leaves empty, below every bar, panel
 * and sheet (which keep at least 0.75rem, or the safe area, from the foot) and below where a graph
 * is fitted (clear of the bars). Inside the safe area there, above the home indicator, and at the
 * left, away from it. Under everything else.
 */
const METER: CSSProperties = {
  top: "auto",
  right: "auto",
  left: "max(0.75rem, env(safe-area-inset-left))",
  bottom: "max(1px, calc(env(safe-area-inset-bottom) - 13px))",
  zIndex: 1,
  padding: "0 0.25rem",
  borderRadius: "0.25rem",
  font: "10px/11px var(--font-mono)",
};
export function SmoothnessMeter() {
  const prefs = useSyncExternalStore(watchGlassPreview, glassPreview);
  return prefs.meter ? <FrameRate style={METER} /> : null;
}

/**
 * Liquid glass for our controls: the Liquid Glass kit (`components/liquid-glass`, MIT) brought to the
 * ui-sdk wrappers. A lazily loaded chunk with its own stylesheet; nothing in it reaches a page that
 * does not load it.
 *
 * Inside `<LiquidGlass>` the wrappers take their glass path (`GlassContext`): each toolbar is one
 * body of the kit's clear glass (its button group's model), bending the board behind it, swelling
 * under the pointer and moving on the kit's springs, with our own key caps and press physics
 * stepping aside (`liquid.css`). The board is painted into the glass by our own renderer, and the
 * glass takes a new picture of it whenever it changes (`board-backdrop.ts`). All the glass reads
 * one picture of the page, taken again only when something behind it changes (`page-picture.ts`).
 */
import "./liquid.css";
import { useEffect, type ReactNode } from "react";
import { setElementPainter } from "@/components/liquid-glass/dom-snapshot";
import { backdropChanged, GlassLayer, setPagePicture } from "@/components/liquid-glass/glass-layer";
import { GlassContext, type GlassKit } from "@/components/ui-sdk/glass";
import { paintBoard, watchBoard } from "./board-backdrop";
import { pagePicture, repicture, watchPage } from "./page-picture";

/** A toolbar's body: clear glass, the kit's own optics, springs and pull. */
function BarGlass() {
  return <GlassLayer material="clear" />;
}

const KIT: GlassKit = { Layer: BarGlass };

/**
 * The app's cascade layers, in the app stylesheet's order. The kit's CSS (`GLASS_CSS`) puts a rule in
 * `components`, and React places it at the top of the page's head, before the app stylesheet: it
 * would declare `components` first, below Tailwind's `base`, whose reset would then beat every
 * component rule. Declared here first (React keeps styles of one precedence in order), the order
 * stays the app's own.
 */
const LAYERS = "@layer ui-sdk, properties, theme, base, components, utilities, physics;";

export function LiquidGlass({ children }: { children: ReactNode }) {
  useEffect(() => {
    setElementPainter(paintBoard);
    const unwatchPage = watchPage();
    setPagePicture(pagePicture);
    const stop = watchBoard(() => {
      repicture();
      backdropChanged();
    });
    return () => {
      stop();
      setPagePicture(null);
      unwatchPage();
      setElementPainter(null);
    };
  }, []);
  return (
    <GlassContext value={KIT}>
      <style href="liquid-glass-layers" precedence="default">
        {LAYERS}
      </style>
      {children}
    </GlassContext>
  );
}

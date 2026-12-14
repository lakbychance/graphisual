/**
 * Liquid glass for our controls: the Liquid Glass kit (`components/liquid-glass`, MIT) brought to the
 * ui-sdk wrappers. A lazily loaded chunk with its own stylesheet; nothing in it reaches a page that
 * does not load it.
 *
 * Inside `<LiquidGlass>` the wrappers take their glass path (`GlassContext`, the kit's parts in
 * `kit.tsx`): each toolbar is one body of the kit's clear glass (its button group's model), bending
 * the board behind it, swelling under the pointer and moving on the kit's springs, with our own key
 * caps and press physics stepping aside (`liquid.css`); a button on its own is the kit's glass
 * button, segmented controls and tabs slide the kit's lens, menus, selects and popovers are the
 * kit's popups (out of their own button, or out of the whole toolbar for a toolbar's key, as the
 * kit's menu swells out of its button group), and switches, checkboxes and sliders are the kit's
 * canvas controls. The board is painted into the glass by our own renderer, and the glass takes a
 * new picture of it whenever it changes (`board-backdrop.ts`). All the glass reads
 * one picture of the page, taken again only when something behind it changes (`page-picture.ts`).
 *
 * Two ways in: `<LiquidGlass>` around a board (the glass lab), and `<LiquidTheme>` beside the app's
 * board while the Liquid theme is on. When the last of them goes, the kit's engine is shut down, so
 * a page in another theme keeps nothing of the glass.
 *
 * The Liquid theme plays every glass motion at the kit's `quick` tempo (menus in place by 250 ms,
 * gone by 200; the swell, lens, controls and spring back after a pull faster, the same motion).
 * The glass lab keeps the kit's `default` tempo, the time each motion was made with.
 *
 * The theme is never seen without its glass: the page shows only once every glass in view has drawn
 * (`ready.ts`; `src/theme/liquidEntry.ts` loads this chunk before the theme goes on the page).
 */
import "./liquid.css";
import "./kit-utilities.css";
import { useEffect, useLayoutEffect, type ReactNode } from "react";
import { setElementPainter } from "@/components/liquid-glass/dom-snapshot";
import { disposeGlassEngine, setGlassTempo } from "@/components/liquid-glass/engine";
import { backdropChanged, setPagePicture } from "@/components/liquid-glass/glass-layer";
import { GlassContext } from "@/components/ui-sdk/glass";
import { paintBoard, watchBoard } from "./board-backdrop";
import { KIT } from "./kit";
import { pagePicture, repicture, watchPage } from "./page-picture";
import { showWhenReady } from "./ready";
import { boardData, GRAPH, holeMode } from "./board-data";
import { onGlassGpuLane, retryGlassLane, sendBoard } from "@/components/liquid-glass/lane/lane";
import { freshAtlas } from "./board-data";
import { LiquidToasts } from "./toasts";

/**
 * The app's cascade layers, in the app stylesheet's order. The kit's CSS (`GLASS_CSS`) puts a rule in
 * `components`, and React places it at the top of the page's head, before the app stylesheet: it
 * would declare `components` first, below Tailwind's `base`, whose reset would then beat every
 * component rule. Declared here first (React keeps styles of one precedence in order), the order
 * stays the app's own. (`glass-kit`: the kit's own utility classes, inside its own tree: `kit-utilities.css`.)
 */
const LAYERS = "@layer ui-sdk, properties, theme, base, components, utilities, glass-kit, physics;";

/** The engine's shut-down, waiting for every glass of the commit that took the glass away to let go of it. */
let shutDown = 0;

/**
 * The glass's hold on the page while it is shown: our painter for the board, the one shared
 * picture of the page and the watch on the board. Once it ends, and every glass has let go of the
 * engine (their own effects end in the same commit), the engine is shut down; glass shown again
 * before then keeps it.
 */
function useGlassOnPage() {
  useEffect(() => {
    clearTimeout(shutDown);
    setElementPainter(paintBoard);
    const unwatchPage = watchPage();
    setPagePicture(pagePicture);
    // (`true`: the board moves frame after frame, and the glass shows each change on the frame the page does; see `backdropChanged`.)
    // (Prototype, `?glassrenderer=one`) With the WebGPU lane, what changes in the graph goes to it as data and the page is not pictured again.
    let holed = holeMode();
    const toLane = () => {
      const data = boardData();
      if (data) sendBoard(data);
    };
    const stopGpu = onGlassGpuLane((on) => {
      // (A new WebGPU worker has none of the board's sprites yet: they are painted and sent again.)
      if (on) freshAtlas();
      holed = holeMode();
      if (holed) toLane();
      repicture();
      backdropChanged(true);
    });
    const stop = watchBoard((where) => {
      const now = holeMode();
      if (now !== holed) {
        holed = now;
        if (now) toLane();
        repicture();
        backdropChanged(true);
        return;
      }
      if (now) {
        const graph = document.querySelector(GRAPH);
        const rest = [...where].filter((element) => !graph?.contains(element));
        toLane();
        if (rest.length) repicture(rest);
        backdropChanged(true);
        return;
      }
      repicture(where);
      backdropChanged(true);
    });
    return () => {
      stopGpu();
      stop();
      setPagePicture(null);
      unwatchPage();
      setElementPainter(null);
      shutDown = window.setTimeout(disposeGlassEngine);
    };
  }, []);
}

export function LiquidGlass({ children }: { children: ReactNode }) {
  useGlassOnPage();
  return (
    <GlassContext value={KIT}>
      <style href="liquid-glass-layers" precedence="default">
        {LAYERS}
      </style>
      {children}
    </GlassContext>
  );
}

/**
 * The Liquid theme's glass in the app, rendered beside the board, not around it, so that switching
 * themes never remounts the board: while it is mounted the app's wrappers take their glass path
 * (the app puts `KIT` in `GlassContext` in the same commit, so no frame has the board without its
 * glass). The page is kept from view until that glass has drawn (`showWhenReady`).
 */
export function LiquidTheme() {
  useGlassOnPage();
  useLayoutEffect(() => showWhenReady(), []);
  useEffect(() => {
    setGlassTempo("quick");
    return () => setGlassTempo("default");
  }, []);
  return (
    <>
      <style href="liquid-glass-layers" precedence="default">
        {LAYERS}
      </style>
      <LiquidToasts />
    </>
  );
}

export { KIT };

/**
 * Shuts the glass's engine down now (its worker with it), for a glass that starts afresh at once
 * (`restartLiquidGlass` in theme/liquidEntry.ts): call it once the glass has left the page.
 */
/** `retry`: the glass is tried afresh in a worker even if that failed earlier in this tab (the switch turned by hand). */
export function stopGlass(retry = false) {
  if (retry) retryGlassLane();
  clearTimeout(shutDown);
  disposeGlassEngine();
}
export { glassShown, warmGlass } from "./ready";
// (For `theme/liquidEntry.ts`, which puts the theme on the page in one go and imports nothing but this chunk.)
export { flushSync } from "react-dom";

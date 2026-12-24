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
 * (`ready.ts`; `entry.ts` loads this chunk before the theme goes on the page).
 */
import "./liquid.css";
import "./kit-utilities.css";
import { useEffect, useLayoutEffect, type ReactNode } from "react";
import { setElementPainter } from "@/components/liquid-glass/dom-snapshot";
import { disposeGlassEngine, setGlassTempo } from "@/components/liquid-glass/engine";
import { backdropChanged, setPagePicture } from "@/components/liquid-glass/glass-layer";
import { GlassContext } from "@/components/ui-sdk/glass";
import { subscribeMotion } from "@/physics/graphMotion";
import { useGraphStore } from "@/store/graphStore";
import { paintBoard, watchBoard } from "./board-backdrop";
import { KIT } from "./kit";
import { pagePicture, repicture, rewirePage, watchPage } from "./page-picture";
import { showWhenReady } from "./ready";
import { boardData, freshAtlas, graphMoved, holeMode } from "./board-data";
import { markBoard, onGlassGpuLane } from "@/components/liquid-glass/lane/lane";
import { LiquidToasts } from "./toasts";
import { watchTapSlop } from "./tap-slop";
import { voiceGlassPresses } from "./sounds";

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
    // Once the lane has WebGPU ready, what changes in the graph goes to it as data (made once a
    // frame of the glass, as it begins: `markBoard`), and the page is not pictured again for it.
    let holed = holeMode();
    const toLane = () => markBoard(boardData);
    /** The lane starts or stops drawing the graph (WebGPU ready or gone, a run's marks shown or gone): every picture is taken again. */
    const switched = () => {
      board.rewire();
      rewirePage();
      if (holed) toLane();
      repicture();
      backdropChanged(true);
    };
    const switches = () => {
      const now = holeMode();
      if (now === holed) return false;
      holed = now;
      switched();
      return true;
    };
    /** The graph changed (`fromStore`: its store or its motion; otherwise its own element): only the board the lane draws has. */
    const moved = (fromStore: boolean) => {
      if (switches() || !holed || !graphMoved(fromStore)) return;
      toLane();
      backdropChanged(true);
    };
    const board = watchBoard((where, inGraph) => {
      if (switches()) return;
      if (holed) {
        // The graph's own changes are its store's and its motion's (heard below), and its element's.
        if (where.size) {
          toLane();
          repicture(where);
          backdropChanged(true);
        } else if (inGraph.size) moved(false);
        return;
      }
      repicture(where.size ? (inGraph.size ? [...where, ...inGraph] : where) : inGraph);
      backdropChanged(true);
    }, () => holed);
    const stopGpu = onGlassGpuLane((on) => {
      // (A new WebGPU worker has none of the board's sprites yet: they are painted and sent again.)
      if (on) freshAtlas();
      holed = holeMode();
      switched();
    });
    // (Only what the board draws: the graph, its selected nodes and edge, a run's states and its input.
    // Any other change to a run, such as its mode or its step, may only show or hide its marks, and
    // a new zoom stops the lane drawing the canvas renderer's graph for a while: `holeMode`.)
    const stopStore = useGraphStore.subscribe((now, was) => {
      const a = now.selection, b = was.selection, v = now.visualization, w = was.visualization;
      if (now.data !== was.data || a.nodeIds !== b.nodeIds || a.focusedEdge !== b.focusedEdge || v.trace !== w.trace || v.input !== w.input) moved(true);
      else if (v !== w || now.viewport.zoom !== was.viewport.zoom) switches();
    });
    const stopMotion = subscribeMotion(() => moved(true));
    if (holed) toLane();
    return () => {
      stopMotion();
      stopStore();
      stopGpu();
      board.stop();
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
  // A finger's tap beside a control on glass reaches it (44 px areas, as iOS has them).
  useEffect(() => watchTapSlop(), []);
  useEffect(voiceGlassPresses, []);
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
/** What the theme engine renders beside the board, and puts in the controls' socket, while the Liquid theme is on (`theme.ts`). */
export { LiquidTheme as Part, KIT as socket };

export { glassShown, warmGlass } from "./ready";
// (For `entry.ts`, which puts the theme on the page in one go and imports nothing but this chunk.)
export { flushSync } from "react-dom";

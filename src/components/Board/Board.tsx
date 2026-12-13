import { useRef, useCallback, useEffect, useLayoutEffect, useState, type ComponentProps } from "react";
import { useIsDesktop, useIsPhone, useIsShortWindow } from "../../hooks/useMediaQuery";
import { GraphRenderer, type GraphRendererHandle } from "../GraphRenderer";
import { algorithmRegistry } from "../../algorithms";
import { Button, Toolbar, useFrost } from "@/components/ui-sdk";
import { IconAction } from "../ui/icon-action";
import { Undo2, Redo2 } from "lucide-react";
import { useGraphStore, selectStepIndex, selectStepRun, selectIsPlaying, selectCanUndo, selectCanRedo, selectIsInStepMode, selectCanStepForward, selectCanStepBackward } from "../../store/graphStore";
import { useSettingsStore } from "../../store/settingsStore";
import { useGraphActions, useGraphKeyboardShortcuts } from "../../hooks/useGraphActions";
import { useAutoPlay } from "../../hooks/useAutoPlay";
import { useAlgorithmFromUrl } from "../../hooks/useAlgorithmFromUrl";
import { useNewGraphFit, usePanelFit, usePhoneCloseFit } from "../../hooks/useRunFit";
import { VisualizationState } from "../../constants/visualization";

import { MainToolbar } from "./MainToolbar";
import { MobileControls } from "./MobileControls";
import { ThemeSelector } from "./ThemeSelector";
import { AlgorithmHint } from "./AlgorithmHint";
import { StepControls } from "./StepControls";
import { KeyboardShortcuts } from "./KeyboardShortcuts";
import { ZoomControls } from "./ZoomControls";
import { Notebook } from "./Notebook";
import { NotebookSheet } from "./NotebookSheet";
import { TextPanel } from "./TextPanel";
import { AnimatePresence, useIsPresent, useReducedMotion } from "motion/react";
import * as m from "motion/react-m";

/**
 * A bar that comes and goes over the graph (the step keys, the notebook), which the run fit keeps clear
 * of (`data-run-fit-avoid`, its value given as `avoid`) only while it is here: once it is leaving, its
 * exit still playing (a phone turned, swapping the notebook's sheet for its side panel), it no longer counts.
 */
function AvoidedBar({ avoid, ...props }: ComponentProps<typeof m.div> & { avoid: string }) {
  const present = useIsPresent();
  return <m.div data-run-fit-avoid={present ? avoid : undefined} {...props} />;
}

export const Board = () => {
  const visualizationAlgorithm = useGraphStore((state) => state.visualization.algorithm);
  const visualizationState = useGraphStore((state) => state.visualization.state);
  const visualizationInput = useGraphStore((state) => state.visualization.input);
  const hasNodes = useGraphStore((state) => state.data.nodes.length > 0);
  const stepIndex = useGraphStore(selectStepIndex);
  const stepRun = useGraphStore(selectStepRun);
  const isPlaying = useGraphStore(selectIsPlaying);
  const canUndo = useGraphStore(selectCanUndo);
  const canRedo = useGraphStore(selectCanRedo);
  const isInStepMode = useGraphStore(selectIsInStepMode);
  const canStepForward = useGraphStore(selectCanStepForward);
  const canStepBackward = useGraphStore(selectCanStepBackward);

  const isVisualizing = visualizationState === VisualizationState.RUNNING;
  const showNotebook = isInStepMode && stepIndex >= 0 && stepRun.ends.length > 0;

  const theme = useSettingsStore((state) => state.theme);
  const setTheme = useSettingsStore((state) => state.setTheme);

  const graphRendererRef = useRef<GraphRendererHandle>(null);

  useAutoPlay();
  useAlgorithmFromUrl();

  const execute = useGraphActions();
  useGraphKeyboardShortcuts(execute.handleKeyDown);

  const isDesktop = useIsDesktop();
  // The notebook sits beside the graph on desktop and in a short window (a phone on its side), and
  // under it on an upright phone. In a short window it takes the full height, and the toolbar and
  // the settings corner it would cover wait for the run to end.
  const isShortWindow = useIsShortWindow();
  const notebookBeside = isDesktop || isShortWindow;
  // On an upright phone the notebook is a sheet along the bottom, its step keys still along the top; a
  // phone on its side keeps the full-height side panel (D36).
  const isPhone = useIsPhone();
  const notebookSheet = isPhone && !isShortWindow;
  const runHidesToolbar = isInStepMode && (!isDesktop || isShortWindow);
  // Run it is for the side panel on desktop and wide windows; phones (upright, or on their side) only
  // watch for now (D8).
  const runItHere = isDesktop && !isShortWindow;
  const runningItYourself = useGraphStore((state) => state.visualization.runIt !== null);
  // The board's page never scrolls as a whole (globals.css): the page's element says the board is on it.
  useLayoutEffect(() => {
    document.documentElement.setAttribute("data-board", "");
    return () => document.documentElement.removeAttribute("data-board");
  }, []);
  useEffect(() => {
    if (!runItHere && runningItYourself) useGraphStore.getState().setRunItMode(false);
  }, [runItHere, runningItYourself]);

  // The notebook slides in from its edge (none with reduced motion).
  const reduceMotion = useReducedMotion();
  const enter = reduceMotion ? {} : { x: 12 };
  // In glass, the Notebook's and the edge list's docks are frosted glass, and their panels step aside.
  const [frost, frostGlass] = useFrost();

  // The edge list: the one panel beside the canvas outside a run (the notebook has its place during one).
  // Phones have none: the graph is edited on the canvas (D89). Becoming a phone (a window narrowed, a
  // tablet turned) closes it, and closing hands over anything still typed.
  const [textOpen, setTextOpen] = useState(false);
  if (isPhone && textOpen) setTextOpen(false);
  const showText = textOpen && !isVisualizing;
  // While it is open the graph keeps clear of it, as it does of the notebook during a run.
  usePanelFit(showText);
  // Closed by the window becoming a phone, the graph (with anything typed) fits the phone once.
  usePhoneCloseFit(showText, isPhone);
  const textButtonRef = useRef<HTMLButtonElement>(null);
  const closeText = useCallback(() => {
    setTextOpen(false);
    textButtonRef.current?.focus();
  }, []);

  const scrubTo = useCallback((index: number) => {
    const store = useGraphStore.getState();
    store.stopAutoPlay();
    store.jumpToStep(index);
  }, []);

  const stepControls = (bare: boolean) => (
    <StepControls
      bare={bare}
      stepIndex={stepIndex}
      totalSteps={stepRun.ends.length}
      isPlaying={isPlaying}
      canStepBackward={canStepBackward}
      canStepForward={canStepForward}
      onJumpToStart={execute.jumpToStart}
      onStepBackward={execute.stepBackward}
      onStepForward={execute.stepForward}
      onJumpToEnd={execute.jumpToEnd}
      onTogglePlay={execute.togglePlay}
      onStop={execute.stopVisualization}
    />
  );

  const getAlgorithmHintText = () => {
    const algo = algorithmRegistry.get(visualizationAlgorithm?.key || "");
    const hints = algo?.metadata.inputStepHints || [];
    if (visualizationInput?.startNodeId !== -1 && visualizationInput?.endNodeId === -1) {
      return hints[1] || "";
    }
    return hints[0] || "";
  };
  // An algorithm that starts on pick has no hint: nothing waits for a tap (D80)
  const showHint = Boolean(visualizationAlgorithm?.key && visualizationAlgorithm.key !== "select" && !isVisualizing && getAlgorithmHintText());

  // A generated graph stays whole on screen when the phone turns, until the learner moves the view; on
  // a phone on its side it keeps clear of the hint too (D106).
  useNewGraphFit(showText, showHint);

  const handleSkipToGraph = useCallback(() => {
    const { data, selectNode } = useGraphStore.getState();
    const orderedNodeIds = [...data.stackingOrder];
    if (orderedNodeIds.length > 0) {
      const topmostNodeId = orderedNodeIds[orderedNodeIds.length - 1];
      selectNode(topmostNodeId);
      const currentRenderMode = useSettingsStore.getState().renderMode;
      if (currentRenderMode === "canvas") {
        graphRendererRef.current?.getCanvasGraphRef()?.getCanvasElement()?.focus();
      } else {
        graphRendererRef.current?.getGraphRef()?.getSvgElement()?.focus();
      }
    }
  }, []);

  return (
    <>
      <main className="h-dvh w-screen relative overflow-hidden">
        {/* Skip link for keyboard navigation - first in tab order, only if nodes exist */}
        {hasNodes && (
          <Button variant="skipLink" onClick={handleSkipToGraph}>
            Skip to graph
          </Button>
        )}

        {/* Background color */}
        <div className="absolute inset-0 pointer-events-none canvas-surface" />

        {/* Toolbar - Bottom on mobile, Top on desktop */}
        {/* DOM order: Toolbar first for natural tab order (toolbar → graph → other controls) */}
        {/* On phones and in short windows the notebook takes its place during a step-mode run (everything in it waits for the run to end) */}
        <div data-run-fit-avoid className={`${runHidesToolbar ? "hidden " : ""}fixed z-50 bottom-[max(0.75rem,env(safe-area-inset-bottom))] md:bottom-auto md:top-5 left-1/2 -translate-x-1/2 w-max max-w-[calc(100vw-2rem)] flex flex-col gap-2`}>
          {!isDesktop && (
            <MobileControls
              onUndo={execute.undo}
              onRedo={execute.redo}
              onDeleteSelectedNodes={execute.deleteSelectedNodes}
              onZoomIn={execute.zoomIn}
              onZoomOut={execute.zoomOut}
              onZoomReset={execute.resetZoom}
            />
          )}
          <MainToolbar graphRendererRef={graphRendererRef} textOpen={showText} onToggleText={() => setTextOpen(!textOpen)} textButtonRef={textButtonRef} onTidy={execute.tidy} />
        </div>

        {/* Step controls - along the top on upright phones; elsewhere they sit in the notebook's head */}
        {/* DOM order: After main toolbar for natural tab flow during step mode */}
        <AnimatePresence>
          {isInStepMode && !notebookBeside && (
            <AvoidedBar
              avoid=""
              initial={{ opacity: 0, y: -8, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -8, filter: "blur(4px)" }}
              transition={{ duration: 0.2, ease: "easeOut" }}
              className="fixed z-50 top-[max(0.75rem,env(safe-area-inset-top))] left-4 right-4 min-[450px]:left-1/2 min-[450px]:right-auto min-[450px]:-translate-x-1/2"
            >
              {stepControls(false)}
            </AvoidedBar>
          )}
        </AnimatePresence>

        {/* Notebook - the step in words, then its code or state; a side panel on desktop and on a phone on its side, a sheet along the bottom on an upright phone */}
        <AnimatePresence>
          {showNotebook && (notebookSheet ? (
            <NotebookSheet key="sheet" run={stepRun} index={stepIndex} onScrub={scrubTo} />
          ) : (
            <AvoidedBar
              key="panel"
              avoid="right"
              data-place={isShortWindow ? "full-side" : "panel"}
              className="nb-dock"
              {...frost}
              initial={{ opacity: 0, ...enter }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={{ opacity: 0, ...enter }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              {frostGlass}
              <Notebook
                run={stepRun}
                index={stepIndex}
                desktop
                runItHere={runItHere}
                controls={stepControls(true)}
                shareable
                onScrub={scrubTo}
              />
            </AvoidedBar>
          ))}
        </AnimatePresence>

        {/* Edge list - the graph as text, in step with the canvas, beside it (not on phones, D89) */}
        <AnimatePresence>
          {showText && (
            <m.div
              className="tp-dock"
              {...frost}
              initial={{ opacity: 0, ...enter }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={{ opacity: 0, ...enter }}
              transition={{ duration: 0.2, ease: "easeOut" }}
            >
              {frostGlass}
              <TextPanel onClose={closeText} />
            </m.div>
          )}
        </AnimatePresence>

        {/* Full-screen Graph */}
        {/* DOM order: After toolbar/step controls for natural tab order */}
        <div className="absolute inset-0 touch-action-manipulation">
          <GraphRenderer ref={graphRendererRef} />
        </div>

        {/* Algorithm Instruction Hint - appears when algorithm is selected */}
        <AnimatePresence>
          {showHint && visualizationAlgorithm && (
            <AlgorithmHint text={getAlgorithmHintText()} algorithmName={visualizationAlgorithm.key} />
          )}
        </AnimatePresence>

        {/* Floating Zoom & Undo Controls - Desktop only */}
        <div data-run-fit-avoid className="hidden md:flex fixed bottom-[max(1rem,env(safe-area-inset-bottom))] left-[max(1rem,env(safe-area-inset-left))] z-40 gap-3">
          <Toolbar aria-label="Zoom controls">
            <ZoomControls
              onZoomIn={execute.zoomIn}
              onZoomOut={execute.zoomOut}
              onZoomReset={execute.resetZoom}
            />
          </Toolbar>

          <Toolbar aria-label="History controls">
            <IconAction label="Undo" side="top" disabled={!canUndo} onClick={execute.undo}>
              <Undo2 aria-hidden="true" />
            </IconAction>
            <IconAction label="Redo" side="top" disabled={!canRedo} onClick={execute.redo}>
              <Redo2 aria-hidden="true" />
            </IconAction>
          </Toolbar>
        </div>

        {/* Theme selector & keyboard shortcuts - Top left on mobile, bottom right on desktop */}
        {/* Below 450px the step controls span the top during a run and would only half cover it, so it hides */}
        {/* The run fit keeps the graph clear of it, except on an upright phone, where it is a small key in the corner (a generated graph keeps clear of it there too) */}
        {/* In a short window it would sit under the notebook during a step-mode run, so it waits for the run to end */}
        <div data-run-fit-avoid={notebookBeside ? "" : undefined} data-new-graph-fit-avoid className={`${isInStepMode && isDesktop && isShortWindow ? "hidden " : ""}fixed top-[max(1rem,env(safe-area-inset-top))] left-[max(1rem,env(safe-area-inset-left))] md:top-auto md:left-auto md:bottom-[max(1rem,env(safe-area-inset-bottom))] md:right-[max(1rem,env(safe-area-inset-right))] z-40 gs-toolbar gs-panel ${isInStepMode ? "max-[450px]:hidden" : ""}`}>
          <div className="hidden md:block">
            <KeyboardShortcuts />
          </div>
          <ThemeSelector
            theme={theme}
            setTheme={setTheme}
            alignDropdown={isDesktop ? "end" : "start"}
          />
        </div>
      </main>
    </>
  );
};

import { useCallback, useEffect } from "react";
import { useGraphStore, selectIsInStepMode, selectCanStepForward, selectCanStepBackward } from "../store/graphStore";
import { isModKey } from "../utils/keyboard";
import { isAnyPopupOpen, isElementInPopup, isTooltipOpen } from "../utils/dom";
import { fitTidied, tidyRoom } from "./useRunFit";
import { prepareTidy, tidyLayoutOffThread } from "../utils/graph/tidyOffThread";
import { ZOOM } from "../constants/ui";
import { VisualizationState } from "../constants/visualization";

// ---------------------------------------------------------------------------
// Shortcut config — static, lives outside the hook, never recreated
// ---------------------------------------------------------------------------

interface ShortcutConfig {
  key: string | string[];
  modKey?: boolean;
  shiftKey?: boolean;
  preventDefault?: boolean;
}

const SHORTCUTS: Record<string, ShortcutConfig> = {
  undo:                { key: "z",                       modKey: true, shiftKey: false, preventDefault: true },
  redo:                { key: ["z", "y"],                modKey: true, shiftKey: true,  preventDefault: true },
  deleteSelectedNodes: { key: ["Delete", "Backspace"],                                  preventDefault: true },
  zoomIn:              { key: ["+", "="],                modKey: true,                  preventDefault: true },
  zoomOut:             { key: "-",                       modKey: true,                  preventDefault: true },
  stepForward:         { key: ["ArrowRight", "l", "L"],                                 preventDefault: true },
  stepBackward:        { key: ["ArrowLeft",  "h", "H"],                                 preventDefault: true },
  jumpToStart:         { key: "Home",                                                    preventDefault: true },
  jumpToEnd:           { key: "End",                                                     preventDefault: true },
  togglePlay:          { key: " ",                                                       preventDefault: true },
  tidy:                { key: ["t", "T"],                modKey: false,                 preventDefault: true },
};

/** The Tidy being worked out: the graph and room it was pressed on, and which press it was. */
let tidying: { graph: string; room: string; press: number } | null = null;
let tidyPresses = 0;

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useGraphActions() {
  // All execute functions read from getState() at call time.
  // Deps are [] so they are stable for the lifetime of the component.

  const undo = useCallback(() => {
    const s = useGraphStore.getState();
    if (!s.canUndo() || s.visualization.state === VisualizationState.RUNNING) return;
    s.undo();
  }, []);

  const redo = useCallback(() => {
    const s = useGraphStore.getState();
    if (!s.canRedo() || s.visualization.state === VisualizationState.RUNNING) return;
    s.redo();
  }, []);

  const deleteSelectedNodes = useCallback(() => {
    const s = useGraphStore.getState();
    if (s.selection.nodeIds.size === 0 || s.visualization.state === VisualizationState.RUNNING) return;
    s.deleteNodes(Array.from(s.selection.nodeIds));
  }, []);

  // Tidy: the nodes move apart and the view fits them, in one glide (not during a run). When no node
  // moves, nothing happens: the view stays where the learner put it (D96). Where they go is worked
  // out off the main thread, so the page stays responsive meanwhile; if the graph, a run or the
  // screen's room changes before the answer comes, nothing moves.
  const tidy = useCallback(() => {
    const s = useGraphStore.getState();
    if (s.data.nodes.length < 2 || s.visualization.state === VisualizationState.RUNNING) return;
    const room = tidyRoom();
    const plan = s.planTidy(room);
    if (!plan) return;
    const roomSeen = JSON.stringify(room);
    // Pressed again on the same graph while it is still being worked out: the answer on its way does.
    if (tidying && tidying.graph === plan.graph && tidying.room === roomSeen) return;
    const press = ++tidyPresses;
    tidying = { graph: plan.graph, room: roomSeen, press };
    void tidyLayoutOffThread(plan.nodes, plan.edges, plan.room, plan.drawn).then(
      (to) => {
        // A later press, on a graph changed since, has taken over.
        if (tidying?.press !== press) return;
        tidying = null;
        if (JSON.stringify(tidyRoom()) !== roomSeen) return;
        const tidied = useGraphStore.getState().applyTidy(plan, to);
        if (tidied) fitTidied(tidied);
      },
      (error: unknown) => {
        if (tidying?.press === press) tidying = null;
        throw error;
      },
    );
  }, []);

  const zoomIn = useCallback(() => {
    const s = useGraphStore.getState();
    s.setViewportZoom(Math.min(s.viewport.zoom + ZOOM.STEP, ZOOM.MAX));
  }, []);

  const zoomOut = useCallback(() => {
    const s = useGraphStore.getState();
    s.setViewportZoom(Math.max(s.viewport.zoom - ZOOM.STEP, ZOOM.MIN));
  }, []);

  const resetZoom = useCallback(() => {
    const s = useGraphStore.getState();
    s.setViewportZoom(1);
    s.setViewportPan(0, 0);
  }, []);

  const deselect = useCallback(() => {
    const s = useGraphStore.getState();
    if (!selectIsInStepMode(s)) s.selectNode(null);
  }, []);

  const clearAlgorithm = useCallback(() => {
    const s = useGraphStore.getState();
    const { visualization, setVisualizationAlgorithm } = s;
    const isSelected = visualization.algorithm?.key != null && visualization.algorithm.key !== "select";
    if (isSelected && visualization.state !== VisualizationState.RUNNING) {
      setVisualizationAlgorithm(undefined);
    }
  }, []);

  // Manual stepping always pauses playback first
  const stepForward = useCallback(() => {
    const s = useGraphStore.getState();
    if (!selectCanStepForward(s)) return;
    s.stopAutoPlay();
    s.stepForward();
  }, []);

  const stepBackward = useCallback(() => {
    const s = useGraphStore.getState();
    if (!selectCanStepBackward(s)) return;
    s.stopAutoPlay();
    s.stepBackward();
  }, []);

  const jumpToStart = useCallback(() => {
    const s = useGraphStore.getState();
    if (!selectCanStepBackward(s)) return;
    s.stopAutoPlay();
    s.jumpToStep(0);
  }, []);

  const jumpToEnd = useCallback(() => {
    const s = useGraphStore.getState();
    if (!selectCanStepForward(s)) return;
    s.stopAutoPlay();
    s.jumpToStep(s.visualization.step.run.ends.length - 1);
  }, []);

  const togglePlay = useCallback(() => {
    const s = useGraphStore.getState();
    if (!selectIsInStepMode(s)) return;
    if (s.visualization.step.isAutoPlaying) {
      s.stopAutoPlay();
    } else if (selectCanStepForward(s)) {
      s.startAutoPlay();
    }
  }, []);

  const stopVisualization = useCallback(() => {
    const s = useGraphStore.getState();
    s.clearVisualization();
    s.resetVisualization();
  }, []);

  // -------------------------------------------------------------------------
  // Keyboard handler — stable with [] deps because all execute fns are stable
  // -------------------------------------------------------------------------

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    // An open popup owns Escape: ui-sdk closes it from its own document
    // listener, which skips events we have already prevented.
    if (e.key === "Escape" && (isElementInPopup(e.target as Element) || isAnyPopupOpen())) return;
    // Space on a focused button presses that button; it must not toggle play as well.
    if (e.key === " " && (e.target as Element | null)?.closest?.("button, [role='button'], a[href]")) return;
    // Arrows, Home and End move between tabs or segments while one has focus (the notebook's Code / State, Watch / Run it).
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key) && (e.target as Element | null)?.closest?.("[role='tablist'], [role='radiogroup']")) return;

    const s = useGraphStore.getState();
    const { visualization } = s;
    const isVisualizing = visualization.state === VisualizationState.RUNNING;
    const isInStepMode = selectIsInStepMode(s);
    const isAlgorithmSelected =
      visualization.algorithm?.key != null && visualization.algorithm.key !== "select";

    // Escape: priority — step mode > algorithm > deselect
    if (e.key === "Escape") {
      // Leave the event unprevented while a tooltip shows, so ui-sdk still closes it.
      if (!isTooltipOpen()) e.preventDefault();
      if (isInStepMode) stopVisualization();
      else if (isAlgorithmSelected && !isVisualizing) clearAlgorithm();
      else deselect();
      return;
    }

    const entries: Array<{
      fn: () => void;
      shortcut: ShortcutConfig;
      stepModeOnly?: boolean;
      isRedo?: boolean;
    }> = [
      { fn: undo,                shortcut: SHORTCUTS.undo },
      { fn: redo,                shortcut: SHORTCUTS.redo,           isRedo: true },
      { fn: deleteSelectedNodes, shortcut: SHORTCUTS.deleteSelectedNodes },
      { fn: zoomIn,              shortcut: SHORTCUTS.zoomIn },
      { fn: zoomOut,             shortcut: SHORTCUTS.zoomOut },
      { fn: stepForward,         shortcut: SHORTCUTS.stepForward,    stepModeOnly: true },
      { fn: stepBackward,        shortcut: SHORTCUTS.stepBackward,   stepModeOnly: true },
      { fn: jumpToStart,         shortcut: SHORTCUTS.jumpToStart,    stepModeOnly: true },
      { fn: jumpToEnd,           shortcut: SHORTCUTS.jumpToEnd,      stepModeOnly: true },
      { fn: togglePlay,          shortcut: SHORTCUTS.togglePlay,     stepModeOnly: true },
      // A letter typed in an open list or menu picks from it; it does not tidy.
      ...(isAnyPopupOpen() ? [] : [{ fn: tidy, shortcut: SHORTCUTS.tidy }]),
    ];

    for (const { fn, shortcut, stepModeOnly, isRedo } of entries) {
      // Step-mode-only shortcuts don't fire outside step mode
      if (stepModeOnly && !isInStepMode) continue;

      const { key, modKey, shiftKey, preventDefault } = shortcut;
      const keys = Array.isArray(key) ? key : [key];
      if (!keys.includes(e.key)) continue;
      if (modKey && !isModKey(e)) continue;
      if (modKey === false && isModKey(e)) continue;

      // Redo: Cmd+Shift+Z or Cmd+Y
      if (isRedo) {
        if (!(e.key === "z" && e.shiftKey) && e.key !== "y") continue;
      } else {
        if (shiftKey === true && !e.shiftKey) continue;
        if (shiftKey === false && e.shiftKey) continue;
      }

      if (preventDefault) e.preventDefault();
      fn();
      return;
    }
  }, [undo, redo, deleteSelectedNodes, zoomIn, zoomOut, stepForward, stepBackward, jumpToStart, jumpToEnd, togglePlay, tidy, stopVisualization, clearAlgorithm, deselect]);

  return {
    undo,
    redo,
    tidy,
    deleteSelectedNodes,
    zoomIn,
    zoomOut,
    resetZoom,
    deselect,
    clearAlgorithm,
    stepForward,
    stepBackward,
    jumpToStart,
    jumpToEnd,
    togglePlay,
    stopVisualization,
    handleKeyDown,
  };
}

/**
 * Registers the keyboard listener for graph actions, and starts Tidy's worker once the page is idle,
 * so the first press of Tidy does not wait for it to load.
 * Call this exactly once at the top of the component tree (Board.tsx).
 * handleKeyDown is stable, so the listener is registered once and never torn down.
 */
export function useGraphKeyboardShortcuts(handleKeyDown: (e: KeyboardEvent) => void): void {
  useEffect(() => {
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    if (typeof requestIdleCallback === "function") {
      const idle = requestIdleCallback(prepareTidy, { timeout: 3000 });
      return () => cancelIdleCallback(idle);
    }
    const later = setTimeout(prepareTidy, 1500);
    return () => clearTimeout(later);
  }, []);
}

import { useEffect } from "react";
import { useGraphStore } from "../store/graphStore";
import { algorithmRegistry } from "../algorithms";
import { VisualizationMode } from "../constants/visualization";
import { buildRun, tooBigToRun } from "../utils/visualization/buildRun";
import { sayProblem } from "../utils/visualization/sayProblem";
import { decodeStepLink, needsDestination, needsStart } from "../utils/visualization/stepLink";
import { phoneNodeLimit } from "./useMediaQuery";
import { fitNewGraph, letOpenedLinkZoomOut, OPENED_LINK_MIN_ZOOM } from "./useRunFit";
import { outgrowsLinkBox } from "../utils/graph/graphLink";

/**
 * Opens the moment a link carries (see `stepLink.ts`) on mount, and cleans the URL.
 *
 * `?algorithm=` selects the algorithm and loads the linked graph (or the algorithm's own). With
 * `from` (and `to` where the algorithm needs one) the run starts, at the linked step, as if the
 * learner had tapped the nodes and stepped there; an algorithm that starts on pick starts with or
 * without them (D80). Whatever the link cannot honour leaves the app waiting for the taps it still
 * needs, or, for an algorithm with no tap to wait for, puts the algorithm down. Without a run, a
 * graph bigger than a link's box opens with the view fitted to it (`fitNewGraph`).
 */
export function useAlgorithmFromUrl() {
  useEffect(() => {
    const moment = decodeStepLink(window.location.search);
    if (!moment) return;
    const { algorithm, graph, from, to, step } = moment;

    const store = useGraphStore.getState();
    store.setVisualizationAlgorithm({ key: algorithm, text: algorithmRegistry.get(algorithm)!.metadata.name });
    store.setVisualizationMode(VisualizationMode.MANUAL);
    store.setGraph(graph.nodes, graph.edges, graph.nodeCounter);

    // On a phone, a graph past its limit opens as it is but doesn't run (D71): the message says so.
    const tooBig = from === null ? null : tooBigToRun(graph.nodes.length, phoneNodeLimit());
    // With no tap to wait for, a run the app won't play leaves no algorithm selected, as picking it does.
    const putDown = () => {
      if (!needsStart(algorithm)) store.resetVisualization();
    };
    if (tooBig) {
      putDown();
      window.setTimeout(() => sayProblem(tooBig));
    } else if (from !== null && needsDestination(algorithm) && to === null) {
      // As after the first tap: waiting for the destination.
      store.setVisualizationInput({ startNodeId: from, endNodeId: -1 });
    } else if (from !== null) {
      const built = buildRun(algorithm, graph.nodes, graph.edges, from, to ?? undefined, { stepMode: true });
      if (built && "run" in built) {
        if (to !== null) store.setVisualizationInput({ startNodeId: from, endNodeId: to });
        // A big shared graph (D90) shows whole when its run first fits it, however far out (D99).
        if (outgrowsLinkBox(graph.nodes)) letOpenedLinkZoomOut();
        store.startVisualization(built.run);
        store.jumpToStep((step ?? 1) - 1);
      } else if (built) {
        // The message tapping these nodes would show; the algorithm stays selected for another try,
        // unless there is no tap to try again with.
        // Sent once this first render's effects are done, so the toaster is listening.
        putDown();
        window.setTimeout(() => sayProblem(built));
      }
    }

    // A graph bigger than a link's box (one shared with its own spacing, D90), with no run to keep in
    // view (a run's own fit does that), shows whole on the free canvas as a generated one does (D88):
    // it opens zoomed out, not half off screen, below the usual floor if it must (D99). Smaller ones
    // open as they always have.
    if (outgrowsLinkBox(graph.nodes) && useGraphStore.getState().visualization.step.run.ends.length === 0) fitNewGraph(OPENED_LINK_MIN_ZOOM);

    window.history.replaceState({}, "", "/");
  }, []);
}

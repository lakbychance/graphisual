import { useEffect } from "react";
import { useGraphStore } from "../store/graphStore";
import { algorithmRegistry } from "../algorithms";
import { VisualizationMode } from "../constants/visualization";
import { buildRun, tooBigToRun } from "../utils/visualization/buildRun";
import { sayProblem } from "../utils/visualization/sayProblem";
import { decodeStepLink, needsDestination, needsStart } from "../utils/visualization/stepLink";
import { phoneNodeLimit } from "./useMediaQuery";
import { fitNewGraph, isShortWindow, keepOpenedView, letOpenedLinkZoomOut, opensWhole } from "./useRunFit";
import { decodeGraphLink, outgrowsLinkBox } from "../utils/graph/graphLink";

/**
 * Opens the moment a link carries (see `stepLink.ts`) on mount, and cleans the URL.
 *
 * `?algorithm=` selects the algorithm and loads the linked graph (or the algorithm's own). With
 * `from` (and `to` where the algorithm needs one) the run starts, at the linked step, as if the
 * learner had tapped the nodes and stepped there; an algorithm that starts on pick starts with or
 * without them (D80). Whatever the link cannot honour leaves the app waiting for the taps it still
 * needs, or, for an algorithm with no tap to wait for, puts the algorithm down. A graph bigger than a
 * link's box opens with the view fitted to it (`fitNewGraph`), before any run, so that leaving the run
 * comes back to it whole (D108). So is a linked graph that would open cut off at 100% (a landing page's
 * graph on an upright phone, D113). On a phone on its side (or once turned on its side), any other graph
 * a link opens without a run is fitted as a generated one is, so it keeps clear of the algorithm's hint
 * once that shows (D106).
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

    // A graph bigger than a link's box (one shared with its own spacing, D90) shows whole on the free
    // canvas as a generated one does (D88): it opens zoomed out, not half off screen, below the usual
    // floor if it must (D99). Fitted before its run starts, it is the view the run gives back when the
    // learner leaves it (D108); the run's own fit then keeps the badges and the notebook in view.
    // Smaller ones open as they always have.
    const big = outgrowsLinkBox(graph.nodes);
    if (big) {
      // Its fits keep this floor while the graph stays as it opened (window turned, run left, D108).
      letOpenedLinkZoomOut();
      fitNewGraph();
    }
    // A linked graph (one a landing page hands over, D113) that 100% would cut off, as an upright phone
    // does, fits as a generated one does, down to the usual floors, before its run as a big one does.
    // A link to an algorithm's own graph opens as it always has (D106).
    const params = new URLSearchParams(window.location.search);
    const linked = params.has("graph") && decodeGraphLink(params.get("graph")!) !== null;
    const cropped = !big && linked && !opensWhole();
    if (cropped) fitNewGraph();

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

    // On a phone on its side the algorithm's hint would sit on a node of a graph opened at 100%: the
    // graph is fitted as a generated one is, and fits again below the hint once it shows (D106). Other
    // screens open it as they always have, and fit it so only if turned on its side. A run keeps its own fit.
    const size = { width: window.innerWidth, height: window.innerHeight };
    if (!big && useGraphStore.getState().visualization.step.run.ends.length === 0) {
      if (isShortWindow(size)) fitNewGraph();
      else if (!cropped) keepOpenedView();
    }

    window.history.replaceState({}, "", "/");
  }, []);
}

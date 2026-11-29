import { useRef, useImperativeHandle, type Ref } from "react";
import { AnimatePresence } from "motion/react";
import * as m from "motion/react-m";
import { Graph, type GraphHandle } from "../Graph/Graph";
import { CanvasGraph, type CanvasGraphHandle } from "../GraphCanvas/CanvasGraph";
import { useSettingsStore } from "../../store/settingsStore";
import { useRunFit } from "../../hooks/useRunFit";

export interface GraphRendererHandle {
  getGraphRef: () => GraphHandle | null;
  getCanvasGraphRef: () => CanvasGraphHandle | null;
}

export const GraphRenderer = ({
  ref,
}: {
  ref?: Ref<GraphRendererHandle>;
}) => {
  const renderMode = useSettingsStore((state) => state.renderMode);
  // The graph makes room for a run's badges at the screen edge.
  useRunFit();

  const graphRef = useRef<GraphHandle>(null);
  const canvasGraphRef = useRef<CanvasGraphHandle>(null);

  // Expose refs to parent via imperative handle
  useImperativeHandle(
    ref,
    () => ({
      getGraphRef: () => graphRef.current,
      getCanvasGraphRef: () => canvasGraphRef.current,
    }),
    []
  );

  return (
    <AnimatePresence mode="wait">
      {renderMode === 'canvas' ? (
        <m.div
          key="canvas"
          className="absolute inset-0"
          initial={{ opacity: 0, filter: 'blur(8px)' }}
          animate={{ opacity: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, filter: 'blur(8px)' }}
          transition={{ duration: 0.15 }}
        >
          <CanvasGraph ref={canvasGraphRef} />
        </m.div>
      ) : (
        <m.div
          key="svg"
          className="absolute inset-0"
          initial={{ opacity: 0, filter: 'blur(8px)' }}
          animate={{ opacity: 1, filter: 'blur(0px)' }}
          exit={{ opacity: 0, filter: 'blur(8px)' }}
          transition={{ duration: 0.15 }}
        >
          <Graph ref={graphRef} />
        </m.div>
      )}
    </AnimatePresence>
  );
};

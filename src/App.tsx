import { lazy, Suspense, useSyncExternalStore } from "react";
import { LazyMotion, domMax } from "motion/react";
import { Board } from "./components/Board/Board";
import { Toaster } from "sonner";
import { GlassContext } from "@/components/ui-sdk/glass";
import { useApplyTheme, useResolvedTheme } from "@/theme";
import { partOf } from "@/theme/needs";
import { toastsTaken, watchToasts } from "@/utils/toast";
import { SpeedInsights } from "@vercel/speed-insights/react";

// Dev/design surface: every control in each theme. Local development only:
// `import.meta.env.DEV` is a build-time constant, so a production build drops
// both the route and the playground's code.
const ThemePlayground = import.meta.env.DEV ? lazy(() => import("./playground")) : null;
const isPlayground =
  import.meta.env.DEV &&
  typeof window !== "undefined" &&
  window.location.pathname.replace(/\/+$/, "") === "/theme-playground";

// Design surface for the run UI: live variants side by side (`/rework-lab`). On the dev server and
// Vercel previews only: `__REWORK_LAB__` is a build-time constant (see vite.config.ts), so a
// production build drops both the route and the lab's code.
const ReworkLab = __REWORK_LAB__ ? lazy(() => import("./lab")) : null;
const isReworkLab =
  __REWORK_LAB__ &&
  typeof window !== "undefined" &&
  window.location.pathname.replace(/\/+$/, "") === "/rework-lab";

// Glass lab (`/liquid-lab`): the board with its bars in the Liquid Glass kit's glass, to judge the
// glass before it becomes the Liquid theme. Dev server and Vercel previews only, like the rework lab:
// `__LIQUID_LAB__` is a build-time constant (see vite.config.ts).
const LiquidLab = __LIQUID_LAB__ ? lazy(() => import("./liquid-lab")) : null;
const isLiquidLab =
  __LIQUID_LAB__ &&
  typeof window !== "undefined" &&
  window.location.pathname.replace(/\/+$/, "") === "/liquid-lab";

/** The page shows the board: the app itself, not one of the design surfaces above. */
export const isBoard = !isPlayground && !isReworkLab && !isLiquidLab;

/**
 * The board, with the part of a theme that has one (`theme/needs.ts`). The part is mounted beside
 * the board, never around it, so switching themes leaves the board (and the run on it) where it
 * was, and what it puts in the controls' socket goes in in the same commit. A theme with a part
 * never shows ahead of it: the board waits while the part is on its way (a page opened with that
 * theme saved), and the theme is put on the page once it has come (`enter`). Without its part (it
 * could not be had) the theme shows with its tokens alone.
 */
function ThemedBoard() {
  const { theme } = useResolvedTheme();
  const store = partOf(theme);
  const part = useSyncExternalStore(store.watch, store.get);
  if (part.state === "loading") return null;
  const ready = part.part;
  return (
    <GlassContext value={ready ? ready.socket : null}>
      {ready && <ready.Part />}
      <Board />
    </GlassContext>
  );
}

/** The app's notifications, unless a theme's part shows them itself (`utils/toast.ts`). */
function PlainToasts() {
  const taken = useSyncExternalStore(watchToasts, toastsTaken);
  if (taken) return null;
  return (
    <Toaster
      position="bottom-right"
      toastOptions={{
        style: {
          background: "var(--color-text)",
          border: "none",
          borderRadius: "8px",
          boxShadow: "var(--shadow-raised-lg)",
          fontFamily: "var(--font-sans)",
          color: "var(--color-surface)",
        },
      }}
    />
  );
}

function App() {
  // Initialize theme system (applies data-theme attribute to document)
  useApplyTheme();

  return (
    <LazyMotion features={domMax} strict>
      {isPlayground && ThemePlayground ? (
        <Suspense fallback={null}>
          <ThemePlayground />
        </Suspense>
      ) : isReworkLab && ReworkLab ? (
        <Suspense fallback={null}>
          <ReworkLab />
        </Suspense>
      ) : isLiquidLab && LiquidLab ? (
        <Suspense fallback={null}>
          <LiquidLab />
        </Suspense>
      ) : (
        <ThemedBoard />
      )}
      <PlainToasts />
      <SpeedInsights />
    </LazyMotion>
  );
}

export default App;

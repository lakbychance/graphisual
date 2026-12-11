import { lazy, Suspense, useState } from "react";
import { LazyMotion, domMax } from "motion/react";
import { Board } from "./components/Board/Board";
import { Toaster } from "sonner";
import { GlassContext, type GlassKit } from "@/components/ui-sdk/glass";
import { THEME, useApplyTheme, useResolvedTheme } from "@/theme";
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

// The Liquid theme's glass (`src/liquid/`, its own chunk with the Liquid Glass kit), loaded only while
// Liquid is on. Dev server and Vercel previews only: `__LIQUID_THEME__` is a build-time constant (see
// vite.config.ts), so a production build has neither the theme nor any of the glass code.
const LiquidTheme = __LIQUID_THEME__ ? lazy(() => import("./liquid").then((m) => ({ default: m.LiquidTheme }))) : null;

/**
 * The board, with glass toolbars while the Liquid theme is on. The glass is mounted beside the board,
 * never around it, so switching themes leaves the board (and the run on it) where it was.
 */
function ThemedBoard() {
  const { theme } = useResolvedTheme();
  const [kit, setKit] = useState<GlassKit | null>(null);
  const liquid = theme === THEME.LIQUID && LiquidTheme !== null;
  return (
    <GlassContext value={liquid ? kit : null}>
      {liquid && LiquidTheme && (
        <Suspense fallback={null}>
          <LiquidTheme onKit={setKit} />
        </Suspense>
      )}
      <Board />
    </GlassContext>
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
      <SpeedInsights />
    </LazyMotion>
  );
}

export default App;

import { lazy, Suspense, useState, useSyncExternalStore, type ComponentType } from "react";
import { LazyMotion, domMax } from "motion/react";
import { Board } from "./components/Board/Board";
import { Toaster } from "sonner";
import { GlassContext, type GlassKit } from "@/components/ui-sdk/glass";
import { THEME, useApplyTheme, useResolvedTheme } from "@/theme";
import { liquidGlass, liquidGlassPaused, watchLiquidGlass, watchLiquidGlassPaused } from "@/theme/liquidEntry";
import { toastsTaken, watchToasts } from "@/utils/toast";
import { SpeedInsights } from "@vercel/speed-insights/react";
import { SmoothnessMeter } from "@/components/Board/GlassPreview";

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

// The Liquid theme's glass (`src/liquid/`, its own chunk with the Liquid Glass kit), loaded only for
// Liquid. Dev server and Vercel previews only: `__LIQUID_THEME__` is a build-time constant (see
// vite.config.ts), so a production build has neither the theme nor any of the glass code.

/**
 * The board of a build without the Liquid theme (production). Left word for word as it was before
 * the glass came to load ahead of the theme, glass branches and all (none of them can run there:
 * `LiquidTheme` is null), so that this work changes nothing in a production build's files (the
 * minifier's names follow how often each letter is used: even this constant's name is kept).
 */
const LiquidTheme = null as ComponentType<{ onKit: (kit: GlassKit | null) => void }> | null;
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

/**
 * The board, with glass controls while the Liquid theme is on. The glass is mounted beside the
 * board, never around it, so switching themes leaves the board (and the run on it) where it was.
 * Liquid is never on the page ahead of its glass (`theme/liquidEntry.ts`): the kit is here when the
 * theme changes to it, and a page opened with Liquid saved renders its board once the kit has come
 * (behind the curtain until then). Without the kit (it could not be downloaded) Liquid has its CSS look.
 */
function LiquidBoard() {
  const { theme } = useResolvedTheme();
  const glass = useSyncExternalStore(watchLiquidGlass, liquidGlass);
  // (Off the page for a moment while the glass starts afresh, under the held page: `restartLiquidGlass`.)
  const paused = useSyncExternalStore(watchLiquidGlassPaused, liquidGlassPaused);
  const liquid = theme === THEME.LIQUID;
  if (liquid && glass.state === "loading") return null;
  const kit = liquid && !paused ? glass.chunk : null;
  return (
    <GlassContext value={kit ? kit.KIT : null}>
      {kit && <kit.LiquidTheme />}
      <Board />
    </GlassContext>
  );
}

/** The app's notifications, in every theme but Liquid with its glass, which shows its own (`utils/toast.ts`). */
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
      ) : __LIQUID_THEME__ ? (
        <LiquidBoard />
      ) : (
        <ThemedBoard />
      )}
      <PlainToasts />
      {__LIQUID_THEME__ && <SmoothnessMeter />}
      <SpeedInsights />
    </LazyMotion>
  );
}

export default App;

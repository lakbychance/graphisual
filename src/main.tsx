import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App, { isBoard } from "./App";
import "./globals.css";
import "./components/ui-sdk/physics/physics.css";
import { installPressPhysics } from "./components/ui-sdk/press-physics";
import { setControlPhysicsEnabled } from "./components/ui-sdk/physics/controls";
import { setPressSoundEnabled } from "./components/ui-sdk/press-sound";
import { useSettingsStore } from "./store/settingsStore";
import { warmUpTidy } from "./utils/graph/tidyRequest";
import { openOnLiquid } from "./theme/liquidEntry";
import { THEME } from "./theme/constants";
import { liquidSupported, watchLiquidSupport } from "./theme/liquidSupport";

installPressPhysics();
// Controls and the graph move as simulated masses in each theme's own material
// (skipped when the system asks for reduced motion).
setControlPhysicsEnabled(true);
// Keep the sound engine in step with the persisted setting.
setPressSoundEnabled(useSettingsStore.getState().soundEnabled);
useSettingsStore.subscribe((state) => setPressSoundEnabled(state.soundEnabled));
// Tidy's worker loads once the page is idle, so the first press of Tidy waits for nothing.
warmUpTidy();

// A page opened with the Liquid theme saved fetches its glass before the board renders, so the
// theme is never seen without it (`theme/liquidEntry.ts`; only in builds that have the theme).
// Liquid draws only with WebGPU: where it cannot (`theme/liquidSupport.ts`), a saved Liquid quietly
// becomes the default theme.
if (__LIQUID_THEME__) {
  const toDefault = () => {
    const settings = useSettingsStore.getState();
    if (settings.theme === THEME.LIQUID) settings.setTheme(THEME.SYSTEM);
  };
  watchLiquidSupport(() => liquidSupported() === false && toDefault());
  openOnLiquid(isBoard, useSettingsStore.getState().theme, toDefault);
}

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element not found");
}

const root = createRoot(rootElement);

root.render(
  <StrictMode>
    {window.PointerEvent ? (
      <App />
    ) : (
      <div className="h-dvh flex items-center justify-center p-6 text-center">
        <span>This App is not supported in your browser.</span>
      </div>
    )}
  </StrictMode>
);

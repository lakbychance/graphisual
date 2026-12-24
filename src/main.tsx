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
import { THEME } from "./theme/constants";
import { openThemes } from "./theme/needs";

installPressPhysics();
// Controls and the graph move as simulated masses in each theme's own material
// (skipped when the system asks for reduced motion).
setControlPhysicsEnabled(true);
// Keep the sound engine in step with the persisted setting.
setPressSoundEnabled(useSettingsStore.getState().soundEnabled);
useSettingsStore.subscribe((state) => setPressSoundEnabled(state.soundEnabled));
// Tidy's worker loads once the page is idle, so the first press of Tidy waits for nothing.
warmUpTidy();

// Themes with needs of their own hear that the page opens (`theme/needs.ts`): one saved may get its
// part ready before the board renders, and one this device cannot show quietly gives way to the
// default theme.
openThemes(isBoard, () => useSettingsStore.getState().theme, () => useSettingsStore.getState().setTheme(THEME.SYSTEM));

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

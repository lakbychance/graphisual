/**
 * Settings Store
 *
 * App-level settings that persist across graph resets.
 * Separated from graphStore to prevent settings from being reset with the graph.
 * Uses zustand persist middleware to automatically save/load from localStorage.
 */

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { THEME, type Theme } from "@/theme/constants";
import { enterLiquid, themeChanged } from "@/theme/liquidEntry";
import { STORE_NAME } from "../constants/store";

export type RenderMode = 'svg' | 'canvas';

const RENDER_MODES: readonly string[] = ['svg', 'canvas'] satisfies RenderMode[];

/**
 * The settings as stored, made safe to load. A view that no longer exists (the 3D view, D75) or any
 * other unknown value opens the standard view rather than nothing. The Liquid theme saved on a
 * build that has none (production, see `__LIQUID_THEME__`) opens as Tungsten, its dark neighbour.
 */
function readStoredSettings<T>(stored: T): T {
  if (!stored || typeof stored !== 'object') return stored;
  const { renderMode, theme } = stored as { renderMode?: unknown; theme?: unknown };
  const safe = !__LIQUID_THEME__ && theme === THEME.LIQUID ? { ...stored, theme: THEME.DARK } : stored;
  if (renderMode === undefined || (typeof renderMode === 'string' && RENDER_MODES.includes(renderMode))) return safe;
  return { ...safe, renderMode: 'svg' };
}

/** The page the run's notebook shows under the step's sentence. */
export type NotebookPage = 'code' | 'state' | 'storage';

/** How the storage views show the graph: as an adjacency list or an adjacency matrix. */
export type StorageForm = 'list' | 'matrix';

interface SettingsState {
  theme: Theme;
  renderMode: RenderMode;
  /** Synthesised press sounds for controls (each theme has its own kit). */
  soundEnabled: boolean;
  /** The notebook page the learner last chose, kept across steps and runs. */
  notebookPage: NotebookPage;
  /** The storage view the learner last chose (in the notebook and the edge list panel alike). */
  storageForm: StorageForm;
}

interface SettingsActions {
  setTheme: (theme: Theme) => void;
  setRenderMode: (mode: RenderMode) => void;
  setSoundEnabled: (enabled: boolean) => void;
  setNotebookPage: (page: NotebookPage) => void;
  setStorageForm: (form: StorageForm) => void;
}

type SettingsStore = SettingsState & SettingsActions;

export const useSettingsStore = create<SettingsStore>()(
  persist(
    (set) => ({
      // State
      theme: THEME.SYSTEM,
      renderMode: 'svg' as RenderMode,
      soundEnabled: true,
      notebookPage: 'code' as NotebookPage,
      storageForm: 'list' as StorageForm,

      // Actions
      setTheme: (theme) => {
        // Liquid goes on the page only once its glass is here (`theme/liquidEntry.ts`).
        if (__LIQUID_THEME__) {
          if (theme === THEME.LIQUID) return enterLiquid(() => set({ theme }));
          themeChanged();
        }
        set({ theme });
      },
      setRenderMode: (renderMode) => {
        set({ renderMode });
      },
      setSoundEnabled: (soundEnabled) => {
        set({ soundEnabled });
      },
      setNotebookPage: (notebookPage) => {
        set({ notebookPage });
      },
      setStorageForm: (storageForm) => {
        set({ storageForm });
      },
    }),
    {
      name: STORE_NAME.SETTINGS,
      merge: (stored, current) => ({ ...current, ...readStoredSettings(stored as Partial<SettingsState>) }),
    }
  )
);

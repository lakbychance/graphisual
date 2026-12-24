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
import { enterTheme, savedThemeIn } from "@/theme/needs";
// (The theme list, with any needs its themes declare, is given before a saved theme is read.)
import "@/themes";
import { STORE_NAME } from "../constants/store";

export type RenderMode = 'svg' | 'canvas';

const RENDER_MODES: readonly string[] = ['svg', 'canvas'] satisfies RenderMode[];

/**
 * The settings as stored, made safe to load. A view that no longer exists (the 3D view, D75) or any
 * other unknown value opens the standard view rather than nothing. A theme saved on a build that
 * leaves it out opens as the theme its entry names (`leftOut`, see `theme/needs.ts`).
 */
function readStoredSettings<T>(stored: T): T {
  if (!stored || typeof stored !== 'object') return stored;
  const { renderMode, theme } = stored as { renderMode?: unknown; theme?: unknown };
  const kept = typeof theme === 'string' ? savedThemeIn(theme as Theme) : theme;
  const safe = kept !== theme ? { ...stored, theme: kept } : stored;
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
        // A theme may put itself on the page when it is ready (`enter`, see `theme/needs.ts`).
        enterTheme(theme, () => set({ theme }));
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

import { create } from "zustand";
import { DEFAULT_SETTINGS, STORAGE_KEYS } from "@core/storage.js";
import {
  DEFAULT_THEME_SETTINGS,
  type ThemeSettings,
} from "@/lib/themeEngine";

export interface AppSettings {
  outputDir: string;
  promptOverwrite: boolean;
  enableNotifications: boolean;
  disableAnimations: boolean;
  enableUserKits: boolean;
  showMediaPreview: boolean;
  useSystemTitlebar: boolean;
  autoUpdateTools: boolean;
  showToolDescriptions: boolean;
  hideScrollbarsOnHover: boolean;
  customFont: string;
  hwAccel: string;
  threads: string;
  defVCodec: string;
  defSpeed: string;
  defAFmt: string;
  defABitrate: string;
  ytdlpCookies: string;
  ytdlpRateLimit: string;
  ytdlpSponsorblock: boolean;
  ytdlpGeoBypass: boolean;
  ytdlpAutoPaste: boolean;
  ytdlpAutoFixUrl: boolean;
  ytdlpCustomArgs: string;
  ytdlpFilenameFormat: string;
  ffmpegBin: string;
  ffprobeBin: string;
  toolsUpdateCache: {
    timestamp: number;
    releases: Record<string, unknown>;
  };
}

function readJsonStorage<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...JSON.parse(raw) };
  } catch {
    return fallback;
  }
}

interface SettingsState {
  settings: AppSettings;
  theme: ThemeSettings;
  sidebarCollapsed: boolean;
  updateSettings: (patch: Partial<AppSettings>) => void;
  resetSettings: () => void;
  updateTheme: (patch: Partial<ThemeSettings>) => void;
  resetTheme: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;
}

export const useSettingsStore = create<SettingsState>((set) => ({
  settings: readJsonStorage<AppSettings>(
    STORAGE_KEYS.SETTINGS,
    DEFAULT_SETTINGS as unknown as AppSettings,
  ),
  theme: readJsonStorage<ThemeSettings>(
    STORAGE_KEYS.CUSTOM_THEME,
    DEFAULT_THEME_SETTINGS,
  ),
  sidebarCollapsed: localStorage.getItem(STORAGE_KEYS.SIDEBAR_COLLAPSED) === "true",

  updateSettings: (patch) =>
    set((state) => {
      const next = { ...state.settings, ...patch };
      try {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return { settings: next };
    }),

  resetSettings: () =>
    set(() => {
      const next = { ...(DEFAULT_SETTINGS as unknown as AppSettings) };
      try {
        localStorage.setItem(STORAGE_KEYS.SETTINGS, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { settings: next };
    }),

  updateTheme: (patch) =>
    set((state) => {
      const next = { ...state.theme, ...patch };
      try {
        localStorage.setItem(STORAGE_KEYS.CUSTOM_THEME, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { theme: next };
    }),

  resetTheme: () =>
    set(() => {
      const next = { ...DEFAULT_THEME_SETTINGS };
      try {
        localStorage.setItem(STORAGE_KEYS.CUSTOM_THEME, JSON.stringify(next));
      } catch {
        // ignore
      }
      return { theme: next };
    }),

  setSidebarCollapsed: (collapsed) =>
    set(() => {
      try {
        localStorage.setItem(STORAGE_KEYS.SIDEBAR_COLLAPSED, String(collapsed));
      } catch {
        // ignore
      }
      return { sidebarCollapsed: collapsed };
    }),
}));

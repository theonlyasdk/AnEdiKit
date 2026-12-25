import { tauriApi } from "@/lib/tauri";

export interface ThemePalette {
  background: string;
  foreground: string;
  card: string;
  sidebar: string;
  primary: string;
  primaryForeground: string;
  accent: string;
  border: string;
}

export interface ThemePreset {
  id: string;
  label: string;
  dark: ThemePalette;
  light: ThemePalette;
}

export interface ThemeSettings {
  presetId: string;
  mode: "dark" | "light";
  accentColor: string;
  backgroundColor: string;
  sidebarColor: string;
  cardColor?: string;
  accentSurfaceColor?: string;
  foregroundColor: string;
  borderColor: string;
  radiusRem: number;
  blurEnabled: boolean;
  blurRadius: number;
  glassOpacity?: number;
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: "default",
    label: "AnEdiKit",
    dark: {
      background: "#141619",
      foreground: "#f4f6f8",
      card: "#1b1e23",
      sidebar: "#181b20",
      primary: "#0ea5e9",
      primaryForeground: "#f0f9ff",
      accent: "#242931",
      border: "#2a2f38",
    },
    light: {
      background: "#ffffff",
      foreground: "#111827",
      card: "#f9fafb",
      sidebar: "#f3f4f6",
      primary: "#0284c7",
      primaryForeground: "#ffffff",
      accent: "#e5e7eb",
      border: "#d1d5db",
    },
  },
  {
    id: "catppuccin",
    label: "Catppuccin",
    dark: {
      background: "#1e1e2e",
      foreground: "#cdd6f4",
      card: "#252538",
      sidebar: "#181825",
      primary: "#cba6f7",
      primaryForeground: "#11111b",
      accent: "#313244",
      border: "#3b3d52",
    },
    light: {
      background: "#eff1f5",
      foreground: "#4c4f69",
      card: "#e6e9ef",
      sidebar: "#dce0e8",
      primary: "#8839ef",
      primaryForeground: "#ffffff",
      accent: "#ccd0da",
      border: "#bcc0cc",
    },
  },
  {
    id: "tokyo",
    label: "Tokyo Night",
    dark: {
      background: "#1a1b26",
      foreground: "#c0caf5",
      card: "#222436",
      sidebar: "#16161e",
      primary: "#7aa2f7",
      primaryForeground: "#15161e",
      accent: "#292e42",
      border: "#333952",
    },
    light: {
      background: "#e1e2e7",
      foreground: "#3760bf",
      card: "#d5d6db",
      sidebar: "#d0d1d6",
      primary: "#2e7de9",
      primaryForeground: "#ffffff",
      accent: "#c4c8da",
      border: "#b4b8cb",
    },
  },
  {
    id: "dracula",
    label: "Dracula",
    dark: {
      background: "#282a36",
      foreground: "#f8f8f2",
      card: "#303341",
      sidebar: "#21222c",
      primary: "#bd93f9",
      primaryForeground: "#191a21",
      accent: "#44475a",
      border: "#4d5166",
    },
    light: {
      background: "#fffbeb",
      foreground: "#1f1f1f",
      card: "#f5f0dc",
      sidebar: "#ede7d0",
      primary: "#7c3aed",
      primaryForeground: "#ffffff",
      accent: "#e4dec6",
      border: "#d5ceb5",
    },
  },
  {
    id: "nord",
    label: "Nord",
    dark: {
      background: "#2e3440",
      foreground: "#eceff4",
      card: "#3b4252",
      sidebar: "#272c36",
      primary: "#88c0d0",
      primaryForeground: "#1d222b",
      accent: "#434c5e",
      border: "#4c566a",
    },
    light: {
      background: "#eceff4",
      foreground: "#2e3440",
      card: "#e5e9f0",
      sidebar: "#d8dee9",
      primary: "#5e81ac",
      primaryForeground: "#ffffff",
      accent: "#d0d7e3",
      border: "#c2cad8",
    },
  },
  {
    id: "gruvbox",
    label: "Gruvbox",
    dark: {
      background: "#1d2021",
      foreground: "#ebdbb2",
      card: "#282828",
      sidebar: "#191b1c",
      primary: "#fabd2f",
      primaryForeground: "#1d2021",
      accent: "#3c3836",
      border: "#504945",
    },
    light: {
      background: "#fbf1c7",
      foreground: "#3c3836",
      card: "#f2e5bc",
      sidebar: "#ebdbb2",
      primary: "#b57614",
      primaryForeground: "#fbf1c7",
      accent: "#e2d1a7",
      border: "#d5c4a1",
    },
  },
  {
    id: "onedark",
    label: "One Dark Pro",
    dark: {
      background: "#282c34",
      foreground: "#abb2bf",
      card: "#2c313c",
      sidebar: "#21252b",
      primary: "#61afef",
      primaryForeground: "#1e222a",
      accent: "#3a3f4b",
      border: "#3e4451",
    },
    light: {
      background: "#fafafa",
      foreground: "#383a42",
      card: "#f0f0f1",
      sidebar: "#eaeaeb",
      primary: "#4078f2",
      primaryForeground: "#ffffff",
      accent: "#e2e2e4",
      border: "#d4d4d8",
    },
  },
  {
    id: "monokai",
    label: "Monokai Pro",
    dark: {
      background: "#2d2a2e",
      foreground: "#fcfcfa",
      card: "#363337",
      sidebar: "#221f22",
      primary: "#ffd866",
      primaryForeground: "#221f22",
      accent: "#403e41",
      border: "#4a474b",
    },
    light: {
      background: "#faf4ed",
      foreground: "#2c292d",
      card: "#f2eae1",
      sidebar: "#ebe2d8",
      primary: "#d97706",
      primaryForeground: "#ffffff",
      accent: "#e5dbd0",
      border: "#d8cdc1",
    },
  },
  {
    id: "solarized",
    label: "Solarized",
    dark: {
      background: "#002b36",
      foreground: "#eee8d5",
      card: "#073642",
      sidebar: "#00212b",
      primary: "#268bd2",
      primaryForeground: "#fdf6e3",
      accent: "#0b4654",
      border: "#145363",
    },
    light: {
      background: "#fdf6e3",
      foreground: "#586e75",
      card: "#eee8d5",
      sidebar: "#f5efdc",
      primary: "#268bd2",
      primaryForeground: "#fdf6e3",
      accent: "#e4ddc8",
      border: "#d5ceb8",
    },
  },
  {
    id: "rose_pine",
    label: "Rosé Pine",
    dark: {
      background: "#191724",
      foreground: "#e0def4",
      card: "#1f1d2e",
      sidebar: "#151320",
      primary: "#ebbcba",
      primaryForeground: "#191724",
      accent: "#26233a",
      border: "#312e49",
    },
    light: {
      background: "#faf4ed",
      foreground: "#575279",
      card: "#fffaf3",
      sidebar: "#f2e9e1",
      primary: "#d7827e",
      primaryForeground: "#ffffff",
      accent: "#ebe1d8",
      border: "#dfd4ca",
    },
  },
  {
    id: "kanagawa",
    label: "Kanagawa",
    dark: {
      background: "#1f1f28",
      foreground: "#dcd7ba",
      card: "#2a2a37",
      sidebar: "#16161d",
      primary: "#7e9cd8",
      primaryForeground: "#16161d",
      accent: "#363646",
      border: "#3f3f52",
    },
    light: {
      background: "#f2ecbc",
      foreground: "#545464",
      card: "#e7dba0",
      sidebar: "#e4d794",
      primary: "#4d699b",
      primaryForeground: "#ffffff",
      accent: "#dcd094",
      border: "#ccc085",
    },
  },
  {
    id: "everforest",
    label: "Everforest",
    dark: {
      background: "#2d353b",
      foreground: "#d3c6aa",
      card: "#343f44",
      sidebar: "#272e33",
      primary: "#a7c080",
      primaryForeground: "#272e33",
      accent: "#3d484d",
      border: "#475258",
    },
    light: {
      background: "#fdf6e3",
      foreground: "#5c6a72",
      card: "#f4f0d9",
      sidebar: "#efebd4",
      primary: "#8da101",
      primaryForeground: "#ffffff",
      accent: "#e6e2cc",
      border: "#d8d3ba",
    },
  },
  {
    id: "github",
    label: "GitHub",
    dark: {
      background: "#0d1117",
      foreground: "#e6edf3",
      card: "#161b22",
      sidebar: "#090c10",
      primary: "#58a6ff",
      primaryForeground: "#0d1117",
      accent: "#21262d",
      border: "#30363d",
    },
    light: {
      background: "#ffffff",
      foreground: "#1f2328",
      card: "#f6f8fa",
      sidebar: "#f0f3f6",
      primary: "#0969da",
      primaryForeground: "#ffffff",
      accent: "#eaeef2",
      border: "#d0d7de",
    },
  },
  {
    id: "ayu",
    label: "Ayu",
    dark: {
      background: "#1f2430",
      foreground: "#cbccc6",
      card: "#242936",
      sidebar: "#171b24",
      primary: "#ffcc66",
      primaryForeground: "#171b24",
      accent: "#2e3444",
      border: "#384052",
    },
    light: {
      background: "#f8f9fa",
      foreground: "#5c6166",
      card: "#f0f2f5",
      sidebar: "#e7eaee",
      primary: "#f29718",
      primaryForeground: "#ffffff",
      accent: "#e2e6eb",
      border: "#d3d8df",
    },
  },
];

const LEGACY_PRESET_ID_MAP: Record<string, string> = {
  light: "default",
  latte: "catppuccin",
  solarized_dark: "solarized",
  solarized_light: "solarized",
  github_dark: "github",
  ayu_mirage: "ayu",
};

export function normalizePresetId(presetId: string): string {
  return LEGACY_PRESET_ID_MAP[presetId] ?? presetId;
}

export function getThemePreset(presetId: string): ThemePreset {
  const normalized = normalizePresetId(presetId);
  return THEME_PRESETS.find((p) => p.id === normalized) ?? THEME_PRESETS[0];
}

export function getPresetPalette(
  preset: ThemePreset,
  mode: "dark" | "light",
): ThemePalette {
  return mode === "light" ? preset.light : preset.dark;
}

export function buildThemeFromPreset(
  presetId: string,
  mode: "dark" | "light",
): Partial<ThemeSettings> {
  const normalized = normalizePresetId(presetId);
  const preset = getThemePreset(normalized);
  const palette = getPresetPalette(preset, mode);
  return {
    presetId: preset.id,
    mode,
    accentColor: palette.primary,
    backgroundColor: palette.background,
    sidebarColor: palette.sidebar,
    cardColor: palette.card,
    accentSurfaceColor: palette.accent,
    foregroundColor: palette.foreground,
    borderColor: palette.border,
  };
}

export function resolveColorMode(
  target: "dark" | "light" | "system",
): "dark" | "light" {
  if (target === "system") {
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
  return target;
}

export function applyThemeModePatch(
  current: ThemeSettings,
  resolvedMode: "dark" | "light",
): Partial<ThemeSettings> {
  return current.presetId !== "custom"
    ? buildThemeFromPreset(current.presetId, resolvedMode)
    : { mode: resolvedMode };
}

export const DEFAULT_THEME_SETTINGS: ThemeSettings = {
  presetId: "default",
  mode: "dark",
  accentColor: THEME_PRESETS[0].dark.primary,
  backgroundColor: THEME_PRESETS[0].dark.background,
  sidebarColor: THEME_PRESETS[0].dark.sidebar,
  foregroundColor: THEME_PRESETS[0].dark.foreground,
  borderColor: THEME_PRESETS[0].dark.border,
  radiusRem: 0.25,
  blurEnabled: false,
  blurRadius: 6,
  glassOpacity: 55,
};

function hexToTranslucent(hex: string, alphaPct: number): string {
  return `color-mix(in srgb, ${hex} ${alphaPct}%, transparent)`;
}

export function applyThemeToDocument(theme: ThemeSettings) {
  const root = document.documentElement;
  root.classList.remove("light", "dark");
  root.classList.add(theme.mode);

  const preset = getThemePreset(theme.presetId);
  const palette = getPresetPalette(preset, theme.mode);

  const bg = theme.backgroundColor || palette.background;
  const fg = theme.foregroundColor || palette.foreground;
  const card = theme.cardColor || palette.card;
  const sidebar = theme.sidebarColor || palette.sidebar;
  const primary = theme.accentColor || palette.primary;
  const accentSurface = theme.accentSurfaceColor || palette.accent;
  const border = theme.borderColor || palette.border;

  const opacity = Math.min(95, Math.max(15, theme.glassOpacity ?? 55));
  const sidebarOpacity = Math.max(12, opacity - 18);

  root.style.setProperty(
    "--background",
    theme.blurEnabled ? hexToTranslucent(bg, opacity) : bg,
  );
  root.style.setProperty("--foreground", fg);
  root.style.setProperty("--card", card);
  root.style.setProperty("--card-foreground", fg);
  root.style.setProperty("--popover", card);
  root.style.setProperty("--popover-foreground", fg);
  root.style.setProperty(
    "--sidebar",
    theme.blurEnabled ? hexToTranslucent(sidebar, sidebarOpacity) : sidebar,
  );
  root.style.setProperty("--sidebar-foreground", fg);
  root.style.setProperty("--sidebar-primary", primary);
  root.style.setProperty("--sidebar-primary-foreground", palette.primaryForeground);
  root.style.setProperty("--sidebar-accent", accentSurface);
  root.style.setProperty("--sidebar-accent-foreground", fg);
  root.style.setProperty("--sidebar-border", border);
  root.style.setProperty("--primary", primary);
  root.style.setProperty("--primary-foreground", palette.primaryForeground);
  root.style.setProperty("--secondary", accentSurface);
  root.style.setProperty("--secondary-foreground", fg);
  root.style.setProperty("--muted", `color-mix(in srgb, ${card} 65%, ${bg})`);
  root.style.setProperty("--muted-foreground", `color-mix(in srgb, ${fg} 65%, ${bg})`);
  root.style.setProperty("--accent", accentSurface);
  root.style.setProperty("--accent-foreground", fg);
  root.style.setProperty("--border", border);
  root.style.setProperty("--input", border);
  root.style.setProperty("--ring", primary);
  root.style.setProperty("--radius", `${theme.radiusRem ?? 0.25}rem`);
  root.style.setProperty(
    "--backdrop-blur",
    theme.blurEnabled ? `${theme.blurRadius ?? 6}px` : "0px",
  );

  if (theme.blurEnabled) {
    root.dataset.acrylic = "true";
    tauriApi.setWindowBlur("acrylic").catch(() => {});
  } else {
    delete root.dataset.acrylic;
    tauriApi.setWindowBlur("off").catch(() => {});
  }
}

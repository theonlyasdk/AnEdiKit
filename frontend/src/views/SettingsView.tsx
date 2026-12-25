import { useState } from "react";
import {
  RiCloseLine,
  RiCpuLine,
  RiFolderLine,
  RiMoonLine,
  RiPaletteLine,
  RiRestartLine,
  RiSearchLine,
  RiSunLine,
} from "@remixicon/react";
import { ThemeBuilderModal } from "@/components/modals/ThemeBuilderModal";
import { useTheme } from "@/components/theme-provider";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import {
  InputField,
  SelectField,
  SwitchField,
} from "@/components/ui/FormControls";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { SETTINGS_BROWSER_COOKIE_GROUPS } from "@/lib/browserCookies";
import { tauriApi } from "@/lib/tauri";
import {
  buildThemeFromPreset,
  getPresetPalette,
  normalizePresetId,
  THEME_PRESETS,
} from "@/lib/themeEngine";
import { useSettingsStore } from "@/stores/useSettingsStore";
import type { HardwareInfo } from "@/types/tauri";
import { setDetectedHardware } from "@core/commands.js";

const SHORTCUTS = [
  { keys: "Ctrl + K", action: "Open Global Command Palette" },
  { keys: "Ctrl + B", action: "Toggle Sidebar Mini-Rail" },
  { keys: "Ctrl + Enter", action: "Run Active Tool" },
  { keys: "Ctrl + ,", action: "Open Settings Studio" },
  { keys: "Click / Shift+Click", action: "Set Trim In / Out on Waveform" },
];

type SettingsTab = "general" | "appearance" | "encoding" | "downloader" | "shortcuts";

const TAB_LABELS: Record<SettingsTab, string> = {
  general: "General",
  appearance: "Appearance",
  encoding: "Encoding & Hardware",
  downloader: "Downloader",
  shortcuts: "Shortcuts",
};

const SETTINGS_SEARCH_ITEMS: Array<{
  tab: SettingsTab;
  label: string;
  description: string;
  keywords?: string;
}> = [
  { tab: "general", label: "Default Output Directory", description: "Choose where exported files are saved.", keywords: "folder path output" },
  { tab: "general", label: "Prompt Before Overwriting", description: "Warn when an output file already exists." },
  { tab: "general", label: "Desktop Notifications", description: "Notify when background jobs finish." },
  { tab: "general", label: "Inline Media Previews", description: "Show video, audio, and image previews." },
  { tab: "general", label: "System Window Titlebar", description: "Use OS native window decorations." },
  { tab: "general", label: "Enable User Kits Macro Engine", description: "Show custom JS GUI kits in sidebar." },
  { tab: "general", label: "Auto-Paste Downloader URLs", description: "Automatically clean pasted links in yt-dlp." },
  { tab: "general", label: "Auto-Update System Tools", description: "Automatically update installed FFmpeg, yt-dlp, and Deno binaries on startup.", keywords: "ffmpeg ytdlp deno tools update" },
  { tab: "general", label: "Show Tool Descriptions", description: "Display subtitle descriptions below tool titles in the workspace header.", keywords: "header subtitle description" },
  { tab: "appearance", label: "Theme Mode & Presets", description: "Switch between light/dark mode and color presets.", keywords: "color palette dark light" },
  { tab: "appearance", label: "Theme Builder", description: "Customize accent colors, radius, and surface tokens." },
  { tab: "appearance", label: "Acrylic Sidebar & Glass", description: "Enable Windows acrylic transparency on sidebar and overlays." },
  { tab: "encoding", label: "Hardware Acceleration", description: "Select GPU encoder (NVENC, QSV, AMF, or Auto) and probe hardware.", keywords: "cuda nvenc qsv amf gpu" },
  { tab: "encoding", label: "Default Video Codec", description: "Choose default video encoder such as H.264, H.265, or AV1." },
  { tab: "encoding", label: "Default Audio Format", description: "Choose default audio codec and container." },
  { tab: "downloader", label: "Browser Cookies", description: "Use browser cookies for authenticated downloads.", keywords: "yt-dlp login waterfox librewolf zen floorp vivaldi opera thorium" },
  { tab: "downloader", label: "Filename Format Template", description: "Customize yt-dlp output filename template." },
  { tab: "downloader", label: "SponsorBlock Removal", description: "Strip sponsor segments when supported." },
  { tab: "downloader", label: "Auto-Clean YouTube URLs", description: "Strip tracking params like ?si= on paste." },
  ...SHORTCUTS.map((s) => ({
    tab: "shortcuts" as const,
    label: s.action,
    description: `Shortcut: ${s.keys}`,
    keywords: s.keys,
  })),
];

export function SettingsView() {
  const settings = useSettingsStore((s) => s.settings);
  const themeSettings = useSettingsStore((s) => s.theme);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const updateTheme = useSettingsStore((s) => s.updateTheme);
  const resetTheme = useSettingsStore((s) => s.resetTheme);
  const resetSettings = useSettingsStore((s) => s.resetSettings);
  const { setTheme } = useTheme();
  const [hwInfo, setHwInfo] = useState<HardwareInfo | null>(null);
  const [probingHw, setProbingHw] = useState(false);
  const [themeBuilderOpen, setThemeBuilderOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<SettingsTab>("general");
  const [searchQuery, setSearchQuery] = useState("");

  const trimmedQuery = searchQuery.trim().toLowerCase();
  const searchResults = trimmedQuery
    ? SETTINGS_SEARCH_ITEMS.filter((item) =>
        `${item.label} ${item.description} ${item.keywords ?? ""} ${TAB_LABELS[item.tab]}`
          .toLowerCase()
          .includes(trimmedQuery),
      )
    : [];

  const handlePickOutputDir = async () => {
    const dir = await tauriApi.pickFolder(settings.outputDir);
    if (dir) updateSettings({ outputDir: dir });
  };

  const handleProbeHw = async () => {
    setProbingHw(true);
    try {
      const info = await tauriApi.probeHardwareAcceleration();
      setHwInfo(info);
      setDetectedHardware(info as unknown as Record<string, unknown>);
      const bestHw = info.nvenc_available
        ? "cuda"
        : info.qsv_available
          ? "qsv"
          : info.amf_available
            ? "amf"
            : info.default_recommended || "auto";
      updateSettings({ hwAccel: bestHw });
    } catch {
      // ignore in non-Tauri preview
    } finally {
      setProbingHw(false);
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <RiSearchLine className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search settings..."
          aria-label="Search settings"
          className="pr-8 pl-8"
        />
        {searchQuery && (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Clear settings search"
            onClick={() => setSearchQuery("")}
            className="absolute top-1/2 right-1.5 -translate-y-1/2"
          >
            <RiCloseLine className="size-3.5" />
          </Button>
        )}
      </div>

      {trimmedQuery ? (
        <div className="flex flex-col gap-1.5 rounded-lg border bg-card p-2">
          {searchResults.length > 0 ? (
            searchResults.map((item) => (
              <button
                key={`${item.tab}-${item.label}`}
                type="button"
                onClick={() => {
                  setActiveTab(item.tab);
                  setSearchQuery("");
                }}
                className="flex items-center justify-between gap-3 rounded-md px-2.5 py-2 text-left transition-colors hover:bg-muted/60"
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">{item.label}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {item.description}
                  </div>
                </div>
                <Badge variant="secondary" className="shrink-0">
                  {TAB_LABELS[item.tab]}
                </Badge>
              </button>
            ))
          ) : (
            <div className="flex flex-col items-center gap-1.5 px-2.5 py-6 text-center text-xs text-muted-foreground">
              <RiSearchLine className="size-5 opacity-50" />
              <span>No settings match &ldquo;{searchQuery.trim()}&rdquo;.</span>
            </div>
          )}
        </div>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(value) => setActiveTab(value as SettingsTab)}
        >
        <TabsList variant="line" className="w-full justify-start border-b">
          <TabsTrigger value="general">General</TabsTrigger>
          <TabsTrigger value="appearance">Appearance</TabsTrigger>
          <TabsTrigger value="encoding">Encoding & Hardware</TabsTrigger>
          <TabsTrigger value="downloader">Downloader</TabsTrigger>
          <TabsTrigger value="shortcuts">Shortcuts</TabsTrigger>
        </TabsList>

        <TabsContent value="general" className="flex flex-col gap-3 pt-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-end gap-2">
              <div className="flex-1">
                <InputField
                  id="set-output-dir"
                  label="Default Output Directory"
                  value={settings.outputDir}
                  onChange={(v) => updateSettings({ outputDir: v })}
                />
              </div>
              <Button variant="outline" size="default" onClick={handlePickOutputDir}>
                <RiFolderLine data-icon="inline-start" />
                Browse
              </Button>
            </div>
          </div>

          <FieldGroup className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <SwitchField
              id="set-overwrite"
              label="Prompt Before Overwriting"
              checked={settings.promptOverwrite}
              onCheckedChange={(v) => updateSettings({ promptOverwrite: v })}
            />
            <SwitchField
              id="set-notify"
              label="Desktop Notifications"
              checked={settings.enableNotifications}
              onCheckedChange={(v) => updateSettings({ enableNotifications: v })}
            />
            <SwitchField
              id="set-preview"
              label="Inline Media Previews"
              checked={settings.showMediaPreview}
              onCheckedChange={(v) => updateSettings({ showMediaPreview: v })}
            />
            <SwitchField
              id="set-sys-titlebar"
              label="System Window Titlebar"
              checked={settings.useSystemTitlebar}
              onCheckedChange={(v) => {
                updateSettings({ useSystemTitlebar: v });
                tauriApi.setDecorations(v).catch(() => {});
              }}
            />
            <SwitchField
              id="set-user-kits"
              label="Enable User Kits Macro Engine"
              checked={settings.enableUserKits}
              onCheckedChange={(v) => updateSettings({ enableUserKits: v })}
            />
            <SwitchField
              id="set-auto-paste"
              label="Auto-Paste Downloader URLs"
              checked={settings.ytdlpAutoPaste}
              onCheckedChange={(v) => updateSettings({ ytdlpAutoPaste: v })}
            />
            <SwitchField
              id="set-auto-update-tools"
              label="Auto-Update System Tools"
              checked={settings.autoUpdateTools}
              onCheckedChange={(v) => updateSettings({ autoUpdateTools: v })}
            />
            <SwitchField
              id="set-tool-descriptions"
              label="Show Tool Descriptions"
              checked={settings.showToolDescriptions}
              onCheckedChange={(v) => updateSettings({ showToolDescriptions: v })}
            />
          </FieldGroup>
        </TabsContent>

        <TabsContent value="appearance" className="flex flex-col gap-3.5 pt-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Theme Presets
            </span>
            <div className="flex items-center gap-2">
              <div className="inline-flex items-center rounded-md border bg-muted/40 p-0.5">
                {(["dark", "light"] as const).map((mode) => {
                  const active = themeSettings.mode === mode;
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        setTheme(mode);
                        if (themeSettings.presetId !== "custom") {
                          updateTheme(
                            buildThemeFromPreset(themeSettings.presetId, mode),
                          );
                        } else {
                          updateTheme({ mode });
                        }
                      }}
                      className={`inline-flex cursor-pointer items-center gap-1 rounded-sm px-2 py-1 text-[11px] font-medium capitalize transition-colors ${
                        active
                          ? "bg-background text-foreground shadow-xs"
                          : "text-muted-foreground hover:text-foreground"
                      }`}
                    >
                      {mode === "dark" ? (
                        <RiMoonLine className="size-3" />
                      ) : (
                        <RiSunLine className="size-3" />
                      )}
                      {mode}
                    </button>
                  );
                })}
              </div>
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setTheme("dark");
                  resetTheme();
                }}
              >
                <RiRestartLine data-icon="inline-start" />
                Reset Theme
              </Button>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {THEME_PRESETS.map((preset) => {
              const activeMode = themeSettings.mode;
              const palette = getPresetPalette(preset, activeMode);
              const isSelected =
                normalizePresetId(themeSettings.presetId) === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    setTheme(activeMode);
                    updateTheme(buildThemeFromPreset(preset.id, activeMode));
                  }}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border p-2.5 text-left text-xs transition-colors hover:border-primary/50 hover:bg-accent/40 ${
                    isSelected ? "border-primary bg-primary/10" : "bg-muted/20"
                  }`}
                >
                  <div className="flex shrink-0 -space-x-1.5">
                    <span
                      className="size-4 rounded-full border"
                      style={{ backgroundColor: palette.background }}
                    />
                    <span
                      className="size-4 rounded-full border"
                      style={{ backgroundColor: palette.primary }}
                    />
                  </div>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate font-medium">{preset.label}</span>
                    <span className="text-[10px] capitalize text-muted-foreground">
                      {activeMode}
                    </span>
                  </div>
                </button>
              );
            })}

            <button
              type="button"
              onClick={() => setThemeBuilderOpen(true)}
              className={`flex cursor-pointer items-center gap-2.5 rounded-lg border border-dashed p-2.5 text-left text-xs transition-colors hover:border-primary/60 hover:bg-accent/40 ${
                themeSettings.presetId === "custom"
                  ? "border-primary bg-primary/10"
                  : "bg-muted/10"
              }`}
            >
              <div className="flex size-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-primary">
                <RiPaletteLine className="size-3.5" />
              </div>
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-medium">Custom...</span>
                <span className="text-[10px] text-muted-foreground">
                  Theme Builder
                </span>
              </div>
            </button>
          </div>

          <SwitchField
            id="set-blur-toggle"
            label="Acrylic Sidebar & Glass"
            checked={themeSettings.blurEnabled}
            onCheckedChange={(v) => updateTheme({ blurEnabled: v })}
          />

          <ThemeBuilderModal
            open={themeBuilderOpen}
            onOpenChange={setThemeBuilderOpen}
          />
        </TabsContent>

        <TabsContent value="encoding" className="flex flex-col gap-3 pt-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Hardware Capabilities
              </span>
              {hwInfo?.cpu_name && <Badge variant="secondary">{hwInfo.cpu_name}</Badge>}
              {hwInfo?.nvenc_available && <Badge>NVENC</Badge>}
              {hwInfo?.qsv_available && <Badge>QuickSync</Badge>}
              {hwInfo?.amf_available && <Badge>AMF</Badge>}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={handleProbeHw}
              disabled={probingHw}
            >
              <RiCpuLine data-icon="inline-start" />
              {probingHw ? "Applying..." : "Use Best Settings"}
            </Button>
          </div>

          <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <SelectField
              id="set-hwaccel"
              label="Hardware Acceleration"
              value={settings.hwAccel}
              onValueChange={(v) => updateSettings({ hwAccel: v })}
              options={[
                { value: "auto", label: "Auto (Recommended)" },
                { value: "cpu", label: "CPU Software Only" },
                { value: "cuda", label: "NVIDIA CUDA / NVENC" },
                { value: "qsv", label: "Intel QuickSync (QSV)" },
                { value: "amf", label: "AMD AMF" },
              ]}
            />
            <SelectField
              id="set-def-vcodec"
              label="Default Video Codec"
              value={settings.defVCodec}
              onValueChange={(v) => updateSettings({ defVCodec: v })}
              options={[
                { value: "libx264", label: "H.264 (libx264)" },
                { value: "libx265", label: "H.265 / HEVC (libx265)" },
                { value: "libvpx-vp9", label: "VP9 (libvpx-vp9)" },
                { value: "libsvtav1", label: "AV1 (libsvtav1)" },
              ]}
            />
            <SelectField
              id="set-def-afmt"
              label="Default Audio Format"
              value={settings.defAFmt}
              onValueChange={(v) => updateSettings({ defAFmt: v })}
              options={[
                { value: "mp3", label: "MP3" },
                { value: "m4a", label: "M4A (AAC)" },
                { value: "flac", label: "FLAC (Lossless)" },
                { value: "opus", label: "Opus" },
                { value: "wav", label: "WAV" },
              ]}
            />
          </FieldGroup>
        </TabsContent>

        <TabsContent value="downloader" className="flex flex-col gap-3 pt-3">
          <FieldGroup className="flex flex-col gap-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <SelectField
                id="set-ytdlp-cookies"
                label="Browser Cookies"
                value={settings.ytdlpCookies}
                onValueChange={(v) => updateSettings({ ytdlpCookies: v })}
                groups={SETTINGS_BROWSER_COOKIE_GROUPS}
              />
              <InputField
                id="set-ytdlp-fmt"
                label="Filename Format Template"
                value={settings.ytdlpFilenameFormat}
                onChange={(v) => updateSettings({ ytdlpFilenameFormat: v })}
              />
            </div>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <SwitchField
                id="set-ytdlp-sb"
                label="SponsorBlock Removal"
                checked={settings.ytdlpSponsorblock}
                onCheckedChange={(v) => updateSettings({ ytdlpSponsorblock: v })}
              />
              <SwitchField
                id="set-ytdlp-fixurl"
                label="Auto-Clean YouTube URLs"
                checked={settings.ytdlpAutoFixUrl}
                onCheckedChange={(v) => updateSettings({ ytdlpAutoFixUrl: v })}
              />
            </div>
          </FieldGroup>
        </TabsContent>

        <TabsContent value="shortcuts" className="pt-3">
          <div className="divide-y rounded-lg border text-xs">
            {SHORTCUTS.map((s) => (
              <div
                key={s.keys}
                className="flex items-center justify-between px-3 py-2"
              >
                <span className="text-muted-foreground">{s.action}</span>
                <Badge variant="outline" className="font-mono text-[11px]">
                  {s.keys}
                </Badge>
              </div>
            ))}
          </div>
        </TabsContent>
      </Tabs>
      )}

      <Separator />
      <div className="flex justify-end">
        <Button variant="outline" size="sm" onClick={resetSettings}>
          <RiRestartLine data-icon="inline-start" />
          Reset All Settings
        </Button>
      </div>
    </div>
  );
}

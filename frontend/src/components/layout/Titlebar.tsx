import { useEffect, useState } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  RiComputerLine,
  RiInformationLine,
  RiMoonLine,
  RiSearchLine,
  RiSunLine,
  RiToolsLine,
} from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useTheme } from "@/components/theme-provider";
import { isTauriRuntime, tauriApi } from "@/lib/tauri";
import { applyThemeModePatch, resolveColorMode } from "@/lib/themeEngine";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolsStore } from "@/stores/useToolsStore";

const TOOL_DISPLAY_NAMES: Record<string, string> = {
  ffmpeg: "FFmpeg",
  ffprobe: "FFprobe",
  ytdlp: "yt-dlp",
  deno: "Deno",
};

const RING_RADIUS = 7.5;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface TitlebarProps {
  onOpenToolsManager?: () => void;
  onOpenCommandPalette?: () => void;
  onOpenAbout?: () => void;
}

export function Titlebar({
  onOpenToolsManager,
  onOpenCommandPalette,
  onOpenAbout,
}: TitlebarProps) {
  const useSystemTitlebar = useSettingsStore(
    (s) => s.settings.useSystemTitlebar,
  );
  const updatingTool = useToolsStore((s) => s.updatingTool);
  const batchTotal = useToolsStore((s) => s.batchTotal);
  const batchCompleted = useToolsStore((s) => s.batchCompleted);
  const progressState = useToolsStore((s) => s.progressState);
  const { theme, setTheme } = useTheme();
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    const win = getCurrentWindow();
    win.isMaximized().then(setIsMaximized).catch(() => {});
    const unlistenPromise = win.onResized(() => {
      win.isMaximized().then(setIsMaximized).catch(() => {});
    });
    return () => {
      unlistenPromise.then((u) => u()).catch(() => {});
    };
  }, []);

  if (useSystemTitlebar) {
    return null;
  }

  const cycleTheme = () => {
    const next =
      theme === "dark" ? "light" : theme === "light" ? "system" : "dark";
    setTheme(next);
    const resolved = resolveColorMode(next);
    const current = useSettingsStore.getState().theme;
    useSettingsStore
      .getState()
      .updateTheme(applyThemeModePatch(current, resolved));
  };

  const overallPct =
    batchTotal > 1
      ? Math.min(
          100,
          Math.max(
            0,
            Math.round(
              ((batchCompleted + (progressState?.pct ?? 0) / 100) / batchTotal) *
                100,
            ),
          ),
        )
      : Math.min(100, Math.max(0, progressState?.pct ?? 0));
  const isIndeterminate =
    progressState?.phase === "updating" && (progressState?.pct ?? 0) === 0;
  const ringPct = isIndeterminate ? 30 : Math.max(4, overallPct);
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - ringPct / 100);

  return (
    <header
      data-tauri-drag-region
      className="relative flex h-10 shrink-0 items-center justify-between gap-2 border-b bg-background/95 pl-2 pr-0 select-none"
    >
      <div data-tauri-drag-region className="flex shrink-0 items-center gap-1.5">
        <SidebarTrigger />
        <span
          data-tauri-drag-region
          className="inline-flex h-7 items-center font-heading text-sm leading-none font-semibold tracking-tight"
        >
          AnEdiKit
        </span>
        {updatingTool && (
          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={onOpenToolsManager}
                  aria-label={`Updating ${TOOL_DISPLAY_NAMES[updatingTool] ?? updatingTool} ${overallPct}%`}
                  className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-[min(var(--radius-md),12px)] text-muted-foreground transition-colors hover:bg-muted/70 hover:text-foreground"
                />
              }
            >
              <svg
                className={`size-4 shrink-0 ${isIndeterminate ? "animate-spin" : ""}`}
                viewBox="0 0 20 20"
                aria-hidden="true"
              >
                <circle
                  cx="10"
                  cy="10"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  className="text-muted-foreground/25"
                />
                <circle
                  cx="10"
                  cy="10"
                  r={RING_RADIUS}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  strokeLinecap="round"
                  strokeDasharray={RING_CIRCUMFERENCE}
                  strokeDashoffset={strokeDashoffset}
                  transform="rotate(-90 10 10)"
                  className="text-primary transition-[stroke-dashoffset] duration-200"
                />
              </svg>
            </TooltipTrigger>
            <TooltipContent
              variant="card"
              side="bottom"
              sideOffset={8}
              className="w-64 gap-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium text-foreground">
                  Updating {TOOL_DISPLAY_NAMES[updatingTool] ?? updatingTool}
                  {batchTotal > 1
                    ? ` (${batchCompleted + 1} of ${batchTotal})`
                    : ""}
                </span>
                <span className="font-semibold text-primary tabular-nums">
                  {progressState?.pct ?? 0}%
                </span>
              </div>
              <Progress value={progressState?.pct ?? 0} />
              <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                <span className="truncate">
                  {progressState?.phase === "extracting"
                    ? `Extracting${progressState.detail ? `: ${progressState.detail}` : "..."}`
                    : progressState?.phase === "updating"
                      ? progressState.detail || "Checking for updates..."
                      : progressState?.detail || "Downloading..."}
                </span>
                <span className="shrink-0">Click to open</span>
              </div>
            </TooltipContent>
          </Tooltip>
        )}
      </div>

      {onOpenCommandPalette && (
        <button
          type="button"
          onClick={onOpenCommandPalette}
          title="Search tools, themes, and actions (Ctrl+K)"
          className="absolute left-1/2 flex h-7 w-[min(28rem,calc(100vw-26rem))] -translate-x-1/2 cursor-pointer items-center justify-between gap-2 rounded-md border bg-muted/40 pl-2.5 pr-1 text-xs text-muted-foreground transition-colors hover:border-primary/40 hover:bg-muted/70 hover:text-foreground"
        >
          <span className="flex items-center gap-1.5 truncate">
            <RiSearchLine className="size-3.5 shrink-0" />
            <span className="truncate">Search tools, themes, actions...</span>
          </span>
          <kbd className="inline-flex h-5 shrink-0 items-center justify-center rounded border bg-background/60 px-1.5 font-mono text-[10px] leading-none text-muted-foreground">
            Ctrl+K
          </kbd>
        </button>
      )}

      <div className="flex shrink-0 items-center gap-1">
        {onOpenToolsManager && (
          <Button
            variant="ghost"
            size="sm"
            onClick={onOpenToolsManager}
            title="Manage FFmpeg, yt-dlp, Deno & Python tools"
          >
            <RiToolsLine data-icon="inline-start" />
            Tools
          </Button>
        )}
        {onOpenAbout && (
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onOpenAbout}
            title="About AnEdiKit"
          >
            <RiInformationLine />
          </Button>
        )}

        <Button
          variant="ghost"
          size="icon-sm"
          onClick={cycleTheme}
          title={`Theme: ${theme}`}
        >
          {theme === "dark" ? (
            <RiMoonLine />
          ) : theme === "light" ? (
            <RiSunLine />
          ) : (
            <RiComputerLine />
          )}
        </Button>

        <div className="ml-1 flex h-10 items-stretch">
          <button
            type="button"
            onClick={() => tauriApi.minimizeWindow()}
            title="Minimize"
            className="inline-flex h-10 w-[46px] items-center justify-center text-foreground transition-colors hover:bg-foreground/10"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path d="M0 5.5h10" stroke="currentColor" strokeWidth="1" />
            </svg>
          </button>
          <button
            type="button"
            onClick={() => tauriApi.toggleMaximizeWindow()}
            title={isMaximized ? "Restore" : "Maximize"}
            className="inline-flex h-10 w-[46px] items-center justify-center text-foreground transition-colors hover:bg-foreground/10"
          >
            {isMaximized ? (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <path
                  d="M2.5 2.5v-2h7v7h-2M0.5 2.5h7v7h-7z"
                  stroke="currentColor"
                  strokeWidth="1"
                />
              </svg>
            ) : (
              <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
                <rect
                  x="0.5"
                  y="0.5"
                  width="9"
                  height="9"
                  stroke="currentColor"
                  strokeWidth="1"
                />
              </svg>
            )}
          </button>
          <button
            type="button"
            onClick={() => tauriApi.closeWindow()}
            title="Close"
            className="inline-flex h-10 w-[46px] items-center justify-center text-foreground transition-colors hover:bg-[#e81123] hover:text-white"
          >
            <svg width="10" height="10" viewBox="0 0 10 10" fill="none">
              <path
                d="M0.5 0.5l9 9M9.5 0.5l-9 9"
                stroke="currentColor"
                strokeWidth="1.05"
              />
            </svg>
          </button>
        </div>
      </div>
    </header>
  );
}

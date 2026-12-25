import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from "react";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Titlebar } from "@/components/layout/Titlebar";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { ConfirmDialogs } from "@/components/modals/ConfirmDialogs";
import { AllToolsDashboard } from "@/views/AllToolsDashboard";
import { FFMPEG_TOOL_SCHEMAS } from "@/config/ffmpegSchemas";
import { useTauriEvents } from "@/hooks/useTauriEvents";
import { setDefaultDirs } from "@/lib/smartOutputDir";
import { isTauriRuntime, tauriApi } from "@/lib/tauri";
import { applyThemeToDocument } from "@/lib/themeEngine";
import { useConfirmStore } from "@/stores/useConfirmStore";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolsStore } from "@/stores/useToolsStore";
import { setDetectedHardware } from "@core/commands.js";
import { isPdfToolId } from "@core/tool_metadata.js";

const AboutModal = lazy(() =>
  import("@/components/modals/AboutModal").then((m) => ({ default: m.AboutModal })),
);
const CommandPalette = lazy(() =>
  import("@/components/modals/CommandPalette").then((m) => ({ default: m.CommandPalette })),
);
const ToolsManagerModal = lazy(() =>
  import("@/components/modals/ToolsManagerModal").then((m) => ({ default: m.ToolsManagerModal })),
);

const SettingsView = lazy(() =>
  import("@/views/SettingsView").then((m) => ({ default: m.SettingsView })),
);
const FfmpegToolView = lazy(() =>
  import("@/views/FfmpegToolView").then((m) => ({ default: m.FfmpegToolView })),
);
const TrimView = lazy(() =>
  import("@/views/TrimView").then((m) => ({ default: m.TrimView })),
);
const MergeView = lazy(() =>
  import("@/views/MergeView").then((m) => ({ default: m.MergeView })),
);
const AudioTagsView = lazy(() =>
  import("@/views/AudioTagsView").then((m) => ({ default: m.AudioTagsView })),
);
const YtDlpToolView = lazy(() =>
  import("@/views/YtDlpToolView").then((m) => ({ default: m.YtDlpToolView })),
);
const ImageAiToolView = lazy(() =>
  import("@/views/ImageAiToolView").then((m) => ({ default: m.ImageAiToolView })),
);
const PdfToolsView = lazy(() =>
  import("@/views/PdfToolsView").then((m) => ({ default: m.PdfToolsView })),
);
const MediaPresetsHubView = lazy(() =>
  import("@/views/MediaPresetsHubView").then((m) => ({
    default: m.MediaPresetsHubView,
  })),
);
const KitWorkspaceView = lazy(() =>
  import("@/views/KitWorkspaceView").then((m) => ({ default: m.KitWorkspaceView })),
);

const IMAGE_AI_TOOLS = new Set([
  "bg_remover",
  "ai_upscaler",
  "vectorizer",
  "restore_denoise",
  "icon_generator",
  "metadata_cleaner",
]);

class WorkspaceErrorBoundary extends Component<
  { toolId: string; children: ReactNode },
  { error: Error | null; forTool: string }
> {
  state: { error: Error | null; forTool: string } = { error: null, forTool: "" };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidUpdate(prevProps: { toolId: string }) {
    if (prevProps.toolId !== this.props.toolId && this.state.error) {
      this.setState({ error: null, forTool: this.props.toolId });
    }
  }

  render() {
    if (this.state.error) {
      return (
        <div className="flex flex-col items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-xs">
          <span className="font-semibold text-destructive">
            This view encountered an unexpected error.
          </span>
          <span className="font-mono text-[11px] text-muted-foreground">
            {this.state.error.message}
          </span>
          <button
            type="button"
            onClick={() => {
              this.setState({ error: null });
              useNavigationStore.getState().setActiveTool("all_tools");
            }}
            className="rounded border px-2.5 py-1 font-medium hover:bg-accent"
          >
            Return to Dashboard
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

function ViewSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-48 w-full" />
    </div>
  );
}

function ActiveToolContent({ toolId }: { toolId: string }) {
  if (toolId === "all_tools") return <AllToolsDashboard />;
  if (toolId === "media_presets") return <MediaPresetsHubView />;
  if (toolId === "settings") return <SettingsView />;
  if (toolId === "trim") return <TrimView />;
  if (toolId === "merge") return <MergeView />;
  if (toolId === "audio_tags") return <AudioTagsView />;
  if (toolId.startsWith("ytdlp_")) return <YtDlpToolView key={toolId} toolId={toolId} />;
  if (IMAGE_AI_TOOLS.has(toolId)) return <ImageAiToolView key={toolId} toolId={toolId} />;
  if (isPdfToolId(toolId)) return <PdfToolsView key={toolId} toolId={toolId} />;
  if (toolId.startsWith("kit_")) return <KitWorkspaceView key={toolId} kitId={toolId} />;
  if (toolId in FFMPEG_TOOL_SCHEMAS) return <FfmpegToolView key={toolId} toolId={toolId} />;
  return <AllToolsDashboard />;
}

export function App() {
  useTauriEvents();
  const activeTool = useNavigationStore((s) => s.activeTool);
  const theme = useSettingsStore((s) => s.theme);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  useEffect(() => {
    if (!isTauriRuntime()) return;
    requestAnimationFrame(() => {
      getCurrentWindow().show().catch(() => {});
    });
  }, []);

  // Startup initialization: OS default folders, hardware capability probe,
  // saved titlebar decoration, and restored input-file validation.
  useEffect(() => {
    if (!isTauriRuntime()) return;
    const settings = useSettingsStore.getState().settings;
    if (settings.useSystemTitlebar) {
      tauriApi.setDecorations(true).catch(() => {});
    }

    tauriApi
      .getDefaultDirs()
      .then((dirs) => {
        setDefaultDirs(dirs);
        const cur = useSettingsStore.getState().settings.outputDir;
        if (!cur || cur === "C:\\Users\\User\\Videos") {
          useSettingsStore.getState().updateSettings({ outputDir: dirs.videos });
        }
      })
      .catch(() => {});

    window.setTimeout(() => {
      tauriApi
        .getHardwareInfo()
        .then((info) => {
          setDetectedHardware(info as unknown as Record<string, unknown>);
        })
        .catch(() => {});
    }, 250);

    const restoredInput = useMediaStore.getState().inputFile;
    if (restoredInput) {
      tauriApi
        .checkFileExists(restoredInput)
        .then((exists) => {
          if (exists) {
            void useMediaStore.getState().selectAndProbeFile(restoredInput);
          } else {
            useMediaStore.getState().clearInputFile();
          }
        })
        .catch(() => {});
    }

    let unlistenDrop: (() => void) | undefined;
    getCurrentWindow()
      .onDragDropEvent((event) => {
        if (event.payload.type === "drop" && event.payload.paths.length > 0) {
          window.dispatchEvent(
            new CustomEvent("anedikit:native-drop", {
              detail: { paths: event.payload.paths },
            }),
          );
        }
      })
      .then((fn) => {
        unlistenDrop = fn;
      })
      .catch(() => {});

    let autoUpdateTimer: number | undefined;
    if (settings.autoUpdateTools) {
      autoUpdateTimer = window.setTimeout(() => {
        void useToolsStore.getState().runAutoUpdateCheck();
      }, 1500);
    }

    return () => {
      if (autoUpdateTimer !== undefined) {
        window.clearTimeout(autoUpdateTimer);
      }
      unlistenDrop?.();
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        useNavigationStore.getState().setActiveTool("settings");
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        if (e.repeat) return;
        const hasOpenModal =
          toolsOpen ||
          paletteOpen ||
          aboutOpen ||
          Boolean(useConfirmStore.getState().overwritePrompt) ||
          useConfirmStore.getState().exitConfirmOpen ||
          Boolean(document.querySelector('[role="dialog"]'));
        if (hasOpenModal) return;
        const exec = useJobStore.getState().executor;
        if (exec?.canExecute && !useJobStore.getState().isRunning) {
          e.preventDefault();
          exec.onExecute();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [toolsOpen, paletteOpen, aboutOpen]);

  return (
    <TooltipProvider>
      <SidebarProvider className="flex h-screen w-screen flex-col overflow-hidden bg-background text-foreground">
        <Titlebar
          onOpenToolsManager={() => setToolsOpen(true)}
          onOpenCommandPalette={() => setPaletteOpen(true)}
          onOpenAbout={() => setAboutOpen(true)}
        />
        <div className="flex min-h-0 flex-1 overflow-hidden">
          <AppSidebar />
          <SidebarInset className="min-h-0 flex-1 overflow-hidden">
            <WorkspaceShell>
              <WorkspaceErrorBoundary toolId={activeTool}>
                <Suspense fallback={<ViewSkeleton />}>
                  <ActiveToolContent toolId={activeTool} />
                </Suspense>
              </WorkspaceErrorBoundary>
            </WorkspaceShell>
          </SidebarInset>
        </div>
        <Suspense fallback={null}>
          <ToolsManagerModal open={toolsOpen} onOpenChange={setToolsOpen} />
          <CommandPalette
            open={paletteOpen}
            onOpenChange={setPaletteOpen}
            onOpenToolsManager={() => setToolsOpen(true)}
          />
          <AboutModal open={aboutOpen} onOpenChange={setAboutOpen} />
        </Suspense>
        <ConfirmDialogs />
      </SidebarProvider>
    </TooltipProvider>
  );
}

export default App;

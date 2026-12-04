import { lazy, Suspense, useEffect, useState } from "react";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { Skeleton } from "@/components/ui/skeleton";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppSidebar } from "@/components/layout/AppSidebar";
import { Titlebar } from "@/components/layout/Titlebar";
import { WorkspaceShell } from "@/components/layout/WorkspaceShell";
import { AboutModal } from "@/components/modals/AboutModal";
import { CommandPalette } from "@/components/modals/CommandPalette";
import { ToolsManagerModal } from "@/components/modals/ToolsManagerModal";
import { FFMPEG_TOOL_SCHEMAS } from "@/config/ffmpegSchemas";
import { useTauriEvents } from "@/hooks/useTauriEvents";
import { applyThemeToDocument } from "@/lib/themeEngine";
import { useJobStore } from "@/stores/useJobStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { isPdfToolId } from "@core/tool_metadata.js";

const AllToolsDashboard = lazy(() =>
  import("@/views/AllToolsDashboard").then((m) => ({ default: m.AllToolsDashboard })),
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
  if (toolId === "settings") return <SettingsView />;
  if (toolId === "trim") return <TrimView />;
  if (toolId === "merge") return <MergeView />;
  if (toolId === "audio_tags") return <AudioTagsView />;
  if (toolId.startsWith("ytdlp_")) return <YtDlpToolView toolId={toolId} />;
  if (IMAGE_AI_TOOLS.has(toolId)) return <ImageAiToolView toolId={toolId} />;
  if (isPdfToolId(toolId)) return <PdfToolsView toolId={toolId} />;
  if (toolId.startsWith("kit_")) return <KitWorkspaceView kitId={toolId} />;
  if (toolId in FFMPEG_TOOL_SCHEMAS) return <FfmpegToolView toolId={toolId} />;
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
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      } else if ((e.ctrlKey || e.metaKey) && e.key === ",") {
        e.preventDefault();
        useNavigationStore.getState().setActiveTool("settings");
      } else if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        const exec = useJobStore.getState().executor;
        if (exec?.canExecute && !useJobStore.getState().isRunning) {
          e.preventDefault();
          exec.onExecute();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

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
              <Suspense fallback={<ViewSkeleton />}>
                <ActiveToolContent toolId={activeTool} />
              </Suspense>
            </WorkspaceShell>
          </SidebarInset>
        </div>
        <ToolsManagerModal open={toolsOpen} onOpenChange={setToolsOpen} />
        <CommandPalette
          open={paletteOpen}
          onOpenChange={setPaletteOpen}
          onOpenToolsManager={() => setToolsOpen(true)}
        />
        <AboutModal open={aboutOpen} onOpenChange={setAboutOpen} />
      </SidebarProvider>
    </TooltipProvider>
  );
}

export default App;

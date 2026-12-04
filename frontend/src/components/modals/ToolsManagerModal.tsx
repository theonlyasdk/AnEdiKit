import { useEffect, useState } from "react";
import {
  RiDeleteBinLine,
  RiDownloadCloud2Line,
  RiFilmLine,
  RiFolderOpenLine,
  RiInformationLine,
  RiRefreshLine,
  RiTerminalBoxLine,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { listenTauriEvent, tauriApi } from "@/lib/tauri";
import { cn } from "@/lib/utils";

interface ToolsManagerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const TOOL_ROWS = [
  {
    id: "ffmpeg",
    name: "FFmpeg",
    key: "ffmpeg_installed",
    updatable: true,
    icon: RiFilmLine,
    iconClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  },
  {
    id: "ffprobe",
    name: "FFprobe",
    key: "ffprobe_installed",
    updatable: false,
    icon: RiInformationLine,
    iconClass: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  {
    id: "ytdlp",
    name: "yt-dlp",
    key: "ytdlp_installed",
    updatable: true,
    icon: RiDownloadCloud2Line,
    iconClass: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  {
    id: "deno",
    name: "Deno",
    key: "deno_installed",
    updatable: true,
    icon: RiTerminalBoxLine,
    iconClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
];

export function ToolsManagerModal({
  open,
  onOpenChange,
}: ToolsManagerModalProps) {
  const [versions, setVersions] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [updatingTool, setUpdatingTool] = useState<string | null>(null);
  const [downloadPct, setDownloadPct] = useState<number>(0);

  const refresh = async () => {
    setLoading(true);
    try {
      const res = await tauriApi.checkToolVersions();
      setVersions(res);
    } catch {
      // ignore in non-Tauri preview
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    refresh();
  }, [open]);

  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listenTauriEvent("tool_download_progress", (payload) => {
      if (payload) setDownloadPct(Math.round(payload.pct));
    }).then((u) => {
      unlisten = u;
    });
    return () => unlisten?.();
  }, []);

  const handleUpdate = async (toolId: string) => {
    setUpdatingTool(toolId);
    setDownloadPct(0);
    try {
      await tauriApi.updateTool(toolId);
      await refresh();
    } finally {
      setUpdatingTool(null);
    }
  };

  const handleDelete = async (toolId: string) => {
    await tauriApi.deleteTool(toolId);
    await refresh();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>System Tools Manager</DialogTitle>
          <DialogDescription>
            Check installed versions, download updates, or manage local binaries.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div className="divide-y overflow-hidden rounded-lg border bg-card">
            {TOOL_ROWS.map((row) => {
              const ver = versions[row.key] || "Unknown";
              const isMissing = ver === "Not Found" || ver === "Unknown";
              const isUpdating = updatingTool === row.id;
              const Icon = row.icon;
              return (
                <div key={row.id} className="flex flex-col gap-2 px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-md",
                          row.iconClass,
                        )}
                      >
                        <Icon className="size-4" />
                      </div>
                      <span className="w-16 shrink-0 text-sm font-medium">
                        {row.name}
                      </span>
                      <Badge
                        variant={isMissing ? "destructive" : "secondary"}
                        className="truncate font-mono text-xs"
                      >
                        {ver}
                      </Badge>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {row.updatable && (
                        <Button
                          variant={isMissing ? "default" : "outline"}
                          size="sm"
                          disabled={!!updatingTool}
                          onClick={() => handleUpdate(row.id)}
                        >
                          <RiDownloadCloud2Line data-icon="inline-start" />
                          {isUpdating
                            ? isMissing
                              ? "Installing..."
                              : "Updating..."
                            : isMissing
                              ? "Install"
                              : "Update"}
                        </Button>
                      )}
                      {row.updatable && !isMissing && (
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={!!updatingTool}
                          onClick={() => handleDelete(row.id)}
                          className="text-muted-foreground hover:text-destructive"
                          title={`Delete ${row.name}`}
                        >
                          <RiDeleteBinLine />
                        </Button>
                      )}
                    </div>
                  </div>
                  {isUpdating && <Progress value={downloadPct} />}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() => tauriApi.openBinariesFolder()}
            >
              <RiFolderOpenLine data-icon="inline-start" />
              Open Binaries Folder
            </Button>
            <Button size="sm" onClick={refresh} disabled={loading}>
              <RiRefreshLine data-icon="inline-start" />
              {loading ? "Checking..." : "Refresh"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { useEffect, useRef, useState } from "react";
import {
  RiCheckLine,
  RiDeleteBinLine,
  RiExternalLinkLine,
  RiFolderOpenLine,
  RiHistoryLine,
  RiPlayFill,
  RiStopFill,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { tauriApi } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import { useJobStore } from "@/stores/useJobStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { TOOL_METADATA } from "@core/tool_metadata.js";

function formatFinishMessage(
  message: string | undefined,
  success: boolean,
): string {
  const raw = (message ?? "").trim();
  if (!success) return raw || "Failed";
  if (!raw) return "Completed";
  if (/^download completed successfully$/i.test(raw)) return "Downloaded";
  if (/cpu fallback/i.test(raw)) return "Completed (CPU)";
  if (/completed successfully$/i.test(raw)) return "Completed";
  return raw;
}

interface ExecuteBarProps {
  canExecute: boolean;
  disabledReason?: string;
  onExecute: () => void;
  onCancel: () => void;
  actionLabel?: string;
}

export function ExecuteBar({
  canExecute,
  disabledReason,
  onExecute,
  onCancel,
  actionLabel = "Run Task",
  hasExecutor = true,
}: ExecuteBarProps & { hasExecutor?: boolean }) {
  const isRunning = useJobStore((s) => s.isRunning);
  const progress = useJobStore((s) => s.progress);
  const lastFinish = useJobStore((s) => s.lastFinish);
  const lastOutputPath = useJobStore((s) => s.lastOutputPath);
  const logs = useJobStore((s) => s.logs);
  const history = useJobStore((s) => s.history);
  const clearHistory = useJobStore((s) => s.clearHistory);
  const setActiveTool = useNavigationStore((s) => s.setActiveTool);
  const [activityOpen, setActivityOpen] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [copiedLogs, setCopiedLogs] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const handleCopyLogs = async () => {
    if (logs.length === 0) return;
    const text = logs.map((l) => l.line).join("\n");
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedLogs(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopiedLogs(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const pct = progress?.pct ?? 0;
  const runningCount = history.filter((h) => h.status === "running").length;
  const doneCount = history.filter((h) => h.status === "done").length;

  const handleOpenPath = (path: string) => {
    setActionError(null);
    tauriApi.openFile(path).catch((err) => {
      setActionError(`Unable to open output: ${String(err)}`);
    });
  };

  const handleShowFolder = (path: string) => {
    setActionError(null);
    tauriApi.showInFolder(path).catch((err) => {
      setActionError(`Unable to open folder: ${String(err)}`);
    });
  };

  return (
    <div className="flex items-center justify-between gap-3">
      <div
        role="status"
        aria-live="polite"
        className="flex min-w-0 flex-wrap items-center gap-2 text-xs text-muted-foreground"
      >
        {isRunning ? (
          <>
            <Badge variant="secondary">{pct}%</Badge>
            {progress?.playlist_item != null && progress?.playlist_total != null && (
              <Badge variant="outline">
                Item {progress.playlist_item} / {progress.playlist_total}
              </Badge>
            )}
            {progress?.eta && <span>ETA {progress.eta}</span>}
            {progress?.speed && progress.speed !== "--" && <span>{progress.speed}</span>}
            {progress?.fps && progress.fps !== "0" && progress.fps !== "--" && (
              <span>{progress.fps} fps</span>
            )}
          </>
        ) : actionError ? (
          <span className="truncate text-destructive">{actionError}</span>
        ) : !canExecute && disabledReason && hasExecutor ? (
          <span>{disabledReason}</span>
        ) : lastFinish ? (
          <>
            <button
              type="button"
              disabled={logs.length === 0}
              onClick={() => void handleCopyLogs()}
              title={
                logs.length > 0
                  ? `${lastFinish.message || (lastFinish.success ? "Completed" : "Failed")} — Click to copy execution logs`
                  : lastFinish.message || undefined
              }
              className={cn(
                "inline-flex h-5 items-center overflow-hidden rounded-4xl border px-2 py-0.5 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-300 ease-out",
                logs.length > 0 && "cursor-pointer",
                copiedLogs
                  ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                  : lastFinish.success
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 hover:bg-emerald-500/15 dark:text-emerald-400"
                    : "border-destructive/30 bg-destructive/10 text-destructive hover:bg-destructive/15",
              )}
            >
              <span
                className={cn(
                  "grid transition-[grid-template-columns,opacity,filter] duration-300 ease-out",
                  copiedLogs
                    ? "grid-cols-[0fr] opacity-0 blur-[4px]"
                    : "grid-cols-[1fr] opacity-100 blur-0",
                )}
              >
                <span className="inline-flex min-w-0 items-center gap-1 overflow-hidden">
                  {lastFinish.success && (
                    <RiCheckLine className="size-3 shrink-0" />
                  )}
                  <span>
                    {formatFinishMessage(lastFinish.message, lastFinish.success)}
                  </span>
                </span>
              </span>
              <span
                className={cn(
                  "grid transition-[grid-template-columns,opacity,filter] duration-300 ease-out",
                  copiedLogs
                    ? "grid-cols-[1fr] opacity-100 blur-0"
                    : "grid-cols-[0fr] opacity-0 blur-[4px]",
                )}
              >
                <span className="inline-flex min-w-0 items-center gap-1 overflow-hidden">
                  <RiCheckLine className="size-3 shrink-0" />
                  <span>Copied logs</span>
                </span>
              </span>
            </button>
            {lastFinish.success && lastOutputPath && (
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => handleOpenPath(lastOutputPath)}
                  title="Open output file"
                >
                  <RiExternalLinkLine data-icon="inline-start" />
                  Open
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => handleShowFolder(lastOutputPath)}
                  title="Show in folder"
                >
                  <RiFolderOpenLine data-icon="inline-start" />
                  Folder
                </Button>
              </div>
            )}
          </>
        ) : (
          <span>Ready</span>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {history.length > 0 && (
          <Sheet open={activityOpen} onOpenChange={setActivityOpen}>
            <SheetTrigger
              render={
                <Button variant="ghost" size="sm" title="View job activity">
                  <RiHistoryLine data-icon="inline-start" />
                  <span>
                    {runningCount > 0
                      ? `${runningCount} running · ${doneCount} done`
                      : `${doneCount} done`}
                  </span>
                </Button>
              }
            />
            <SheetContent side="right" className="w-80 sm:max-w-sm">
              <SheetHeader>
                <div className="flex items-center justify-between">
                  <SheetTitle>Activity</SheetTitle>
                  <Button variant="ghost" size="xs" onClick={clearHistory}>
                    <RiDeleteBinLine data-icon="inline-start" />
                    Clear
                  </Button>
                </div>
                <SheetDescription>
                  Recent and active background tasks across all tools.
                </SheetDescription>
              </SheetHeader>
              <ScrollArea className="mt-4 h-[calc(100vh-8rem)]">
                <div className="divide-y rounded-md border">
                  {history.map((job) => (
                    <div
                      key={job.id}
                      className="flex flex-col gap-1.5 px-3 py-2 text-xs"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveTool(job.toolId);
                            setActivityOpen(false);
                          }}
                          className="truncate font-medium hover:text-primary"
                        >
                          {TOOL_METADATA[job.toolId]?.title || job.toolId}
                        </button>
                        <Badge
                          variant={
                            job.status === "done"
                              ? "secondary"
                              : job.status === "error"
                                ? "destructive"
                                : "outline"
                          }
                        >
                          {job.status}
                        </Badge>
                      </div>
                      {job.message && (
                        <span className="truncate text-[11px] text-muted-foreground">
                          {job.message}
                        </span>
                      )}
                      {job.status === "done" && job.outputPath && (
                        <div className="flex items-center gap-1">
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => handleOpenPath(job.outputPath!)}
                          >
                            Open
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() => handleShowFolder(job.outputPath!)}
                          >
                            Folder
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </ScrollArea>
            </SheetContent>
          </Sheet>
        )}

        {isRunning ? (
          <Button variant="destructive" size="sm" onClick={onCancel}>
            <RiStopFill data-icon="inline-start" />
            Cancel
          </Button>
        ) : hasExecutor ? (
          <Button size="sm" onClick={onExecute} disabled={!canExecute}>
            <RiPlayFill data-icon="inline-start" />
            {actionLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

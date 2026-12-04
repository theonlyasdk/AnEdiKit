import { useState } from "react";
import {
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
import { useJobStore } from "@/stores/useJobStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { TOOL_METADATA } from "@core/tool_metadata.js";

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
}: ExecuteBarProps) {
  const isRunning = useJobStore((s) => s.isRunning);
  const progress = useJobStore((s) => s.progress);
  const lastFinish = useJobStore((s) => s.lastFinish);
  const lastOutputPath = useJobStore((s) => s.lastOutputPath);
  const history = useJobStore((s) => s.history);
  const clearHistory = useJobStore((s) => s.clearHistory);
  const setActiveTool = useNavigationStore((s) => s.setActiveTool);
  const [activityOpen, setActivityOpen] = useState(false);

  const pct = progress?.pct ?? 0;
  const runningCount = history.filter((h) => h.status === "running").length;
  const doneCount = history.filter((h) => h.status === "done").length;

  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        {isRunning ? (
          <>
            <Badge variant="secondary">{pct}%</Badge>
            {progress?.eta && <span>ETA {progress.eta}</span>}
            {progress?.speed && <span>{progress.speed}</span>}
            {progress?.fps && progress.fps !== "0" && <span>{progress.fps} fps</span>}
          </>
        ) : lastFinish ? (
          <>
            <Badge variant={lastFinish.success ? "secondary" : "destructive"}>
              {lastFinish.message || (lastFinish.success ? "Completed" : "Failed")}
            </Badge>
            {lastFinish.success && lastOutputPath && (
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => tauriApi.openFile(lastOutputPath).catch(() => {})}
                  title="Open output file"
                >
                  <RiExternalLinkLine data-icon="inline-start" />
                  Open
                </Button>
                <Button
                  variant="ghost"
                  size="xs"
                  onClick={() => tauriApi.showInFolder(lastOutputPath).catch(() => {})}
                  title="Show in folder"
                >
                  <RiFolderOpenLine data-icon="inline-start" />
                  Folder
                </Button>
              </div>
            )}
          </>
        ) : !canExecute && disabledReason ? (
          <span>{disabledReason}</span>
        ) : (
          <span>Ready</span>
        )}
      </div>

      <div className="flex items-center gap-2">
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
                            onClick={() =>
                              tauriApi.openFile(job.outputPath!).catch(() => {})
                            }
                          >
                            Open
                          </Button>
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              tauriApi.showInFolder(job.outputPath!).catch(() => {})
                            }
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
        ) : (
          <Button size="sm" onClick={onExecute} disabled={!canExecute}>
            <RiPlayFill data-icon="inline-start" />
            {actionLabel}
          </Button>
        )}
      </div>
    </div>
  );
}

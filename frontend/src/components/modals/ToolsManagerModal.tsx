import { useEffect, useState, type ReactElement } from "react";
import {
  RiArrowRightLine,
  RiCheckLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiDownloadCloud2Line,
  RiErrorWarningLine,
  RiFilmLine,
  RiFolderOpenLine,
  RiInformationLine,
  RiLoaderLine,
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
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { tauriApi } from "@/lib/tauri";
import { getToolStatus, type ToolId } from "@/lib/toolVersions";
import { cn } from "@/lib/utils";
import { getOutdatedToolIds, useToolsStore } from "@/stores/useToolsStore";

interface ToolsManagerModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ToolRowConfig {
  id: ToolId;
  name: string;
  key: string;
  managedKey: string;
  updatable: boolean;
  icon: typeof RiFilmLine;
  iconClass: string;
}

const TOOL_ROWS: ToolRowConfig[] = [
  {
    id: "ffmpeg",
    name: "FFmpeg",
    key: "ffmpeg_installed",
    managedKey: "ffmpeg_managed",
    updatable: true,
    icon: RiFilmLine,
    iconClass: "bg-blue-500/10 text-blue-600 dark:text-blue-400",
  },
  {
    id: "ffprobe",
    name: "FFprobe",
    key: "ffprobe_installed",
    managedKey: "ffprobe_managed",
    updatable: false,
    icon: RiInformationLine,
    iconClass: "bg-sky-500/10 text-sky-600 dark:text-sky-400",
  },
  {
    id: "ytdlp",
    name: "yt-dlp",
    key: "ytdlp_installed",
    managedKey: "ytdlp_managed",
    updatable: true,
    icon: RiDownloadCloud2Line,
    iconClass: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
  },
  {
    id: "deno",
    name: "Deno",
    key: "deno_installed",
    managedKey: "deno_managed",
    updatable: true,
    icon: RiTerminalBoxLine,
    iconClass: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  },
];

interface ToolSourcePopoverProps {
  row: ToolRowConfig;
  ver: string;
  latestVer?: string;
  isMissing: boolean;
  isSystemPath: boolean;
  isUpdateAvailable: boolean;
  isBusy: boolean;
  align?: "start" | "center" | "end";
  onInstallOrUpdate: (targetId: ToolId) => void;
  onOpenFolder: () => void;
  trigger: ReactElement;
}

function ToolSourcePopover({
  row,
  ver,
  latestVer,
  isMissing,
  isSystemPath,
  isUpdateAvailable,
  isBusy,
  align = "start",
  onInstallOrUpdate,
  onOpenFolder,
  trigger,
}: ToolSourcePopoverProps) {
  const [popoverOpen, setPopoverOpen] = useState(false);
  const targetToolId: ToolId = row.id === "ffprobe" ? "ffmpeg" : row.id;

  return (
    <Popover open={popoverOpen} onOpenChange={setPopoverOpen}>
      <PopoverTrigger render={trigger} />
      <PopoverContent side="bottom" align={align} sideOffset={8}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium text-foreground">{row.name}</span>
          {isSystemPath ? (
            <Badge
              variant="outline"
              className="border-sky-500/30 bg-sky-500/10 text-sky-600 dark:text-sky-400"
            >
              System PATH
            </Badge>
          ) : isMissing ? (
            <Badge variant="destructive">Not Installed</Badge>
          ) : (
            <Badge
              variant="outline"
              className="border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
            >
              AnEdiKit Managed
            </Badge>
          )}
        </div>

        <p className="leading-relaxed text-muted-foreground">
          {isSystemPath
            ? row.id === "ffprobe"
              ? `Using system PATH binary (${ver}). Switching FFmpeg to AnEdiKit Managed also manages FFprobe.`
              : `Using system PATH binary (${ver}). Switch to AnEdiKit Managed to enable one-click updates.`
            : isMissing
              ? row.id === "ffprobe"
                ? "FFprobe is missing. Installing FFmpeg also installs FFprobe."
                : `${row.name} is not installed locally or on your system PATH.`
              : row.id === "ffprobe"
                ? `Managed in AnEdiKit's binaries folder (${ver}), bundled with FFmpeg.`
                : `Managed in AnEdiKit's binaries folder (${ver}).`}
        </p>

        {isSystemPath ? (
          <Button
            size="sm"
            className="w-full"
            disabled={isBusy}
            onClick={() => {
              setPopoverOpen(false);
              onInstallOrUpdate(targetToolId);
            }}
          >
            <RiDownloadCloud2Line data-icon="inline-start" />
            Switch to AnEdiKit Managed
          </Button>
        ) : isMissing ? (
          <Button
            size="sm"
            className="w-full"
            disabled={isBusy}
            onClick={() => {
              setPopoverOpen(false);
              onInstallOrUpdate(targetToolId);
            }}
          >
            <RiDownloadCloud2Line data-icon="inline-start" />
            Install AnEdiKit Managed
          </Button>
        ) : isUpdateAvailable && latestVer ? (
          <Button
            size="sm"
            className="w-full"
            disabled={isBusy}
            onClick={() => {
              setPopoverOpen(false);
              onInstallOrUpdate(targetToolId);
            }}
          >
            <RiDownloadCloud2Line data-icon="inline-start" />
            Update to {latestVer}
          </Button>
        ) : (
          <Button
            variant="outline"
            size="sm"
            className="w-full"
            onClick={() => {
              setPopoverOpen(false);
              onOpenFolder();
            }}
          >
            <RiFolderOpenLine data-icon="inline-start" />
            Open Binaries Folder
          </Button>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function ToolsManagerModal({
  open,
  onOpenChange,
}: ToolsManagerModalProps) {
  const versions = useToolsStore((s) => s.versions);
  const latestVersions = useToolsStore((s) => s.latestVersions);
  const loadingLocal = useToolsStore((s) => s.loadingLocal);
  const checkingLatest = useToolsStore((s) => s.checkingLatest);
  const latestCheckFailed = useToolsStore((s) => s.latestCheckFailed);
  const updatingTool = useToolsStore((s) => s.updatingTool);
  const batchTotal = useToolsStore((s) => s.batchTotal);
  const batchCompleted = useToolsStore((s) => s.batchCompleted);
  const deletingTool = useToolsStore((s) => s.deletingTool);
  const progressState = useToolsStore((s) => s.progressState);
  const errorMsg = useToolsStore((s) => s.errorMsg);

  const loadVersions = useToolsStore((s) => s.loadVersions);
  const updateSingleTool = useToolsStore((s) => s.updateSingleTool);
  const updateAllTools = useToolsStore((s) => s.updateAllTools);
  const cancelUpdate = useToolsStore((s) => s.cancelUpdate);
  const deleteTool = useToolsStore((s) => s.deleteTool);
  const clearError = useToolsStore((s) => s.clearError);

  const [confirmDeleteTool, setConfirmDeleteTool] = useState<ToolId | null>(
    null,
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const isBusy = !!updatingTool || !!deletingTool;
  const combinedError = localError || errorMsg;
  const outdatedIds = getOutdatedToolIds(
    versions,
    latestVersions,
    loadingLocal,
    true,
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;

    const run = async () => {
      await Promise.resolve();
      if (cancelled) return;
      setConfirmDeleteTool(null);
      setLocalError(null);
      const state = useToolsStore.getState();
      if (!state.updatingTool && !state.deletingTool) {
        await state.loadVersions(false);
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!confirmDeleteTool) return;
    const timer = window.setTimeout(() => {
      setConfirmDeleteTool(null);
    }, 3500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteTool]);

  const handleDelete = async (toolId: ToolId) => {
    if (confirmDeleteTool !== toolId) {
      setConfirmDeleteTool(toolId);
      return;
    }
    setConfirmDeleteTool(null);
    setLocalError(null);
    await deleteTool(toolId);
  };

  const handleDialogOpenChange = (nextOpen: boolean) => {
    if (!nextOpen && deletingTool) return;
    if (!nextOpen) {
      setConfirmDeleteTool(null);
      setLocalError(null);
      clearError();
    }
    onOpenChange(nextOpen);
  };

  return (
    <Dialog open={open} onOpenChange={handleDialogOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>System Tools Manager</DialogTitle>
          <DialogDescription>
            Check installed versions, download updates, or manage local binaries.
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-w-0 flex-col gap-3">
          {combinedError && (
            <div
              role="alert"
              className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {combinedError}
            </div>
          )}
          <div className="w-full min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
            {TOOL_ROWS.map((row) => {
              const rawVer = versions[row.key];
              const isInitialLoading = loadingLocal && rawVer === undefined;
              const ver = isInitialLoading
                ? "Checking..."
                : rawVer || "Unknown";
              const latestVer = latestVersions[row.id];
              const status = getToolStatus(rawVer, latestVer, loadingLocal);
              const isMissing = status === "missing";
              const isManaged = versions[row.managedKey] !== "false";
              const isSystemPath = !isInitialLoading && !isMissing && !isManaged;
              const isUpToDate = status === "up_to_date" && isManaged;
              const isUpdateAvailable = status === "update_available" && isManaged;
              const isUpdating = updatingTool === row.id;
              const isDeleting = deletingTool === row.id;
              const isConfirmingDelete = confirmDeleteTool === row.id;
              const Icon = row.icon;

              const handlePopoverInstallOrUpdate = (targetId: ToolId) => {
                setConfirmDeleteTool(null);
                setLocalError(null);
                void updateSingleTool(targetId);
              };

              const handlePopoverOpenFolder = () => {
                tauriApi.openBinariesFolder().catch((err) => {
                  setLocalError(
                    `Unable to open binaries folder: ${String(err)}`,
                  );
                });
              };

              return (
                <div key={row.id} className="flex flex-col gap-2 px-3.5 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      {isInitialLoading ? (
                        <div
                          className={cn(
                            "flex size-7 shrink-0 items-center justify-center rounded-md",
                            row.iconClass,
                          )}
                        >
                          <Icon className="size-4" />
                        </div>
                      ) : (
                        <ToolSourcePopover
                          row={row}
                          ver={ver}
                          latestVer={latestVer}
                          isMissing={isMissing}
                          isSystemPath={isSystemPath}
                          isUpdateAvailable={isUpdateAvailable}
                          isBusy={isBusy}
                          align="start"
                          onInstallOrUpdate={handlePopoverInstallOrUpdate}
                          onOpenFolder={handlePopoverOpenFolder}
                          trigger={
                            <button
                              type="button"
                              aria-label={`${row.name} source details`}
                              className={cn(
                                "flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md",
                                row.iconClass,
                              )}
                            >
                              <Icon className="size-4" />
                            </button>
                          }
                        />
                      )}
                      <span className="w-16 shrink-0 text-sm font-medium">
                        {row.name}
                      </span>
                      <div className="flex min-w-0 flex-1 items-center gap-1.5">
                        <Badge
                          variant={isMissing ? "destructive" : "secondary"}
                          className="w-auto max-w-full min-w-0 shrink font-mono text-xs"
                          title={ver}
                        >
                          <span className="min-w-0 truncate">{ver}</span>
                        </Badge>
                        {!isInitialLoading &&
                          !isMissing &&
                          isUpdateAvailable &&
                          latestVer && (
                            <>
                              <RiArrowRightLine
                                className="size-3.5 shrink-0 text-muted-foreground"
                                aria-hidden="true"
                              />
                              <Badge
                                variant="outline"
                                className="shrink-0 border-amber-500/30 bg-amber-500/10 font-mono text-xs text-amber-600 dark:text-amber-400"
                              >
                                {latestVer}
                              </Badge>
                            </>
                          )}
                        {!isInitialLoading &&
                          !isMissing &&
                          !isSystemPath &&
                          checkingLatest &&
                          !latestVer && (
                            <span className="inline-flex min-w-0 items-center gap-1 truncate text-xs text-muted-foreground">
                              <RiLoaderLine className="size-3.5 shrink-0 animate-spin" />
                              <span className="truncate">Checking...</span>
                            </span>
                          )}
                        {!isInitialLoading &&
                          !isMissing &&
                          !isSystemPath &&
                          !checkingLatest &&
                          latestCheckFailed &&
                          !latestVer && (
                            <Badge
                              variant="outline"
                              className="shrink-0 border-border/60 text-muted-foreground"
                              title="Unable to reach GitHub releases"
                            >
                              <RiErrorWarningLine data-icon="inline-start" />
                              Offline
                            </Badge>
                          )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-1">
                      {isUpdating ? (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-24 justify-center"
                          onClick={() => void cancelUpdate()}
                        >
                          <RiCloseLine data-icon="inline-start" />
                          Cancel
                        </Button>
                      ) : isInitialLoading ? (
                        <div className="h-7 w-24 shrink-0" aria-hidden="true" />
                      ) : isSystemPath ? (
                        <ToolSourcePopover
                          row={row}
                          ver={ver}
                          latestVer={latestVer}
                          isMissing={isMissing}
                          isSystemPath={isSystemPath}
                          isUpdateAvailable={isUpdateAvailable}
                          isBusy={isBusy}
                          align="end"
                          onInstallOrUpdate={handlePopoverInstallOrUpdate}
                          onOpenFolder={handlePopoverOpenFolder}
                          trigger={
                            <button
                              type="button"
                              className="inline-flex h-7 w-24 shrink-0 cursor-pointer items-center justify-center rounded-[min(var(--radius-md),12px)] border border-sky-500/30 bg-sky-500/10 px-2 text-xs font-medium text-sky-600 transition-colors hover:bg-sky-500/20 dark:text-sky-400"
                              title={`${row.name} is managed externally on system PATH`}
                            >
                              System
                            </button>
                          }
                        />
                      ) : isUpToDate ? (
                        <Badge
                          variant="outline"
                          className="h-7 w-24 justify-center rounded-[min(var(--radius-md),12px)] border-emerald-500/30 bg-emerald-500/10 px-2 text-emerald-600 dark:text-emerald-400"
                        >
                          <RiCheckLine data-icon="inline-start" />
                          Up to date
                        </Badge>
                      ) : row.updatable ? (
                        isMissing ||
                        isUpdateAvailable ||
                        (!checkingLatest && latestCheckFailed) ? (
                          <Button
                            variant={
                              isMissing || isUpdateAvailable
                                ? "default"
                                : "outline"
                            }
                            size="sm"
                            className="w-24 justify-center"
                            disabled={isBusy || checkingLatest}
                            onClick={() => {
                              setConfirmDeleteTool(null);
                              setLocalError(null);
                              void updateSingleTool(row.id);
                            }}
                          >
                            <RiDownloadCloud2Line data-icon="inline-start" />
                            {isMissing ? "Install" : "Update"}
                          </Button>
                        ) : (
                          <div className="h-7 w-24 shrink-0" aria-hidden="true" />
                        )
                      ) : (
                        <Badge
                          variant="outline"
                          className="h-7 w-24 justify-center rounded-[min(var(--radius-md),12px)] border-border/60 text-muted-foreground"
                          title="Updated and removed together with FFmpeg"
                        >
                          Bundled
                        </Badge>
                      )}
                      {row.updatable && !isInitialLoading && !isMissing ? (
                        <Button
                          variant={isConfirmingDelete ? "destructive" : "ghost"}
                          size={isConfirmingDelete ? "sm" : "icon-sm"}
                          disabled={isBusy || !isManaged}
                          onClick={() => void handleDelete(row.id)}
                          className={cn(
                            !isConfirmingDelete &&
                              "text-muted-foreground hover:text-destructive",
                          )}
                          title={
                            !isManaged
                              ? `${row.name} is on system PATH and cannot be deleted from here`
                              : row.id === "ffmpeg"
                                ? "Delete FFmpeg & FFprobe"
                                : `Delete ${row.name}`
                          }
                        >
                          <RiDeleteBinLine
                            data-icon={
                              isConfirmingDelete ? "inline-start" : undefined
                            }
                          />
                          {isDeleting
                            ? "Deleting..."
                            : isConfirmingDelete
                              ? "Confirm"
                              : null}
                        </Button>
                      ) : (
                        <div className="size-7 shrink-0" aria-hidden="true" />
                      )}
                    </div>
                  </div>
                  {isUpdating && progressState && (
                    <div className="flex flex-col gap-2">
                      <Progress value={progressState.pct} />
                      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                        <span className="truncate">
                          {progressState.phase === "extracting"
                            ? `Extracting${progressState.detail ? `: ${progressState.detail}` : "..."}`
                            : progressState.phase === "updating"
                              ? progressState.detail || "Checking for updates..."
                              : `Downloading ${progressState.pct}%${progressState.detail ? ` • ${progressState.detail}` : ""}`}
                        </span>
                        {batchTotal > 1 && (
                          <span className="shrink-0 font-mono">
                            {batchCompleted + 1}/{batchTotal}
                          </span>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                tauriApi.openBinariesFolder().catch((err) => {
                  setLocalError(
                    `Unable to open binaries folder: ${String(err)}`,
                  );
                })
              }
            >
              <RiFolderOpenLine data-icon="inline-start" />
              Open Binaries Folder
            </Button>
            <div className="flex items-center gap-2">
              {outdatedIds.length > 0 && (
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={isBusy || loadingLocal || checkingLatest}
                  onClick={() => {
                    setConfirmDeleteTool(null);
                    setLocalError(null);
                    void updateAllTools();
                  }}
                >
                  <RiDownloadCloud2Line data-icon="inline-start" />
                  {updatingTool && batchTotal > 1
                    ? `Updating (${batchCompleted + 1}/${batchTotal})`
                    : `Update All (${outdatedIds.length})`}
                </Button>
              )}
              <Button
                size="sm"
                onClick={() => {
                  setLocalError(null);
                  void loadVersions(true);
                }}
                disabled={loadingLocal || checkingLatest || isBusy}
              >
                <RiRefreshLine data-icon="inline-start" />
                {loadingLocal || checkingLatest ? "Checking..." : "Refresh"}
              </Button>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

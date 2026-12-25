import {
  RiAlertLine,
  RiPlayList2Line,
  RiPlayFill,
  RiStopCircleLine,
} from "@remixicon/react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { canAcquireForegroundJob, createJobId } from "@/lib/jobRunner";
import { formatResumeSummary } from "@/lib/playlistResume";
import { tauriApi } from "@/lib/tauri";
import { useConfirmStore } from "@/stores/useConfirmStore";
import { useJobStore } from "@/stores/useJobStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useToolParamsStore } from "@/stores/useToolParamsStore";

export function ConfirmDialogs() {
  const overwritePrompt = useConfirmStore((s) => s.overwritePrompt);
  const resolveOverwrite = useConfirmStore((s) => s.resolveOverwrite);
  const exitConfirmOpen = useConfirmStore((s) => s.exitConfirmOpen);
  const setExitConfirmOpen = useConfirmStore((s) => s.setExitConfirmOpen);
  const resumePromptOpen = useConfirmStore((s) => s.resumePromptOpen);
  const setResumePromptOpen = useConfirmStore((s) => s.setResumePromptOpen);

  const isRunning = useJobStore((s) => s.isRunning);
  const activeToolId = useJobStore((s) => s.activeToolId);
  const pendingPlaylistResume = useJobStore((s) => s.pendingPlaylistResume);
  const clearPendingResume = useJobStore((s) => s.clearPendingResume);

  const isPlaylistRunning = activeToolId === "ytdlp_playlist";

  const handleResumeFromDialog = async () => {
    const pending = useJobStore.getState().pendingPlaylistResume;
    setResumePromptOpen(false);
    if (!pending) return;

    useToolParamsStore
      .getState()
      .setToolParam("ytdlp_playlist", "ytdlp-url-input", pending.targetUrl);
    useNavigationStore.getState().setActiveTool("ytdlp_playlist");

    if (!canAcquireForegroundJob()) return;
    const jobStore = useJobStore.getState();
    jobStore.clearLogs();
    const jobId = createJobId();
    const started = jobStore.startJob(
      "ytdlp_playlist",
      pending.destination,
      jobId,
    );
    if (!started) return;
    jobStore.startPlaylistRun(
      jobId,
      pending.targetUrl,
      pending.args,
      pending.destination,
      { unfiltered: true },
    );
    try {
      await tauriApi.executeYtdlp(pending.args, jobId);
    } catch (err) {
      useJobStore.getState().appendLog(`Error: ${String(err)}`);
      useJobStore.getState().finishJob({
        job_id: jobId,
        success: false,
        exit_code: -1,
        message: String(err),
      });
    }
  };

  const handleGoToPlaylist = () => {
    const pending = useJobStore.getState().pendingPlaylistResume;
    setResumePromptOpen(false);
    if (pending) {
      useToolParamsStore
        .getState()
        .setToolParam("ytdlp_playlist", "ytdlp-url-input", pending.targetUrl);
    }
    useNavigationStore.getState().setActiveTool("ytdlp_playlist");
  };

  return (
    <>
      <Dialog
        open={Boolean(overwritePrompt)}
        onOpenChange={(open) => {
          if (!open && overwritePrompt) {
            resolveOverwrite("cancel");
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <RiAlertLine className="size-5 text-amber-500" />
              <DialogTitle>Output File Already Exists</DialogTitle>
            </div>
            <DialogDescription>
              {overwritePrompt && overwritePrompt.paths.length > 1
                ? `${overwritePrompt.paths.length} destination files already exist on disk. Choose how to proceed.`
                : "The destination file already exists on disk. Overwriting will replace its contents."}
            </DialogDescription>
          </DialogHeader>

          {overwritePrompt && (
            <ScrollArea className="max-h-36 rounded-md border bg-muted/30 p-2">
              <ul className="flex flex-col gap-1 font-mono text-[11px] text-muted-foreground">
                {overwritePrompt.paths.map((p) => (
                  <li key={p} className="break-all">
                    {p}
                  </li>
                ))}
              </ul>
            </ScrollArea>
          )}

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => resolveOverwrite("cancel")}
            >
              Cancel
            </Button>
            {overwritePrompt?.allowSkip && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => resolveOverwrite("skip")}
              >
                Skip Existing
              </Button>
            )}
            <Button
              variant="destructive"
              size="sm"
              onClick={() => resolveOverwrite("overwrite")}
            >
              Overwrite
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={exitConfirmOpen} onOpenChange={setExitConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <RiStopCircleLine className="size-5 text-destructive" />
              <DialogTitle>
                {isPlaylistRunning ? "Playlist Download Active" : "Job Still Running"}
              </DialogTitle>
            </div>
            <DialogDescription>
              {isPlaylistRunning
                ? "Your playlist download progress is saved. Closing now will stop the current download, and you can resume right where you left off next time you open AnEdiKit."
                : "A background processing job is still active. Closing now will terminate the running process."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setExitConfirmOpen(false)}
            >
              Keep working
            </Button>
            <Button
              variant="destructive"
              size="sm"
              onClick={() => {
                useJobStore.getState().flushPlaylistResume();
                setExitConfirmOpen(false);
                tauriApi.forceExitApp().catch(() => {});
              }}
            >
              {isPlaylistRunning ? "Save & exit" : "Cancel job and exit"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={resumePromptOpen && !isRunning && Boolean(pendingPlaylistResume)}
        onOpenChange={setResumePromptOpen}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="flex items-center gap-2">
              <RiPlayList2Line className="size-5 text-primary" />
              <DialogTitle>Interrupted Playlist Download</DialogTitle>
            </div>
            <DialogDescription>
              {pendingPlaylistResume
                ? formatResumeSummary(pendingPlaylistResume)
                : "A previous playlist download did not finish."}
            </DialogDescription>
          </DialogHeader>

          {pendingPlaylistResume && (
            <div className="flex flex-col gap-1 rounded-md border bg-muted/30 p-2.5 text-xs">
              <span className="truncate font-medium" title={pendingPlaylistResume.targetUrl}>
                {pendingPlaylistResume.targetUrl}
              </span>
              {pendingPlaylistResume.destination && (
                <span
                  className="truncate font-mono text-[11px] text-muted-foreground"
                  title={pendingPlaylistResume.destination}
                >
                  {pendingPlaylistResume.destination}
                </span>
              )}
            </div>
          )}

          <DialogFooter className="gap-2 sm:justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                clearPendingResume();
                setResumePromptOpen(false);
              }}
            >
              Discard
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={handleGoToPlaylist}
            >
              View in Playlist
            </Button>
            <Button size="sm" onClick={() => void handleResumeFromDialog()}>
              <RiPlayFill data-icon="inline-start" />
              Resume Download
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

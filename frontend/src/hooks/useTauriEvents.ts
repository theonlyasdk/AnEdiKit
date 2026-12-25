import { useEffect } from "react";
import {
  canAcquireForegroundJob,
  createJobId,
  notifyJobFinished,
} from "@/lib/jobRunner";
import {
  buildPlaylistRetryArgs,
  getFailedRetryPlan,
  hasRecoverableFailures,
} from "@/lib/playlistTracker";
import { listenTauriEvent, tauriApi } from "@/lib/tauri";
import { buildRetryYtdlpArgs } from "@/lib/ytdlpFormatError";
import { useConfirmStore } from "@/stores/useConfirmStore";
import { useJobStore } from "@/stores/useJobStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolsStore } from "@/stores/useToolsStore";

export function useTauriEvents() {
  const appendLogs = useJobStore((s) => s.appendLogs);
  const setProgress = useJobStore((s) => s.setProgress);
  const finishJob = useJobStore((s) => s.finishJob);
  const enableNotifications = useSettingsStore(
    (s) => s.settings.enableNotifications,
  );

  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    let cancelled = false;
    let logBuffer: Array<{ line: string; jobId: string | null }> = [];
    let flushTimer: ReturnType<typeof setTimeout> | null = null;

    const flushLogs = () => {
      flushTimer = null;
      if (logBuffer.length === 0) return;
      const batch = logBuffer;
      logBuffer = [];
      const jobId = batch[0]?.jobId ?? null;
      const rawLines = batch.map((b) => b.line);
      const visible = useJobStore.getState().processPlaylistLogs(rawLines, jobId);
      if (visible.length > 0) {
        appendLogs(visible);
      }
    };

    const queueLogLine = (line: string, jobId: string | null) => {
      logBuffer.push({ line, jobId });
      if (flushTimer === null) {
        flushTimer = setTimeout(flushLogs, 50);
      }
    };

    async function setup() {
      const u1 = await listenTauriEvent("ffmpeg-log", (payload) => {
        if (payload?.line) queueLogLine(payload.line, payload.job_id ?? null);
      });
      const u2 = await listenTauriEvent("ffmpeg-progress", (payload) => {
        if (payload) setProgress(payload);
      });
      const u3 = await listenTauriEvent("ffmpeg-finished", (payload) => {
        if (payload) {
          flushLogs();
          finishJob(payload);

          const store = useJobStore.getState();
          const meta = store.playlistJobMeta;
          const run = store.playlistRun;
          if (
            meta &&
            run &&
            meta.jobId === payload.job_id &&
            !payload.cancelled &&
            !meta.autoRetried &&
            run.failedCount > 0 &&
            hasRecoverableFailures(run.items)
          ) {
            const plan = getFailedRetryPlan(run, []);
            if (plan.indices.length > 0 && canAcquireForegroundJob()) {
              const retryWithIdx = buildPlaylistRetryArgs(meta.args, plan.indices);
              const fallbackArgs = buildRetryYtdlpArgs(retryWithIdx, {
                playerClient: "default",
                relaxFormat: true,
              });
              const nextJobId = createJobId();
              const started = store.startJob(
                "ytdlp_playlist",
                meta.destination,
                nextJobId,
              );
              if (started) {
                store.startPlaylistRun(
                  nextJobId,
                  meta.targetUrl,
                  fallbackArgs,
                  meta.destination,
                  { retry: true, isAutoRetry: true },
                );
                store.appendLog(
                  `[AnEdiKit] Auto-retrying ${plan.indices.length} recoverable playlist item(s) with fallback client & format...`,
                );
                tauriApi.executeYtdlp(fallbackArgs, nextJobId).catch((err) => {
                  useJobStore.getState().appendLog(`Error: ${String(err)}`);
                  useJobStore.getState().finishJob({
                    job_id: nextJobId,
                    success: false,
                    exit_code: -1,
                    message: String(err),
                  });
                });
                return;
              }
            }
          }

          if (meta && meta.jobId === payload.job_id) {
            if (payload.success && !payload.cancelled) {
              store.clearPendingResume();
            } else {
              store.flushPlaylistResume();
            }
          }

          notifyJobFinished(payload);
          if (enableNotifications && payload.success) {
            tauriApi
              .sendSystemNotification("AnEdiKit", payload.message || "Job completed")
              .catch(() => {});
          }
        }
      });
      const u4 = await listenTauriEvent("confirm-exit-requested", () => {
        useJobStore.getState().flushPlaylistResume();
        useConfirmStore.getState().setExitConfirmOpen(true);
      });
      const u5 = await listenTauriEvent("tool_download_progress", (payload) => {
        if (payload) useToolsStore.getState().handleDownloadProgress(payload);
      });
      const u6 = await listenTauriEvent("tool_extraction_progress", (payload) => {
        if (payload) useToolsStore.getState().handleExtractionProgress(payload);
      });
      if (cancelled) {
        u1();
        u2();
        u3();
        u4();
        u5();
        u6();
      } else {
        unlisteners.push(u1, u2, u3, u4, u5, u6);
      }
    }

    setup();

    return () => {
      cancelled = true;
      if (flushTimer !== null) clearTimeout(flushTimer);
      flushLogs();
      unlisteners.forEach((u) => u());
    };
  }, [appendLogs, setProgress, finishJob, enableNotifications]);
}

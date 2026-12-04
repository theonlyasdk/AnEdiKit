import { useEffect } from "react";
import { listenTauriEvent, tauriApi } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useSettingsStore } from "@/stores/useSettingsStore";

export function useTauriEvents() {
  const appendLog = useJobStore((s) => s.appendLog);
  const setProgress = useJobStore((s) => s.setProgress);
  const finishJob = useJobStore((s) => s.finishJob);
  const enableNotifications = useSettingsStore(
    (s) => s.settings.enableNotifications,
  );

  useEffect(() => {
    const unlisteners: Array<() => void> = [];
    let cancelled = false;

    async function setup() {
      const u1 = await listenTauriEvent("ffmpeg-log", (payload) => {
        if (payload?.line) appendLog(payload.line);
      });
      const u2 = await listenTauriEvent("ffmpeg-progress", (payload) => {
        if (payload) setProgress(payload);
      });
      const u3 = await listenTauriEvent("ffmpeg-finished", (payload) => {
        if (payload) {
          finishJob(payload);
          if (enableNotifications && payload.success) {
            tauriApi
              .sendSystemNotification("AnEdiKit", payload.message || "Job completed")
              .catch(() => {});
          }
        }
      });
      if (cancelled) {
        u1();
        u2();
        u3();
      } else {
        unlisteners.push(u1, u2, u3);
      }
    }

    setup();

    return () => {
      cancelled = true;
      unlisteners.forEach((u) => u());
    };
  }, [appendLog, setProgress, finishJob, enableNotifications]);
}

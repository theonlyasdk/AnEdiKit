import { isTauriRuntime, tauriApi } from "@/lib/tauri";
import { useConfirmStore } from "@/stores/useConfirmStore";
import { useJobStore } from "@/stores/useJobStore";
import type { FinishPayload } from "@/types/tauri";

const pendingWaiters = new Map<string, (payload: FinishPayload) => void>();

export function notifyJobFinished(payload: FinishPayload) {
  if (payload.job_id && pendingWaiters.has(payload.job_id)) {
    const resolve = pendingWaiters.get(payload.job_id)!;
    pendingWaiters.delete(payload.job_id);
    resolve(payload);
    return;
  }
  if (!payload.job_id && pendingWaiters.size === 1) {
    const [onlyKey, resolve] = pendingWaiters.entries().next().value as [
      string,
      (payload: FinishPayload) => void,
    ];
    pendingWaiters.delete(onlyKey);
    resolve(payload);
  }
}

export function waitForJobFinish(jobId: string): Promise<FinishPayload> {
  if (!isTauriRuntime()) {
    return Promise.resolve({
      job_id: jobId,
      success: false,
      exit_code: -1,
      message: "Tauri desktop runtime is not available.",
      cancelled: false,
    });
  }
  return new Promise<FinishPayload>((resolve) => {
    pendingWaiters.set(jobId, resolve);
  });
}

export function cancelPendingJobWaiter(jobId: string, message = "Cancelled") {
  const resolve = pendingWaiters.get(jobId);
  if (resolve) {
    pendingWaiters.delete(jobId);
    resolve({
      job_id: jobId,
      success: false,
      exit_code: -1,
      message,
      cancelled: false,
    });
  }
}

export async function checkOverwriteBeforeRun(
  destinations: string[],
  promptOverwrite: boolean,
  allowSkip: boolean,
): Promise<{
  proceed: boolean;
  overwriteAllowed: boolean;
  existingPaths: Set<string>;
}> {
  const uniquePaths = Array.from(new Set(destinations.filter(Boolean)));
  if (!promptOverwrite || uniquePaths.length === 0 || !isTauriRuntime()) {
    return {
      proceed: true,
      overwriteAllowed: !promptOverwrite,
      existingPaths: new Set(),
    };
  }

  let existing: string[];
  try {
    existing = await tauriApi.checkFilesExist(uniquePaths);
  } catch {
    existing = [];
  }

  if (existing.length === 0) {
    return {
      proceed: true,
      overwriteAllowed: true,
      existingPaths: new Set(),
    };
  }

  const decision = await useConfirmStore
    .getState()
    .requestOverwrite(existing, allowSkip);

  const existingSet = new Set(existing.map((p) => p.toLowerCase()));
  if (decision === "overwrite") {
    return { proceed: true, overwriteAllowed: true, existingPaths: existingSet };
  }
  if (decision === "skip" && allowSkip) {
    return { proceed: true, overwriteAllowed: false, existingPaths: existingSet };
  }
  return { proceed: false, overwriteAllowed: false, existingPaths: existingSet };
}

export function createJobId(): string {
  return `job-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function canAcquireForegroundJob(): boolean {
  return !useJobStore.getState().isRunning;
}

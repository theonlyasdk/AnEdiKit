import { useEffect, useRef } from "react";
import { useJobStore, type JobExecutor } from "@/stores/useJobStore";

export function useJobExecutor(executor: JobExecutor) {
  const setExecutor = useJobStore((s) => s.setExecutor);
  const latestRef = useRef(executor);

  useEffect(() => {
    latestRef.current = executor;
  });

  useEffect(() => {
    setExecutor({
      canExecute: executor.canExecute,
      disabledReason: executor.disabledReason,
      actionLabel: executor.actionLabel,
      onExecute: () => latestRef.current.onExecute(),
      onCancel: () => latestRef.current.onCancel(),
    });
  }, [
    executor.canExecute,
    executor.disabledReason,
    executor.actionLabel,
    setExecutor,
  ]);

  useEffect(() => {
    return () => setExecutor(null);
  }, [setExecutor]);
}

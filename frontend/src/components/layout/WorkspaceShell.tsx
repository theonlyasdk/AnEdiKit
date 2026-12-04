import type { ReactNode } from "react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ExecuteBar } from "@/components/workspace/ExecuteBar";
import { useJobStore } from "@/stores/useJobStore";
import { getToolMeta, useNavigationStore } from "@/stores/useNavigationStore";

interface WorkspaceShellProps {
  children: ReactNode;
}

export function WorkspaceShell({ children }: WorkspaceShellProps) {
  const activeTool = useNavigationStore((s) => s.activeTool);
  const isRunning = useJobStore((s) => s.isRunning);
  const progressPct = useJobStore((s) => s.progress?.pct ?? 0);
  const executor = useJobStore((s) => s.executor);
  const meta = getToolMeta(activeTool);

  const pct = Math.min(100, Math.max(0, progressPct));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="relative shrink-0 border-b px-4 py-2.5">
        <div className="flex flex-col gap-0.5">
          <h1 className="truncate font-heading text-base font-semibold tracking-tight">
            {meta.title}
          </h1>
          {meta.desc && (
            <p className="truncate text-xs text-muted-foreground">{meta.desc}</p>
          )}
        </div>

        {isRunning && (
          <div className="absolute inset-x-0 bottom-0 h-0.5 bg-primary/20">
            <div
              className="h-full bg-primary transition-all duration-200 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>
        )}
      </div>

      <ScrollArea className="scroll-fade-y min-h-0 flex-1">
        <div className="flex w-full flex-col gap-4 overflow-x-hidden px-4 py-3">
          {children}
        </div>
      </ScrollArea>

      {executor && (
        <div className="flex h-12 shrink-0 items-center border-t bg-background/90 px-4 backdrop-blur-md">
          <div className="w-full">
            <ExecuteBar
              canExecute={executor.canExecute}
              disabledReason={executor.disabledReason}
              onExecute={executor.onExecute}
              onCancel={executor.onCancel}
              actionLabel={executor.actionLabel}
            />
          </div>
        </div>
      )}
    </div>
  );
}

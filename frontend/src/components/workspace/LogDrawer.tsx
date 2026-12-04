import { memo, useEffect, useMemo, useRef, useState } from "react";
import { RiDeleteBinLine, RiTerminalBoxLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useJobStore, type LogEntry } from "@/stores/useJobStore";
import { cn } from "@/lib/utils";

const LogRow = memo(function LogRow({ entry }: { entry: LogEntry }) {
  return (
    <div
      className={cn(
        "break-all",
        entry.level === "error" && "text-destructive",
        entry.level === "warn" && "text-amber-500",
      )}
    >
      {entry.line}
    </div>
  );
});

export function LogDrawer() {
  const logs = useJobStore((s) => s.logs);
  const isRunning = useJobStore((s) => s.isRunning);
  const clearLogs = useJobStore((s) => s.clearLogs);
  const [filter, setFilter] = useState<"all" | "warn" | "error">("all");
  const [open, setOpen] = useState(true);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (isRunning) {
      setOpen(true);
    }
  }, [isRunning]);

  useEffect(() => {
    if (!open || !isRunning) return;
    const raf = requestAnimationFrame(() => {
      bottomRef.current?.scrollIntoView({ block: "end" });
    });
    return () => cancelAnimationFrame(raf);
  }, [logs.length, open, isRunning]);

  const visibleLogs = useMemo(() => {
    if (filter === "all") return logs;
    return logs.filter((l) => l.level === filter);
  }, [logs, filter]);

  return (
    <section className="flex flex-col gap-2">
      <Separator />
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="flex items-center gap-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
        >
          <RiTerminalBoxLine className="size-4" />
          <span>Execution Logs ({logs.length})</span>
        </button>

        {open && (
          <div className="flex items-center gap-1.5">
            <ToggleGroup
              value={[filter]}
              onValueChange={(vals) => {
                const next = vals[0];
                if (next === "all" || next === "warn" || next === "error") {
                  setFilter(next);
                }
              }}
            >
              <ToggleGroupItem value="all" size="sm">
                All
              </ToggleGroupItem>
              <ToggleGroupItem value="warn" size="sm">
                Warn
              </ToggleGroupItem>
              <ToggleGroupItem value="error" size="sm">
                Error
              </ToggleGroupItem>
            </ToggleGroup>
            <Button variant="ghost" size="icon-xs" onClick={clearLogs} title="Clear logs">
              <RiDeleteBinLine />
            </Button>
          </div>
        )}
      </div>

      {open && (
        <ScrollArea className="h-40 rounded-md border bg-muted/30 p-2">
          <div className="flex flex-col gap-0.5 font-mono text-xs">
            {visibleLogs.length === 0 ? (
              <span className="text-muted-foreground">No log output yet.</span>
            ) : (
              visibleLogs.map((entry) => <LogRow key={entry.id} entry={entry} />)
            )}
            <div ref={bottomRef} />
          </div>
        </ScrollArea>
      )}
    </section>
  );
}

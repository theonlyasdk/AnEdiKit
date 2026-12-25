import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  RiCheckLine,
  RiDeleteBinLine,
  RiFileCopyLine,
  RiTerminalBoxLine,
} from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { Separator } from "@/components/ui/separator";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { useJobStore, type LogEntry } from "@/stores/useJobStore";
import { cn } from "@/lib/utils";

const ROW_HEIGHT = 20;
const VIEWPORT_HEIGHT = 160;
const EXPANDED_VIEWPORT_HEIGHT = 320;
const OVERSCAN = 8;

interface LogDrawerProps {
  expanded?: boolean;
  hideDivider?: boolean;
}

const LogRow = memo(function LogRow({ entry }: { entry: LogEntry }) {
  return (
    <div
      className={cn(
        "truncate leading-5",
        entry.level === "error" && "text-destructive",
        entry.level === "warn" && "text-amber-500",
      )}
      title={entry.line}
    >
      {entry.line}
    </div>
  );
});

export function LogDrawer({
  expanded = false,
  hideDivider = false,
}: LogDrawerProps) {
  const logs = useJobStore((s) => s.logs);
  const nextLogId = useJobStore((s) => s.nextLogId);
  const isRunning = useJobStore((s) => s.isRunning);
  const clearLogs = useJobStore((s) => s.clearLogs);
  const [filter, setFilter] = useState<"all" | "warn" | "error">("all");
  const [userClosed, setUserClosed] = useState(false);
  const [scrollTop, setScrollTop] = useState(0);
  const [stickToBottom, setStickToBottom] = useState(true);
  const [copied, setCopied] = useState(false);
  const scrollElRef = useRef<HTMLDivElement | null>(null);
  const sectionRef = useRef<HTMLElement | null>(null);
  const prevRunningRef = useRef(isRunning);
  const copyTimerRef = useRef<number | null>(null);

  const open = !userClosed;

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const wasRunning = prevRunningRef.current;
    prevRunningRef.current = isRunning;
    if (!wasRunning && isRunning) {
      let cancelled = false;
      void Promise.resolve().then(() => {
        if (cancelled) return;
        setUserClosed(false);
        setStickToBottom(true);
        requestAnimationFrame(() => {
          sectionRef.current?.scrollIntoView({
            behavior: "smooth",
            block: "start",
          });
        });
      });
      return () => {
        cancelled = true;
      };
    }
    return undefined;
  }, [isRunning]);

  const visibleLogs = useMemo(() => {
    if (filter === "all") return logs;
    return logs.filter((l) => l.level === filter);
  }, [logs, filter]);

  const handleScroll = useCallback(() => {
    const el = scrollElRef.current;
    if (!el) return;
    setScrollTop(el.scrollTop);
    const nearBottom = el.scrollHeight - el.scrollTop - el.clientHeight <= 28;
    setStickToBottom(nearBottom);
  }, []);

  useEffect(() => {
    if (!open || !stickToBottom) return;
    const el = scrollElRef.current;
    if (!el) return;
    const raf = requestAnimationFrame(() => {
      el.scrollTop = el.scrollHeight;
    });
    return () => cancelAnimationFrame(raf);
  }, [nextLogId, visibleLogs.length, open, stickToBottom]);

  const handleCopyLogs = async () => {
    if (visibleLogs.length === 0) return;
    const text = visibleLogs.map((l) => l.line).join("\n");
    try {
      await navigator.clipboard?.writeText(text);
      setCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setCopied(false);
        copyTimerRef.current = null;
      }, 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const viewportHeight = expanded ? EXPANDED_VIEWPORT_HEIGHT : VIEWPORT_HEIGHT;
  const totalHeight = visibleLogs.length * ROW_HEIGHT;
  const startIdx = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN);
  const visibleCount = Math.ceil(viewportHeight / ROW_HEIGHT) + OVERSCAN * 2;
  const endIdx = Math.min(visibleLogs.length, startIdx + visibleCount);
  const slice = visibleLogs.slice(startIdx, endIdx);

  return (
    <section ref={sectionRef} className="flex flex-col gap-2">
      {!hideDivider && <Separator />}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setUserClosed((c) => !c)}
          className="flex items-center gap-2 text-left text-xs font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground"
        >
          <RiTerminalBoxLine className="size-4" />
          <span>Execution Logs ({logs.length})</span>
        </button>

        {open && (
          <div className="flex items-center gap-1.5">
            {!stickToBottom && visibleLogs.length > 0 && (
              <Button
                variant="ghost"
                size="xs"
                onClick={() => {
                  setStickToBottom(true);
                  const el = scrollElRef.current;
                  if (el) el.scrollTop = el.scrollHeight;
                }}
              >
                Follow
              </Button>
            )}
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
            <Button
              variant="ghost"
              size="icon-sm"
              disabled={visibleLogs.length === 0}
              onClick={() => void handleCopyLogs()}
              title={copied ? "Copied logs" : "Copy logs"}
              aria-label="Copy logs"
            >
              {copied ? (
                <RiCheckLine className="text-emerald-500" />
              ) : (
                <RiFileCopyLine />
              )}
            </Button>
            <Button variant="ghost" size="icon-sm" onClick={clearLogs} title="Clear logs" aria-label="Clear logs">
              <RiDeleteBinLine />
            </Button>
          </div>
        )}
      </div>

      {open && (
        <div
          ref={scrollElRef}
          onScroll={handleScroll}
          className={cn(
            "overflow-y-auto rounded-md border bg-muted/30 p-2 font-mono text-xs",
            expanded ? "h-80" : "h-40",
          )}
        >
          {visibleLogs.length === 0 ? (
            <span className="text-muted-foreground">No log output yet.</span>
          ) : (
            <div style={{ height: `${totalHeight}px`, position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  top: `${startIdx * ROW_HEIGHT}px`,
                  left: 0,
                  right: 0,
                }}
              >
                {slice.map((entry) => (
                  <LogRow key={entry.id} entry={entry} />
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}

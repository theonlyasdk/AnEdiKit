import { useMemo, useState } from "react";
import {
  RiAlertLine,
  RiCheckLine,
  RiCloseLine,
  RiLoader4Line,
  RiRefreshLine,
  RiSkipForwardLine,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  getFailedRetryPlan,
  type PlaylistRunState,
  type TrackedPlaylistItem,
} from "@/lib/playlistTracker";
import { cn } from "@/lib/utils";
import type { PlaylistVideo, ProgressPayload } from "@/types/tauri";

interface PlaylistTrackerCardProps {
  run: PlaylistRunState;
  isRunning: boolean;
  progress: ProgressPayload | null;
  fetchedItems: PlaylistVideo[];
  onRetryFailed: (indices: number[], fallbackUrls: string[]) => void;
  onDismiss: () => void;
}

type StatusFilter = "all" | "downloaded" | "skipped" | "failed";

function StatusIcon({ status }: { status: TrackedPlaylistItem["status"] }) {
  switch (status) {
    case "downloading":
      return <RiLoader4Line className="size-3.5 shrink-0 animate-spin text-primary" />;
    case "downloaded":
      return (
        <RiCheckLine className="size-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      );
    case "skipped":
      return <RiSkipForwardLine className="size-3.5 shrink-0 text-sky-600 dark:text-sky-400" />;
    case "failed":
      return <RiAlertLine className="size-3.5 shrink-0 text-destructive" />;
  }
}

export function PlaylistTrackerCard({
  run,
  isRunning,
  progress,
  fetchedItems,
  onRetryFailed,
  onDismiss,
}: PlaylistTrackerCardProps) {
  const [filter, setFilter] = useState<StatusFilter>("all");

  const retryPlan = useMemo(
    () => getFailedRetryPlan(run, fetchedItems),
    [run, fetchedItems],
  );

  const visibleItems = useMemo(() => {
    if (filter === "all") return run.items;
    return run.items.filter((item) => item.status === filter);
  }, [run.items, filter]);

  const completedCount = run.downloadedCount + run.skippedCount + run.failedCount;
  const total = run.totalExpected ?? progress?.playlist_total ?? null;
  const pct =
    progress?.pct !== undefined && isRunning
      ? progress.pct
      : total && total > 0
        ? Math.min(100, Math.round((completedCount / total) * 100))
        : run.finished
          ? 100
          : 0;

  return (
    <section className="flex flex-col gap-2.5 rounded-lg border bg-card/50 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {isRunning ? (
            <RiLoader4Line className="size-4 shrink-0 animate-spin text-primary" />
          ) : run.failedCount > 0 ? (
            <RiAlertLine className="size-4 shrink-0 text-amber-500" />
          ) : (
            <RiCheckLine className="size-4 shrink-0 text-emerald-500" />
          )}
          <span className="truncate text-xs font-semibold">
            {isRunning
              ? run.autoRetryStatus === "running"
                ? "Auto-retrying failed items with fallback..."
                : total
                  ? `Downloading Playlist (${Math.min(run.currentPosition ?? completedCount, total)} / ${total})`
                  : "Downloading Playlist..."
              : "Playlist Run Summary"}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <Badge
            variant="outline"
            className="border-emerald-500/30 bg-emerald-500/10 text-[10px] text-emerald-600 dark:text-emerald-400"
          >
            {run.downloadedCount} downloaded
          </Badge>
          <Badge
            variant="outline"
            className="border-sky-500/30 bg-sky-500/10 text-[10px] text-sky-600 dark:text-sky-400"
          >
            {run.skippedCount} skipped
          </Badge>
          {run.failedCount > 0 && (
            <Badge
              variant="outline"
              className="border-destructive/30 bg-destructive/10 text-[10px] text-destructive"
            >
              {run.failedCount} failed
            </Badge>
          )}
          {!isRunning && retryPlan.count > 0 && (retryPlan.indices.length > 0 || retryPlan.fallbackUrls.length > 0) && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              onClick={() =>
                onRetryFailed(retryPlan.indices, retryPlan.fallbackUrls)
              }
            >
              <RiRefreshLine data-icon="inline-start" />
              Retry Failed ({retryPlan.count})
            </Button>
          )}
          {!isRunning && (
            <Button
              type="button"
              size="icon-xs"
              variant="ghost"
              onClick={onDismiss}
              title="Dismiss tracker"
              aria-label="Dismiss playlist tracker"
            >
              <RiCloseLine className="size-3.5" />
            </Button>
          )}
        </div>
      </div>

      {(isRunning || total !== null) && (
        <div className="flex flex-col gap-1">
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full transition-[width] duration-300",
                run.failedCount > 0 && !isRunning
                  ? "bg-amber-500"
                  : "bg-primary",
              )}
              style={{ width: `${pct}%` }}
            />
          </div>
          {isRunning && progress?.current_item_title && (
            <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
              <span className="truncate">{progress.current_item_title}</span>
              <span className="shrink-0 font-mono">
                {progress.speed && progress.speed !== "--" ? progress.speed : ""}
                {progress.eta ? ` · ETA ${progress.eta}` : ""}
              </span>
            </div>
          )}
        </div>
      )}

      {run.items.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-muted-foreground">
              Tracked Items ({visibleItems.length})
            </span>
            <ToggleGroup
              value={[filter]}
              onValueChange={(next) => {
                const last = next[next.length - 1] as StatusFilter | undefined;
                if (last) setFilter(last);
              }}
              variant="outline"
              size="sm"
            >
              <ToggleGroupItem value="all">All</ToggleGroupItem>
              <ToggleGroupItem value="downloaded">Done</ToggleGroupItem>
              <ToggleGroupItem value="skipped">Skipped</ToggleGroupItem>
              <ToggleGroupItem value="failed">Failed</ToggleGroupItem>
            </ToggleGroup>
          </div>

          <ScrollArea className="h-44 rounded-md border bg-background/60">
            <div className="divide-y">
              {visibleItems.map((item) => (
                <div
                  key={item.key}
                  className="flex items-start gap-2 px-2.5 py-1.5 text-xs"
                >
                  <div className="mt-0.5">
                    <StatusIcon status={item.status} />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <div className="flex items-center gap-1.5">
                      {(item.playlistIndex ?? item.position) !== null && (
                        <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                          #{item.playlistIndex ?? item.position}
                        </span>
                      )}
                      <span className="truncate font-medium">{item.title}</span>
                    </div>
                    {item.reason && (
                      <span
                        className={cn(
                          "truncate text-[11px]",
                          item.status === "failed"
                            ? "text-destructive"
                            : "text-muted-foreground",
                        )}
                        title={item.reason}
                      >
                        {item.reason}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </ScrollArea>
        </div>
      )}
    </section>
  );
}

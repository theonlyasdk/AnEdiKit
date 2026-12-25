import { memo } from "react";
import { RiCloseLine, RiDeleteBinLine } from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useMediaStore, type BatchQueueItem } from "@/stores/useMediaStore";

const QueueRow = memo(function QueueRow({
  item,
  showFullPath,
  onRemove,
}: {
  item: BatchQueueItem;
  showFullPath: boolean;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
      <div className="flex min-w-0 flex-col">
        <span className="truncate font-medium" title={item.filePath}>
          {item.fileName}
        </span>
        {(showFullPath || item.error) && (
          <span
            className={
              item.error
                ? "truncate text-[10px] text-destructive"
                : "truncate text-[10px] text-muted-foreground"
            }
            title={item.error || item.filePath}
          >
            {item.error || item.filePath}
          </span>
        )}
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <Badge
          variant={
            item.status === "done"
              ? "secondary"
              : item.status === "error"
                ? "destructive"
                : "outline"
          }
          title={item.error}
        >
          {item.status}
        </Badge>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => onRemove(item.id)}
          title={`Remove ${item.fileName} from queue`}
          aria-label={`Remove ${item.fileName} from queue`}
        >
          <RiCloseLine />
        </Button>
      </div>
    </div>
  );
});

export function MediaQueue() {
  const batchQueue = useMediaStore((s) => s.batchQueue);
  const removeBatchFile = useMediaStore((s) => s.removeBatchFile);
  const clearBatchQueue = useMediaStore((s) => s.clearBatchQueue);

  if (batchQueue.length === 0) return null;

  const nameCounts = new Map<string, number>();
  for (const item of batchQueue) {
    const key = item.fileName.toLowerCase();
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1);
  }

  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Batch Queue ({batchQueue.length})
        </span>
        <Button variant="ghost" size="sm" onClick={clearBatchQueue}>
          <RiDeleteBinLine data-icon="inline-start" />
          Clear
        </Button>
      </div>
      <ScrollArea className="max-h-36 rounded-md border">
        <div className="divide-y">
          {batchQueue.map((item) => (
            <QueueRow
              key={item.id}
              item={item}
              showFullPath={(nameCounts.get(item.fileName.toLowerCase()) ?? 0) > 1}
              onRemove={removeBatchFile}
            />
          ))}
        </div>
      </ScrollArea>
    </section>
  );
}

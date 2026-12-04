import { memo } from "react";
import { RiCloseLine, RiDeleteBinLine } from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useMediaStore, type BatchQueueItem } from "@/stores/useMediaStore";

const QueueRow = memo(function QueueRow({
  item,
  onRemove,
}: {
  item: BatchQueueItem;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs">
      <span className="truncate" title={item.filePath}>
        {item.fileName}
      </span>
      <div className="flex shrink-0 items-center gap-1.5">
        <Badge
          variant={
            item.status === "done"
              ? "secondary"
              : item.status === "error"
                ? "destructive"
                : "outline"
          }
        >
          {item.status}
        </Badge>
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => onRemove(item.id)}
          title="Remove from queue"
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
            <QueueRow key={item.id} item={item} onRemove={removeBatchFile} />
          ))}
        </div>
      </ScrollArea>
    </section>
  );
}

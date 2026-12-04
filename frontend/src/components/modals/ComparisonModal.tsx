import { useState } from "react";
import { RiDownloadLine, RiGridLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { tauriApi, toAssetUrl } from "@/lib/tauri";
import { cn } from "@/lib/utils";

interface ComparisonModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  beforePath: string;
  afterPath: string;
  title?: string;
}

export function ComparisonModal({
  open,
  onOpenChange,
  beforePath,
  afterPath,
  title = "Before / After Comparison",
}: ComparisonModalProps) {
  const [splitPct, setSplitPct] = useState(50);
  const [checkerboard, setCheckerboard] = useState(true);

  const beforeUrl = toAssetUrl(beforePath);
  const afterUrl = toAssetUrl(afterPath);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.min(100, Math.max(0, Math.round(pct))));
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Drag across the image to compare original and processed output.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerMove}
            className={cn(
              "relative h-80 w-full cursor-ew-resize select-none overflow-hidden rounded-md border",
              checkerboard &&
                "bg-[linear-gradient(45deg,#222_25%,transparent_25%),linear-gradient(-45deg,#222_25%,transparent_25%),linear-gradient(45deg,transparent_75%,#222_75%),linear-gradient(-45deg,transparent_75%,#222_75%)] bg-[length:16px_16px] bg-[position:0_0,0_8px,8px_-8px,-8px_0]",
            )}
          >
            {afterUrl && (
              <img
                src={afterUrl}
                alt="After"
                className="pointer-events-none absolute inset-0 h-full w-full object-contain"
              />
            )}
            {beforeUrl && (
              <div
                className="pointer-events-none absolute inset-0 overflow-hidden"
                style={{ clipPath: `inset(0 ${100 - splitPct}% 0 0)` }}
              >
                <img
                  src={beforeUrl}
                  alt="Before"
                  className="h-full w-full object-contain"
                />
              </div>
            )}
            <div
              className="pointer-events-none absolute inset-y-0 w-0.5 bg-primary shadow"
              style={{ left: `${splitPct}%` }}
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <Button
              variant={checkerboard ? "secondary" : "outline"}
              size="sm"
              onClick={() => setCheckerboard((c) => !c)}
            >
              <RiGridLine data-icon="inline-start" />
              Transparency Grid
            </Button>
            {afterPath && (
              <Button
                size="sm"
                onClick={() => tauriApi.saveImageAs(afterPath).catch(() => {})}
              >
                <RiDownloadLine data-icon="inline-start" />
                Save As...
              </Button>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

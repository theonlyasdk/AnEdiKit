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
  const [saveError, setSaveError] = useState<string | null>(null);

  const beforeUrl = toAssetUrl(beforePath);
  const afterUrl = toAssetUrl(afterPath);

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.buttons !== 1) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const pct = ((e.clientX - rect.left) / rect.width) * 100;
    setSplitPct(Math.min(100, Math.max(0, Math.round(pct))));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 10 : 2;
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      setSplitPct((p) => Math.max(0, p - step));
    } else if (e.key === "ArrowRight") {
      e.preventDefault();
      setSplitPct((p) => Math.min(100, p + step));
    } else if (e.key === "Home") {
      e.preventDefault();
      setSplitPct(0);
    } else if (e.key === "End") {
      e.preventDefault();
      setSplitPct(100);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Drag or use Left/Right arrow keys to compare original and processed output.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div
            role="slider"
            tabIndex={0}
            aria-label="Before and after split position"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={splitPct}
            aria-valuetext={`${splitPct}% original visible`}
            onPointerMove={handlePointerMove}
            onPointerDown={handlePointerMove}
            onKeyDown={handleKeyDown}
            className={cn(
              "relative h-80 w-full cursor-ew-resize select-none overflow-hidden rounded-md border focus-visible:ring-2 focus-visible:ring-primary focus-visible:outline-none",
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

          {saveError && (
            <span className="text-xs text-destructive">{saveError}</span>
          )}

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
                onClick={() => {
                  setSaveError(null);
                  tauriApi.saveImageAs(afterPath).catch((err) => {
                    setSaveError(`Unable to save image: ${String(err)}`);
                  });
                }}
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

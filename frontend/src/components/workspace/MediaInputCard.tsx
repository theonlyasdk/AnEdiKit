import { memo, useEffect, useState } from "react";
import {
  RiAddLine,
  RiCloseLine,
  RiFileLine,
  RiFolderOpenLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { tauriApi, toAssetUrl } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { isAudioPath } from "@core/commands.js";
import { cn } from "@/lib/utils";

interface MediaInputCardProps {
  filterMode?: string;
  allowBatch?: boolean;
}

const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "bmp", "gif", "svg", "avif"]);

export const MediaInputCard = memo(function MediaInputCard({
  filterMode = "media",
  allowBatch = true,
}: MediaInputCardProps) {
  const inputFile = useMediaStore((s) => s.inputFile);
  const mediaInfo = useMediaStore((s) => s.mediaInfo);
  const isProbing = useMediaStore((s) => s.isProbing);
  const probeError = useMediaStore((s) => s.probeError);
  const selectAndProbeFile = useMediaStore((s) => s.selectAndProbeFile);
  const clearInputFile = useMediaStore((s) => s.clearInputFile);
  const addBatchFiles = useMediaStore((s) => s.addBatchFiles);
  const isRunning = useJobStore((s) => s.isRunning);
  const showMediaPreview = useSettingsStore((s) => s.settings.showMediaPreview);
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const onNativeDrop = (e: Event) => {
      if (isRunning) return;
      const paths = (e as CustomEvent<{ paths?: string[] }>).detail?.paths ?? [];
      if (paths.length === 0) return;
      if (paths.length > 1 && allowBatch) {
        addBatchFiles(paths);
      } else {
        void selectAndProbeFile(paths[0]);
      }
    };
    window.addEventListener("anedikit:native-drop", onNativeDrop);
    return () => window.removeEventListener("anedikit:native-drop", onNativeDrop);
  }, [allowBatch, addBatchFiles, selectAndProbeFile, isRunning]);

  const handlePickSingle = async () => {
    const picked = await tauriApi.pickFile(filterMode);
    if (picked) await selectAndProbeFile(picked);
  };

  const handleAddBatch = async () => {
    const picked = await tauriApi.pickFiles(filterMode);
    if (picked?.length) {
      addBatchFiles(picked);
    }
  };

  const ext = inputFile ? inputFile.split(".").pop()?.toLowerCase() || "" : "";
  const assetUrl = inputFile ? toAssetUrl(inputFile) : "";
  const isImage = IMAGE_EXTS.has(ext);
  const isAudio = isAudioPath(inputFile);

  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Input Media
        </span>
        <div className="flex items-center gap-1.5">
          {allowBatch && (
            <Button
              variant="outline"
              size="sm"
              disabled={isRunning}
              onClick={handleAddBatch}
            >
              <RiAddLine data-icon="inline-start" />
              Add Batch
            </Button>
          )}
          <Button size="sm" disabled={isRunning} onClick={handlePickSingle}>
            <RiFolderOpenLine data-icon="inline-start" />
            Choose File
          </Button>
        </div>
      </div>

      {!inputFile ? (
        <button
          type="button"
          disabled={isRunning}
          onClick={handlePickSingle}
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
            if (file?.path) void selectAndProbeFile(file.path);
          }}
          className={cn(
            "flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-7 text-center transition-colors hover:border-primary/60 hover:bg-accent/30",
            dragging && "border-primary bg-primary/10",
          )}
        >
          <RiUploadCloud2Line className="size-7 text-muted-foreground" />
          <span className="text-xs font-medium">
            Drop a media file here, or click to browse
          </span>
          <span className="text-[11px] text-muted-foreground">
            Supports MP4, MKV, WebM, MOV, MP3, FLAC, WAV, PNG, JPG
          </span>
        </button>
      ) : (
        <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <RiFileLine className="size-4 shrink-0 text-muted-foreground" />
            <span className="truncate font-medium">{inputFile}</span>
          </div>
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={isRunning}
            onClick={clearInputFile}
            title="Clear input file"
            aria-label="Clear input file"
          >
            <RiCloseLine />
          </Button>
        </div>
      )}

      {showMediaPreview && inputFile && (
        <div className="overflow-hidden rounded-md border bg-black/20">
          {isImage ? (
            <img
              src={assetUrl}
              alt="Input preview"
              className="max-h-44 w-full object-contain"
            />
          ) : isAudio ? (
            <audio
              key={assetUrl}
              src={assetUrl}
              controls
              preload="metadata"
              className="h-10 w-full"
            />
          ) : (
            <video
              key={assetUrl}
              src={assetUrl}
              controls
              preload="metadata"
              className="max-h-48 w-full object-contain"
            />
          )}
        </div>
      )}

      {isProbing ? (
        <div className="flex gap-1.5">
          <Skeleton className="h-5 w-16" />
          <Skeleton className="h-5 w-20" />
          <Skeleton className="h-5 w-14" />
        </div>
      ) : probeError ? (
        <span className="text-[11px] text-destructive">
          Media probe failed: {probeError}
        </span>
      ) : (
        mediaInfo && (
          <div className="flex flex-wrap items-center gap-1.5">
            {mediaInfo.duration_string && (
              <Badge variant="secondary">{mediaInfo.duration_string}</Badge>
            )}
            {mediaInfo.resolution && (
              <Badge variant="secondary">{mediaInfo.resolution}</Badge>
            )}
            {mediaInfo.video_codec && (
              <Badge variant="outline">{mediaInfo.video_codec}</Badge>
            )}
            {mediaInfo.audio_codec && (
              <Badge variant="outline">{mediaInfo.audio_codec}</Badge>
            )}
            {mediaInfo.file_size_formatted && (
              <Badge variant="secondary">{mediaInfo.file_size_formatted}</Badge>
            )}
          </div>
        )
      )}
    </section>
  );
});

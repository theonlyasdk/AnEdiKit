import { memo, useEffect, useMemo, useState } from "react";
import {
  RiApps2Line,
  RiFolderOpenLine,
  RiLinkM,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TOOL_ICONS } from "@/config/toolIcons";
import { tauriApi } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useToolParamsStore } from "@/stores/useToolParamsStore";
import { TOOL_METADATA } from "@core/tool_metadata.js";
import { isPlaylistOrAlbumUrl } from "@core/ytdlp_url.js";
import { cn } from "@/lib/utils";

const SECTIONS = [
  {
    title: "Downloader (yt-dlp)",
    ids: ["ytdlp_audio", "ytdlp_video", "ytdlp_playlist", "ytdlp_subtitles"],
  },
  {
    title: "Video & Audio (FFmpeg)",
    ids: [
      "convert",
      "compress",
      "trim",
      "speed_motion",
      "aspect_crop",
      "stabilize",
      "loop_duration",
      "normalize",
      "mute_replace",
      "gif_frames",
      "extract_audio",
      "compress_audio",
      "audio_tags",
      "merge",
      "custom",
    ],
  },
  {
    title: "Image & AI Neural",
    ids: [
      "bg_remover",
      "ai_upscaler",
      "vectorizer",
      "restore_denoise",
      "icon_generator",
      "metadata_cleaner",
    ],
  },
  {
    title: "PDF Suite",
    ids: [
      "pdf_organize",
      "pdf_optimize",
      "pdf_to",
      "pdf_from",
      "pdf_edit",
      "pdf_security",
      "pdf_intelligence",
    ],
  },
];

const VIDEO_EXTS = new Set(["mp4", "mkv", "webm", "mov", "avi", "flv", "ts", "wmv"]);
const AUDIO_EXTS = new Set(["mp3", "m4a", "flac", "wav", "ogg", "opus", "aac"]);
const IMAGE_EXTS = new Set(["png", "jpg", "jpeg", "webp", "bmp", "gif", "svg", "tiff"]);

const DashboardTile = memo(function DashboardTile({
  id,
  onSelect,
}: {
  id: string;
  onSelect: (id: string) => void;
}) {
  const meta = TOOL_METADATA[id];
  if (!meta) return null;
  const Icon = TOOL_ICONS[id] ?? RiApps2Line;

  return (
    <button
      type="button"
      onClick={() => onSelect(id)}
      className="group flex cursor-pointer items-start gap-2.5 rounded-lg border bg-muted/20 p-2.5 text-left transition-colors duration-150 hover:border-primary/50 hover:bg-accent/50"
    >
      <div className="flex size-8 shrink-0 items-center justify-center rounded-md border bg-muted/50 text-primary transition-colors group-hover:bg-primary/15">
        <Icon className="size-4" />
      </div>
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="truncate text-xs font-semibold">{meta.title}</span>
        <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
          {meta.desc}
        </span>
      </div>
    </button>
  );
});

export function AllToolsDashboard() {
  const setActiveTool = useNavigationStore((s) => s.setActiveTool);
  const selectAndProbeFile = useMediaStore((s) => s.selectAndProbeFile);
  const addImageFiles = useMediaStore((s) => s.addImageFiles);
  const setMergeFiles = useMediaStore((s) => s.setMergeFiles);
  const setPdfRoutedFiles = useMediaStore((s) => s.setPdfRoutedFiles);
  const setToolParam = useToolParamsStore((s) => s.setToolParam);
  const history = useJobStore((s) => s.history);

  const [smartInput, setSmartInput] = useState("");
  const [dragging, setDragging] = useState(false);

  useEffect(() => {
    const onNativeDrop = (e: Event) => {
      const paths = (e as CustomEvent<{ paths?: string[] }>).detail?.paths ?? [];
      if (paths[0]) setSmartInput(paths[0]);
    };
    window.addEventListener("anedikit:native-drop", onNativeDrop);
    return () => window.removeEventListener("anedikit:native-drop", onNativeDrop);
  }, []);

  const suggestions = useMemo(() => {
    const raw = smartInput.trim();
    if (!raw) return null;
    if (/^https?:\/\//i.test(raw)) {
      const isPlaylist = isPlaylistOrAlbumUrl(raw);
      return {
        kind: isPlaylist ? "Playlist URL" : "Media URL",
        tools: isPlaylist
          ? ["ytdlp_playlist", "ytdlp_video", "ytdlp_audio"]
          : ["ytdlp_video", "ytdlp_audio", "ytdlp_subtitles", "ytdlp_playlist"],
      };
    }
    const ext = raw.split(".").pop()?.toLowerCase() || "";
    if (ext === "pdf") {
      return {
        kind: "PDF Document",
        tools: ["pdf_organize", "pdf_optimize", "pdf_edit", "pdf_security"],
      };
    }
    if (IMAGE_EXTS.has(ext)) {
      return {
        kind: "Image File",
        tools: ["bg_remover", "ai_upscaler", "vectorizer", "metadata_cleaner"],
      };
    }
    if (AUDIO_EXTS.has(ext)) {
      return {
        kind: "Audio File",
        tools: ["audio_tags", "compress_audio", "normalize", "trim"],
      };
    }
    if (VIDEO_EXTS.has(ext)) {
      return {
        kind: "Video File",
        tools: ["convert", "compress", "trim", "extract_audio", "aspect_crop"],
      };
    }
    return {
      kind: "Media File",
      tools: ["convert", "trim", "compress"],
    };
  }, [smartInput]);

  const handleRouteTool = (toolId: string) => {
    const raw = smartInput.trim();
    if (raw) {
      if (toolId.startsWith("ytdlp_")) {
        setToolParam(toolId, "ytdlp-url-input", raw);
      } else if (
        ["bg_remover", "ai_upscaler", "vectorizer", "restore_denoise", "icon_generator", "metadata_cleaner"].includes(
          toolId,
        )
      ) {
        addImageFiles([raw]);
      } else if (toolId.startsWith("pdf_")) {
        setPdfRoutedFiles([raw]);
      } else if (toolId === "merge") {
        setMergeFiles([raw]);
      } else {
        void selectAndProbeFile(raw);
      }
    }
    setActiveTool(toolId);
  };

  const handlePickAny = async () => {
    const picked = await tauriApi.pickFile("all");
    if (picked) setSmartInput(picked);
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Smart Drop & URL Router */}
      <section
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const file = e.dataTransfer.files?.[0] as (File & { path?: string }) | undefined;
          if (file?.path) setSmartInput(file.path);
        }}
        className={cn(
          "flex flex-col gap-2.5 rounded-lg border border-dashed bg-muted/20 p-3 transition-colors",
          dragging && "border-primary bg-primary/10",
        )}
      >
        <div className="flex items-center gap-2">
          <div className="relative flex flex-1 items-center">
            <RiLinkM className="pointer-events-none absolute left-2.5 size-4 text-muted-foreground" />
            <Input
              value={smartInput}
              onChange={(e) => setSmartInput(e.target.value)}
              placeholder="Drop any file here or paste a YouTube/media URL for smart routing..."
              className="pl-8 text-xs"
            />
          </div>
          <Button variant="outline" size="default" onClick={handlePickAny}>
            <RiFolderOpenLine data-icon="inline-start" />
            Browse File
          </Button>
        </div>

        {suggestions ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="text-[11px]">
              Detected: {suggestions.kind}
            </Badge>
            {suggestions.tools.map((tid) => (
              <Button
                key={tid}
                size="xs"
                variant="outline"
                onClick={() => handleRouteTool(tid)}
              >
                {TOOL_METADATA[tid]?.title ?? tid}
              </Button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
            <RiUploadCloud2Line className="size-3.5" />
            <span>
              Auto-detects video, audio, image, PDF, or URLs and suggests matching tools.
            </span>
          </div>
        )}
      </section>

      {/* Recent Jobs Strip */}
      {history.length > 0 && (
        <section className="flex flex-col gap-1.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Recent Jobs
          </span>
          <div className="flex flex-wrap gap-1.5">
            {history.slice(0, 6).map((job) => (
              <Button
                key={job.id}
                variant="outline"
                size="xs"
                onClick={() => setActiveTool(job.toolId)}
                className="gap-1.5"
              >
                <span>{TOOL_METADATA[job.toolId]?.title ?? job.toolId}</span>
                <Badge
                  variant={
                    job.status === "done"
                      ? "secondary"
                      : job.status === "error"
                        ? "destructive"
                        : "outline"
                  }
                  className="text-[10px]"
                >
                  {job.status}
                </Badge>
              </Button>
            ))}
          </div>
        </section>
      )}

      {SECTIONS.map((section) => (
        <section key={section.title} className="flex flex-col gap-2">
          <div className="flex items-center gap-2">
            <h2 className="font-heading text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {section.title}
            </h2>
            <Badge variant="secondary" className="text-[10px]">
              {section.ids.length}
            </Badge>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {section.ids.map((id) => (
              <DashboardTile key={id} id={id} onSelect={setActiveTool} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}

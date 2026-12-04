import { useEffect, useMemo, useState } from "react";
import {
  RiExternalLinkLine,
  RiPlayList2Line,
  RiUserLine,
  RiYoutubeLine,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";

interface OEmbedMeta {
  title?: string;
  author_name?: string;
  author_url?: string;
  provider_name?: string;
  thumbnail_url?: string;
  width?: number;
  height?: number;
}

const oembedCache = new Map<string, OEmbedMeta>();

function extractYouTubeVideoId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    if (u.hostname === "youtu.be") {
      return u.pathname.slice(1).split("/")[0] || null;
    }
    if (u.hostname.includes("youtube.com")) {
      if (u.pathname.startsWith("/shorts/")) {
        return u.pathname.split("/")[2] || null;
      }
      if (u.pathname.startsWith("/embed/")) {
        return u.pathname.split("/")[2] || null;
      }
      return u.searchParams.get("v");
    }
  } catch {
    return null;
  }
  return null;
}

function extractPlaylistId(rawUrl: string): string | null {
  try {
    const u = new URL(rawUrl.trim());
    return u.searchParams.get("list");
  } catch {
    return null;
  }
}

interface UrlMediaPreviewProps {
  url: string;
}

export function UrlMediaPreview({ url }: UrlMediaPreviewProps) {
  const trimmed = url.trim();
  const videoId = useMemo(() => extractYouTubeVideoId(trimmed), [trimmed]);
  const playlistId = useMemo(() => extractPlaylistId(trimmed), [trimmed]);
  const isYtMusic = trimmed.includes("music.youtube.com");

  const [meta, setMeta] = useState<OEmbedMeta | null>(() =>
    trimmed ? (oembedCache.get(trimmed) ?? null) : null,
  );
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!trimmed || (!videoId && !playlistId)) {
      setMeta(null);
      setLoading(false);
      return;
    }

    const cached = oembedCache.get(trimmed);
    if (cached) {
      setMeta(cached);
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(trimmed)}&format=json`,
          { signal: controller.signal },
        );
        if (!res.ok) throw new Error("oEmbed failed");
        const data = (await res.json()) as OEmbedMeta;
        oembedCache.set(trimmed, data);
        setMeta(data);
      } catch {
        if (!controller.signal.aborted) {
          setMeta(null);
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, videoId, playlistId]);

  if (!trimmed || (!videoId && !playlistId)) {
    return null;
  }

  const thumbUrl =
    meta?.thumbnail_url ||
    (videoId ? `https://i.ytimg.com/vi/${videoId}/mqdefault.jpg` : null);

  return (
    <div className="flex items-center gap-3 rounded-md border bg-muted/30 p-2">
      {thumbUrl ? (
        <img
          src={thumbUrl}
          alt={meta?.title || "Media preview"}
          className="h-16 w-28 shrink-0 rounded object-cover"
          loading="lazy"
        />
      ) : (
        <div className="flex h-16 w-28 shrink-0 items-center justify-center rounded bg-muted text-muted-foreground">
          {playlistId ? (
            <RiPlayList2Line className="size-6" />
          ) : (
            <RiYoutubeLine className="size-6" />
          )}
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        {loading && !meta ? (
          <>
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-xs font-semibold">
                {meta?.title || (playlistId ? "YouTube Playlist" : "YouTube Video")}
              </span>
              <a
                href={trimmed}
                target="_blank"
                rel="noreferrer"
                className="shrink-0 text-muted-foreground hover:text-primary"
                title="Open URL"
              >
                <RiExternalLinkLine className="size-3.5" />
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
              <Badge variant="outline" className="text-[10px]">
                {isYtMusic ? "YouTube Music" : meta?.provider_name || "YouTube"}
              </Badge>
              {meta?.author_name && (
                <span className="inline-flex items-center gap-1 truncate font-medium text-foreground/80">
                  <RiUserLine className="size-3 shrink-0" />
                  {meta.author_name}
                </span>
              )}
              {playlistId && (
                <Badge variant="secondary" className="text-[10px]">
                  Playlist · {playlistId.slice(0, 12)}…
                </Badge>
              )}
              {videoId && (
                <Badge variant="outline" className="font-mono text-[10px]">
                  {videoId}
                </Badge>
              )}
              {meta?.width && meta?.height && (
                <span className="text-[10px]">
                  {meta.width}×{meta.height}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}

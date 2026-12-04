import { useMemo, useState } from "react";
import { RiMagicLine, RiPlayList2Line } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { FieldGroup } from "@/components/ui/field";
import {
  InputField,
  SelectField,
  SwitchField,
} from "@/components/ui/FormControls";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { CommandPreviewBar } from "@/components/workspace/CommandPreviewBar";
import { LogDrawer } from "@/components/workspace/LogDrawer";
import { OutputTargetCard } from "@/components/workspace/OutputTargetCard";
import { UrlMediaPreview } from "@/components/workspace/UrlMediaPreview";
import { useJobExecutor } from "@/hooks/useJobExecutor";
import { buildToolCommand } from "@/lib/commandAdapter";
import { getSmartOutputDirForTool } from "@/lib/smartOutputDir";
import { tauriApi } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolParamsStore } from "@/stores/useToolParamsStore";
import type { PlaylistVideo } from "@/types/tauri";
import { fixYoutubeUrl } from "@core/ytdlp_url.js";

interface YtDlpToolViewProps {
  toolId: string;
}

export function YtDlpToolView({ toolId }: YtDlpToolViewProps) {
  const settings = useSettingsStore((s) => s.settings);
  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const paramsByTool = useToolParamsStore((s) => s.paramsByTool);
  const getToolParams = useToolParamsStore((s) => s.getToolParams);
  const setToolParam = useToolParamsStore((s) => s.setToolParam);
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);

  const [playlistVideos, setPlaylistVideos] = useState<PlaylistVideo[]>([]);
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [fetchingPlaylist, setFetchingPlaylist] = useState(false);

  const effectiveOutDir =
    outputDirByTool[toolId] || getSmartOutputDirForTool(toolId, settings.outputDir);

  const defaults = useMemo(
    () => ({
      "ytdlp-url-input": "",
      "ytdlp-output-dir": effectiveOutDir,
      "ytdlp-filename-format": settings.ytdlpFilenameFormat,
      "set-ytdlp-cookies": settings.ytdlpCookies,
      "set-ytdlp-ratelimit": settings.ytdlpRateLimit,
      "set-ytdlp-sponsorblock": settings.ytdlpSponsorblock,
      "set-ytdlp-geo-bypass": settings.ytdlpGeoBypass,
      "set-ytdlp-custom-args": settings.ytdlpCustomArgs,
      "dl-video-res": "best",
      "dl-video-container": "mp4",
      "dl-video-embed-subs": false,
      "dl-video-embed-thumb": true,
      "dl-video-embed-meta": true,
      "dl-audio-fmt": "mp3",
      "dl-audio-quality": "0",
      "dl-audio-embed-thumb": true,
      "dl-audio-embed-meta": true,
      "dl-playlist-mode": "video",
      "dl-playlist-items": "",
      "dl-playlist-autonumber": true,
      "dl-playlist-ignore-errors": true,
      "dl-sub-lang": "en.*",
      "dl-sub-fmt": "srt",
      "dl-sub-auto": true,
      "dl-sub-thumb": true,
      "dl-sub-info": false,
    }),
    [effectiveOutDir, settings],
  );

  const params = useMemo(
    () => getToolParams(toolId, defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toolId, defaults, paramsByTool],
  );

  const url = String(params["ytdlp-url-input"] ?? "");

  const handleUrlChange = (raw: string) => {
    const cleaned = settings.ytdlpAutoFixUrl ? fixYoutubeUrl(raw) : raw;
    setToolParam(toolId, "ytdlp-url-input", cleaned);
  };

  const handleFetchPlaylist = async () => {
    if (!url.trim()) return;
    setFetchingPlaylist(true);
    try {
      const items = await tauriApi.fetchPlaylistVideos(url.trim());
      setPlaylistVideos(items);
      setSelectedIndices(items.map((v) => v.index));
    } catch {
      setPlaylistVideos([]);
    } finally {
      setFetchingPlaylist(false);
    }
  };

  const extraParams = useMemo(() => {
    if (toolId === "ytdlp_playlist" && selectedIndices.length > 0) {
      return { selectedIndices };
    }
    return {};
  }, [toolId, selectedIndices]);

  const built = useMemo(
    () =>
      buildToolCommand(
        toolId,
        "",
        effectiveOutDir,
        settings,
        {
          ...params,
          "ytdlp-output-dir": effectiveOutDir,
          "ytdlp-filename-format": settings.ytdlpFilenameFormat,
        },
        extraParams,
      ),
    [toolId, effectiveOutDir, settings, params, extraParams],
  );

  const handleExecute = async () => {
    if (!url.trim()) return;
    clearLogs();
    startJob(toolId);
    try {
      await tauriApi.executeYtdlp(built.args);
    } catch (err) {
      useJobStore.getState().appendLog(`Error: ${String(err)}`);
      useJobStore.getState().finishJob({
        success: false,
        exit_code: -1,
        message: String(err),
      });
    }
  };

  useJobExecutor({
    canExecute: Boolean(url.trim()),
    disabledReason: "Paste a media or playlist URL",
    actionLabel: "Download",
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelJob().catch(() => {}),
  });

  const toggleIndex = (idx: number) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx],
    );
  };

  return (
    <div className="flex flex-col gap-3.5">
      <fieldset disabled={isRunning} className="contents">
        <section className="flex flex-col gap-2.5">
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <InputField
                id="ytdlp-url-input"
                label="Video or Playlist Link"
                placeholder="https://www.youtube.com/watch?v=..."
                value={url}
                onChange={handleUrlChange}
              />
            </div>
            <Button
              variant="outline"
              size="default"
              onClick={() => setToolParam(toolId, "ytdlp-url-input", fixYoutubeUrl(url))}
              title="Clean tracking parameters"
            >
              <RiMagicLine data-icon="inline-start" />
              Clean URL
            </Button>
            {toolId === "ytdlp_playlist" && (
              <Button
                variant="secondary"
                size="default"
                onClick={handleFetchPlaylist}
                disabled={fetchingPlaylist || !url.trim()}
              >
                <RiPlayList2Line data-icon="inline-start" />
                {fetchingPlaylist ? "Fetching..." : "Fetch Items"}
              </Button>
            )}
          </div>

          <UrlMediaPreview url={url} />

          {toolId === "ytdlp_playlist" && playlistVideos.length > 0 && (
            <ScrollArea className="h-40 rounded-md border">
              <div className="divide-y">
                {playlistVideos.map((v) => (
                  <label
                    key={v.id}
                    className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-accent/50"
                  >
                    <Checkbox
                      checked={selectedIndices.includes(v.index)}
                      onCheckedChange={() => toggleIndex(v.index)}
                    />
                    <span className="text-muted-foreground">#{v.index}</span>
                    <span className="truncate">{v.title}</span>
                  </label>
                ))}
              </div>
            </ScrollArea>
          )}
        </section>

        <Separator />

        <section className="flex flex-col gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Download Options
          </span>
          {toolId === "ytdlp_video" && (
            <FieldGroup className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectField
                  id="dl-video-res"
                  label="Max Resolution"
                  value={String(params["dl-video-res"] ?? "best")}
                  onValueChange={(v) => setToolParam(toolId, "dl-video-res", v)}
                  options={[
                    { value: "best", label: "Best Available" },
                    { value: "2160", label: "4K (2160p)" },
                    { value: "1440", label: "1440p" },
                    { value: "1080", label: "1080p" },
                    { value: "720", label: "720p" },
                  ]}
                />
                <SelectField
                  id="dl-video-container"
                  label="Container"
                  value={String(params["dl-video-container"] ?? "mp4")}
                  onValueChange={(v) => setToolParam(toolId, "dl-video-container", v)}
                  options={[
                    { value: "mp4", label: "MP4" },
                    { value: "mkv", label: "MKV" },
                    { value: "webm", label: "WebM" },
                  ]}
                />
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <SwitchField
                  id="dl-video-embed-subs"
                  label="Embed Subtitles"
                  checked={Boolean(params["dl-video-embed-subs"])}
                  onCheckedChange={(v) => setToolParam(toolId, "dl-video-embed-subs", v)}
                />
                <SwitchField
                  id="dl-video-embed-thumb"
                  label="Embed Thumbnail"
                  checked={Boolean(params["dl-video-embed-thumb"])}
                  onCheckedChange={(v) => setToolParam(toolId, "dl-video-embed-thumb", v)}
                />
              </div>
            </FieldGroup>
          )}

          {toolId === "ytdlp_audio" && (
            <FieldGroup className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectField
                  id="dl-audio-fmt"
                  label="Audio Format"
                  value={String(params["dl-audio-fmt"] ?? "mp3")}
                  onValueChange={(v) => setToolParam(toolId, "dl-audio-fmt", v)}
                  options={[
                    { value: "mp3", label: "MP3" },
                    { value: "m4a", label: "M4A" },
                    { value: "flac", label: "FLAC" },
                    { value: "opus", label: "Opus" },
                  ]}
                />
                <SelectField
                  id="dl-audio-quality"
                  label="Quality"
                  value={String(params["dl-audio-quality"] ?? "0")}
                  onValueChange={(v) => setToolParam(toolId, "dl-audio-quality", v)}
                  options={[
                    { value: "0", label: "Best (V0 / 320k)" },
                    { value: "2", label: "High (~190k)" },
                    { value: "5", label: "Medium (~130k)" },
                  ]}
                />
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <SwitchField
                  id="dl-audio-embed-thumb"
                  label="Embed Album Art"
                  checked={Boolean(params["dl-audio-embed-thumb"])}
                  onCheckedChange={(v) => setToolParam(toolId, "dl-audio-embed-thumb", v)}
                />
                <SwitchField
                  id="dl-audio-embed-meta"
                  label="Embed Metadata"
                  checked={Boolean(params["dl-audio-embed-meta"])}
                  onCheckedChange={(v) => setToolParam(toolId, "dl-audio-embed-meta", v)}
                />
              </div>
            </FieldGroup>
          )}

          {toolId === "ytdlp_playlist" && (
            <FieldGroup className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <SelectField
                  id="dl-playlist-mode"
                  label="Download Mode"
                  value={String(params["dl-playlist-mode"] ?? "video")}
                  onValueChange={(v) => setToolParam(toolId, "dl-playlist-mode", v)}
                  options={[
                    { value: "video", label: "Video (MP4)" },
                    { value: "audio", label: "Audio Only (MP3)" },
                  ]}
                />
                <InputField
                  id="dl-playlist-items"
                  label="Range Filter (optional)"
                  placeholder="e.g. 1-5,8"
                  value={String(params["dl-playlist-items"] ?? "")}
                  onChange={(v) => setToolParam(toolId, "dl-playlist-items", v)}
                />
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <SwitchField
                  id="dl-playlist-autonumber"
                  label="Auto-Number Filenames"
                  checked={Boolean(params["dl-playlist-autonumber"])}
                  onCheckedChange={(v) => setToolParam(toolId, "dl-playlist-autonumber", v)}
                />
                <SwitchField
                  id="dl-playlist-ignore-errors"
                  label="Skip Unavailable Items"
                  checked={Boolean(params["dl-playlist-ignore-errors"])}
                  onCheckedChange={(v) =>
                    setToolParam(toolId, "dl-playlist-ignore-errors", v)
                  }
                />
              </div>
            </FieldGroup>
          )}

          {toolId === "ytdlp_subtitles" && (
            <FieldGroup className="flex flex-col gap-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <InputField
                  id="dl-sub-lang"
                  label="Subtitle Languages"
                  value={String(params["dl-sub-lang"] ?? "en.*")}
                  onChange={(v) => setToolParam(toolId, "dl-sub-lang", v)}
                />
                <SelectField
                  id="dl-sub-fmt"
                  label="Subtitle Format"
                  value={String(params["dl-sub-fmt"] ?? "srt")}
                  onValueChange={(v) => setToolParam(toolId, "dl-sub-fmt", v)}
                  options={[
                    { value: "srt", label: "SRT (.srt)" },
                    { value: "vtt", label: "WebVTT (.vtt)" },
                    { value: "ass", label: "ASS (.ass)" },
                  ]}
                />
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <SwitchField
                  id="dl-sub-auto"
                  label="Include Auto-Generated Captions"
                  checked={Boolean(params["dl-sub-auto"])}
                  onCheckedChange={(v) => setToolParam(toolId, "dl-sub-auto", v)}
                />
                <SwitchField
                  id="dl-sub-thumb"
                  label="Download Thumbnail"
                  checked={Boolean(params["dl-sub-thumb"])}
                  onCheckedChange={(v) => setToolParam(toolId, "dl-sub-thumb", v)}
                />
              </div>
            </FieldGroup>
          )}
        </section>
      </fieldset>

      <Separator />
      <OutputTargetCard />
      <CommandPreviewBar commandText={built.fullString} />
      <LogDrawer />
    </div>
  );
}

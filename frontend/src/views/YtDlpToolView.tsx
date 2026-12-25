import { useEffect, useMemo, useRef, useState } from "react";
import { RiAlertLine, RiDeleteBinLine, RiMagicLine, RiPlayList2Line } from "@remixicon/react";
import { FormatUnavailableDialog } from "@/components/modals/FormatUnavailableDialog";
import { Badge } from "@/components/ui/badge";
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
import { PlaylistTrackerCard } from "@/components/workspace/PlaylistTrackerCard";
import { UrlMediaPreview } from "@/components/workspace/UrlMediaPreview";
import { useJobExecutor } from "@/hooks/useJobExecutor";
import { buildToolCommand } from "@/lib/commandAdapter";
import { canAcquireForegroundJob, createJobId } from "@/lib/jobRunner";
import { formatResumeSummary } from "@/lib/playlistResume";
import { getSmartOutputDirForTool } from "@/lib/smartOutputDir";
import { tauriApi } from "@/lib/tauri";
import { cn } from "@/lib/utils";
import { analyzeFormatUnavailable } from "@/lib/ytdlpFormatError";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolParamsStore } from "@/stores/useToolParamsStore";
import { getOutdatedToolIds, useToolsStore } from "@/stores/useToolsStore";
import type { PlaylistVideo, YtdlpArchiveInfo } from "@/types/tauri";
import { getPlaylistArchivePath } from "@core/commands.js";
import { fixYoutubeUrl, isPlaylistOrAlbumUrl } from "@core/ytdlp_url.js";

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
  const activeToolId = useJobStore((s) => s.activeToolId);
  const progress = useJobStore((s) => s.progress);
  const lastFinish = useJobStore((s) => s.lastFinish);
  const logs = useJobStore((s) => s.logs);
  const playlistRun = useJobStore((s) => s.playlistRun);
  const pendingPlaylistResume = useJobStore((s) => s.pendingPlaylistResume);
  const startJob = useJobStore((s) => s.startJob);
  const startPlaylistRun = useJobStore((s) => s.startPlaylistRun);
  const clearPlaylistRun = useJobStore((s) => s.clearPlaylistRun);
  const clearPendingResume = useJobStore((s) => s.clearPendingResume);
  const clearLogs = useJobStore((s) => s.clearLogs);
  const setActiveTool = useNavigationStore((s) => s.setActiveTool);
  const versions = useToolsStore((s) => s.versions);
  const latestVersions = useToolsStore((s) => s.latestVersions);
  const loadingLocal = useToolsStore((s) => s.loadingLocal);

  const isDownloading = isRunning && activeToolId === toolId;

  const [lastAttempt, setLastAttempt] = useState<{
    jobId: string;
    toolId: string;
    targetUrl: string;
    args: string[];
    destination: string;
  } | null>(null);
  const [recoveryOpen, setRecoveryOpen] = useState(false);
  const autoPromptedJobIdRef = useRef<string | null>(null);

  const [playlistState, setPlaylistState] = useState<{
    fetchedForUrl: string;
    items: PlaylistVideo[];
    selectedIndices: number[];
    error: string | null;
  }>({ fetchedForUrl: "", items: [], selectedIndices: [], error: null });
  const [fetchingPlaylist, setFetchingPlaylist] = useState(false);
  const [archiveInfo, setArchiveInfo] = useState<YtdlpArchiveInfo>({
    count: 0,
    ids: [],
  });
  const fetchSeqRef = useRef(0);

  const rawOutDir = outputDirByTool[toolId];
  const effectiveOutDir =
    rawOutDir !== undefined && rawOutDir.trim() !== ""
      ? rawOutDir.trim()
      : getSmartOutputDirForTool(toolId, settings.outputDir);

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
      "dl-playlist-folder": true,
      "dl-playlist-skip-downloaded": true,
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
  const trimmedUrl = url.trim();
  const isFetchedForCurrentUrl =
    Boolean(trimmedUrl) && playlistState.fetchedForUrl === trimmedUrl;
  const playlistVideos = isFetchedForCurrentUrl ? playlistState.items : [];
  const selectedIndices = useMemo(
    () => (isFetchedForCurrentUrl ? playlistState.selectedIndices : []),
    [isFetchedForCurrentUrl, playlistState.selectedIndices],
  );

  const handleUrlChange = (raw: string) => {
    const cleaned = settings.ytdlpAutoFixUrl ? fixYoutubeUrl(raw) : raw;
    setToolParam(toolId, "ytdlp-url-input", cleaned);
  };

  const handleFetchPlaylist = async () => {
    if (!trimmedUrl) return;
    const reqId = ++fetchSeqRef.current;
    const target = trimmedUrl;
    setFetchingPlaylist(true);
    try {
      const items = await tauriApi.fetchPlaylistVideos(target);
      if (fetchSeqRef.current !== reqId) return;
      setPlaylistState({
        fetchedForUrl: target,
        items,
        selectedIndices: items.map((v) => v.index),
        error: null,
      });
    } catch (err) {
      if (fetchSeqRef.current !== reqId) return;
      setPlaylistState({
        fetchedForUrl: "",
        items: [],
        selectedIndices: [],
        error: `Failed to fetch playlist: ${String(err)}`,
      });
    } finally {
      if (fetchSeqRef.current === reqId) {
        setFetchingPlaylist(false);
      }
    }
  };

  const extraParams = useMemo(() => {
    if (toolId === "ytdlp_playlist" && isFetchedForCurrentUrl && selectedIndices.length > 0) {
      return { url: trimmedUrl, selectedIndices };
    }
    return { url: trimmedUrl };
  }, [toolId, trimmedUrl, isFetchedForCurrentUrl, selectedIndices]);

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

  const playlistSelectionEmpty =
    toolId === "ytdlp_playlist" &&
    isFetchedForCurrentUrl &&
    playlistVideos.length > 0 &&
    selectedIndices.length === 0;

  const canDownload = Boolean(
    trimmedUrl &&
      !built.validationError &&
      !playlistSelectionEmpty,
  );

  const hasResumablePlaylist =
    toolId === "ytdlp_playlist" &&
    Boolean(pendingPlaylistResume) &&
    (!trimmedUrl || trimmedUrl === pendingPlaylistResume?.targetUrl);

  const canExecuteAction = canDownload || (hasResumablePlaylist && !built.validationError && !playlistSelectionEmpty);

  const disabledReason = hasResumablePlaylist
    ? built.validationError || (playlistSelectionEmpty ? "Select at least one playlist item" : undefined)
    : !trimmedUrl
      ? "Paste a media or playlist URL"
      : built.validationError
        ? built.validationError
        : playlistSelectionEmpty
          ? "Select at least one playlist item"
          : undefined;

  const archivePath = useMemo(
    () =>
      toolId === "ytdlp_playlist"
        ? getPlaylistArchivePath(
            effectiveOutDir,
            String(params["dl-playlist-mode"] ?? "video"),
          )
        : "",
    [toolId, effectiveOutDir, params],
  );

  useEffect(() => {
    if (toolId !== "ytdlp_playlist" || !archivePath) return;
    let cancelled = false;
    tauriApi
      .getYtdlpArchiveInfo(archivePath)
      .then((info) => {
        if (!cancelled) setArchiveInfo(info);
      })
      .catch(() => {
        if (!cancelled) setArchiveInfo({ count: 0, ids: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [toolId, archivePath, lastFinish]);

  const archiveIdSet = useMemo(
    () => new Set(archiveInfo.ids),
    [archiveInfo.ids],
  );

  const handleClearArchive = async () => {
    if (!archivePath) return;
    try {
      await tauriApi.clearYtdlpArchive(archivePath);
      setArchiveInfo({ count: 0, ids: [] });
    } catch {
      // ignore fs errors
    }
  };

  const launchDownload = async (
    argsToRun: string[],
    targetUrlUsed: string,
    destination: string,
    opts?: { unfiltered?: boolean; retry?: boolean },
  ) => {
    if (!canAcquireForegroundJob()) return;
    clearLogs();
    setRecoveryOpen(false);
    const jobId = createJobId();
    const started = startJob(toolId, destination, jobId);
    if (!started) return;
    if (toolId === "ytdlp_playlist") {
      startPlaylistRun(jobId, targetUrlUsed, argsToRun, destination, {
        unfiltered: opts?.unfiltered ?? true,
        retry: opts?.retry ?? false,
      });
    }
    setLastAttempt({
      jobId,
      toolId,
      targetUrl: targetUrlUsed,
      args: argsToRun,
      destination,
    });
    try {
      await tauriApi.executeYtdlp(argsToRun, jobId);
    } catch (err) {
      useJobStore.getState().appendLog(`Error: ${String(err)}`);
      useJobStore.getState().finishJob({
        job_id: jobId,
        success: false,
        exit_code: -1,
        message: String(err),
      });
    }
  };

  const handleExecute = async () => {
    if (!canExecuteAction) return;
    if (hasResumablePlaylist && pendingPlaylistResume) {
      const resumeUrl = trimmedUrl || pendingPlaylistResume.targetUrl;
      if (!trimmedUrl) {
        setToolParam(toolId, "ytdlp-url-input", resumeUrl);
      }
      const resumeCmd =
        trimmedUrl === pendingPlaylistResume.targetUrl && !built.validationError
          ? built
          : null;
      const argsToRun = resumeCmd?.args.length ? resumeCmd.args : pendingPlaylistResume.args;
      const dest = resumeCmd?.destination ?? pendingPlaylistResume.destination ?? effectiveOutDir;
      await launchDownload(argsToRun, resumeUrl, dest, {
        unfiltered: true,
        retry: Boolean(playlistRun && playlistRun.targetUrl === resumeUrl),
      });
      return;
    }
    const rawRange = String(params["dl-playlist-items"] ?? "").trim().toLowerCase();
    const hasCustomRange = Boolean(rawRange && rawRange !== "all");
    const hasPartialSelection =
      isFetchedForCurrentUrl &&
      playlistVideos.length > 0 &&
      selectedIndices.length < playlistVideos.length;
    await launchDownload(
      built.args,
      trimmedUrl,
      built.destination ?? effectiveOutDir,
      { unfiltered: !hasCustomRange && !hasPartialSelection },
    );
  };

  const handleRetryFailedItems = async (
    indices: number[],
    fallbackUrls: string[],
  ) => {
    if (indices.length > 0 && playlistRun?.targetUrl) {
      const retryCmd = buildToolCommand(
        "ytdlp_playlist",
        "",
        effectiveOutDir,
        settings,
        {
          ...params,
          "ytdlp-output-dir": effectiveOutDir,
          "ytdlp-filename-format": settings.ytdlpFilenameFormat,
        },
        { url: playlistRun.targetUrl, selectedIndices: indices },
      );
      if (!retryCmd.validationError && retryCmd.args.length > 0) {
        await launchDownload(
          retryCmd.args,
          playlistRun.targetUrl,
          retryCmd.destination ?? effectiveOutDir,
          { unfiltered: false, retry: true },
        );
        return;
      }
    }
    if (fallbackUrls.length > 0) {
      const retryUrl = fallbackUrls[0];
      const retryCmd = buildToolCommand(
        "ytdlp_playlist",
        "",
        effectiveOutDir,
        settings,
        {
          ...params,
          "ytdlp-output-dir": effectiveOutDir,
          "ytdlp-filename-format": settings.ytdlpFilenameFormat,
          "dl-playlist-items": "",
        },
        { url: retryUrl },
      );
      if (!retryCmd.validationError && retryCmd.args.length > 0) {
        await launchDownload(
          retryCmd.args,
          retryUrl,
          retryCmd.destination ?? effectiveOutDir,
          { unfiltered: false, retry: true },
        );
      }
    }
  };

  const ytdlpOutdated = useMemo(
    () =>
      getOutdatedToolIds(versions, latestVersions, loadingLocal, false).includes(
        "ytdlp",
      ),
    [versions, latestVersions, loadingLocal],
  );

  const formatContext = useMemo(() => {
    if (
      !lastAttempt ||
      lastAttempt.toolId !== toolId ||
      lastFinish?.job_id !== lastAttempt.jobId
    ) {
      return null;
    }
    return analyzeFormatUnavailable({
      logs,
      finish: lastFinish,
      lastArgs: lastAttempt.args,
      targetUrl: lastAttempt.targetUrl,
      ytdlpCookies: settings.ytdlpCookies,
      denoVersion: versions.deno_installed,
      ytdlpOutdated,
    });
  }, [
    lastAttempt,
    toolId,
    lastFinish,
    logs,
    settings.ytdlpCookies,
    versions.deno_installed,
    ytdlpOutdated,
  ]);

  useEffect(() => {
    if (!formatContext?.isUnavailable || !lastAttempt) return;
    if (autoPromptedJobIdRef.current === lastAttempt.jobId) return;
    autoPromptedJobIdRef.current = lastAttempt.jobId;
    let cancelled = false;
    const raf = requestAnimationFrame(() => {
      if (!cancelled) setRecoveryOpen(true);
    });
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [formatContext?.isUnavailable, lastAttempt]);

  useJobExecutor({
    canExecute: canExecuteAction,
    disabledReason,
    actionLabel: hasResumablePlaylist ? "Resume" : "Download",
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelJob().catch(() => {}),
  });

  const toggleIndex = (idx: number) => {
    setPlaylistState((prev) => {
      if (prev.fetchedForUrl !== trimmedUrl) return prev;
      const next = prev.selectedIndices.includes(idx)
        ? prev.selectedIndices.filter((i) => i !== idx)
        : [...prev.selectedIndices, idx];
      return { ...prev, selectedIndices: next };
    });
  };

  return (
    <div className="flex flex-col gap-3.5">
      <div className={cn("flex flex-col gap-3.5", isDownloading && "hidden")}>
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

          {(toolId === "ytdlp_audio" || toolId === "ytdlp_video") &&
            isPlaylistOrAlbumUrl(url) && (
              <div className="flex items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-1.5 text-xs">
                <span className="truncate">
                  Playlist link detected — current tab only downloads one item.
                </span>
                <Button
                  type="button"
                  size="xs"
                  variant="secondary"
                  onClick={() => {
                    setToolParam("ytdlp_playlist", "ytdlp-url-input", trimmedUrl);
                    setActiveTool("ytdlp_playlist");
                  }}
                >
                  Open in Playlist
                </Button>
              </div>
            )}

          {hasResumablePlaylist && pendingPlaylistResume && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/10 px-3 py-2 text-xs">
              <div className="flex min-w-0 flex-col">
                <span className="font-medium">
                  Interrupted playlist ready to resume
                </span>
                <span className="truncate text-[11px] text-muted-foreground">
                  {formatResumeSummary(pendingPlaylistResume)}
                </span>
              </div>
              <Button
                type="button"
                size="xs"
                variant="ghost"
                onClick={clearPendingResume}
              >
                Discard
              </Button>
            </div>
          )}

          {toolId === "ytdlp_playlist" && playlistState.error && (
            <span className="text-xs text-destructive">{playlistState.error}</span>
          )}

          {toolId === "ytdlp_playlist" && playlistVideos.length > 0 && (
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="text-muted-foreground">
                  Selected {selectedIndices.length} / {playlistVideos.length}
                </span>
                <div className="flex items-center gap-1">
                  {archiveIdSet.size > 0 && (
                    <Button
                      type="button"
                      variant="outline"
                      size="xs"
                      onClick={() =>
                        setPlaylistState((prev) => ({
                          ...prev,
                          selectedIndices: prev.items
                            .filter((v) => !archiveIdSet.has(v.id))
                            .map((v) => v.index),
                        }))
                      }
                    >
                      Select New
                    </Button>
                  )}
                  <Button
                    type="button"
                    variant="outline"
                    size="xs"
                    onClick={() =>
                      setPlaylistState((prev) => ({
                        ...prev,
                        selectedIndices: prev.items.map((v) => v.index),
                      }))
                    }
                  >
                    Select All
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="xs"
                    onClick={() =>
                      setPlaylistState((prev) => ({
                        ...prev,
                        selectedIndices: [],
                      }))
                    }
                  >
                    Clear
                  </Button>
                </div>
              </div>
              <ScrollArea className="h-40 rounded-md border">
                <div className="divide-y">
                  {playlistVideos.map((v) => {
                    const alreadyArchived = archiveIdSet.has(v.id);
                    return (
                      <label
                        key={v.id}
                        className="flex cursor-pointer items-center gap-2 px-2.5 py-1.5 text-xs hover:bg-accent/50"
                      >
                        <Checkbox
                          checked={selectedIndices.includes(v.index)}
                          onCheckedChange={() => toggleIndex(v.index)}
                        />
                        <span className="text-muted-foreground">#{v.index}</span>
                        <span className="min-w-0 flex-1 truncate">{v.title}</span>
                        {alreadyArchived && (
                          <Badge
                            variant="outline"
                            className="shrink-0 border-sky-500/30 bg-sky-500/10 text-[10px] text-sky-600 dark:text-sky-400"
                          >
                            Downloaded
                          </Badge>
                        )}
                      </label>
                    );
                  })}
                </div>
              </ScrollArea>
            </div>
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
                <div className="flex flex-col gap-1">
                  <InputField
                    id="dl-playlist-items"
                    label="Range Filter (optional)"
                    placeholder="e.g. 1-5,8"
                    value={String(params["dl-playlist-items"] ?? "")}
                    onChange={(v) => setToolParam(toolId, "dl-playlist-items", v)}
                  />
                  {built.validationError && (
                    <span className="text-[11px] text-destructive">
                      {built.validationError}
                    </span>
                  )}
                </div>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                <SwitchField
                  id="dl-playlist-folder"
                  label="Create Playlist Folder"
                  checked={Boolean(params["dl-playlist-folder"])}
                  onCheckedChange={(v) => setToolParam(toolId, "dl-playlist-folder", v)}
                />
                <SwitchField
                  id="dl-playlist-skip-downloaded"
                  label="Skip Downloaded Items"
                  checked={Boolean(params["dl-playlist-skip-downloaded"])}
                  onCheckedChange={(v) =>
                    setToolParam(toolId, "dl-playlist-skip-downloaded", v)
                  }
                />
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
              {Boolean(params["dl-playlist-skip-downloaded"]) &&
                archiveInfo.count > 0 && (
                  <div className="flex items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
                    <span>
                      {archiveInfo.count} downloaded{" "}
                      {archiveInfo.count === 1 ? "item" : "items"} tracked in{" "}
                      <code className="font-mono text-[11px]">
                        .anedikit-archive-
                        {String(params["dl-playlist-mode"] ?? "video") === "audio"
                          ? "audio"
                          : "video"}
                        .txt
                      </code>
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="xs"
                      onClick={() => void handleClearArchive()}
                    >
                      <RiDeleteBinLine data-icon="inline-start" />
                      Clear History
                    </Button>
                  </div>
                )}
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
      </div>
      {toolId === "ytdlp_playlist" && playlistRun && (
        <PlaylistTrackerCard
          run={playlistRun}
          isRunning={isDownloading}
          progress={progress}
          fetchedItems={playlistVideos}
          onRetryFailed={(indices, urls) => void handleRetryFailedItems(indices, urls)}
          onDismiss={clearPlaylistRun}
        />
      )}
      <LogDrawer
        expanded={isDownloading && !(toolId === "ytdlp_playlist" && playlistRun)}
        hideDivider={isDownloading && !(toolId === "ytdlp_playlist" && playlistRun)}
      />

      {!isDownloading && formatContext?.isUnavailable && lastAttempt && (
        <>
          {!recoveryOpen && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs">
              <div className="flex min-w-0 items-center gap-2 text-amber-600 dark:text-amber-400">
                <RiAlertLine className="size-4 shrink-0" />
                <span className="truncate font-medium">
                  Requested format was not available for this download.
                </span>
              </div>
              <Button
                size="xs"
                variant="outline"
                onClick={() => setRecoveryOpen(true)}
                className="shrink-0 border-amber-500/40 bg-background/80 hover:bg-background"
              >
                Recovery Options
              </Button>
            </div>
          )}
          <FormatUnavailableDialog
            key={lastAttempt.jobId}
            open={recoveryOpen}
            onOpenChange={setRecoveryOpen}
            context={formatContext}
            baseArgs={lastAttempt.args}
            isAudioTool={
              toolId === "ytdlp_audio" ||
              (toolId === "ytdlp_playlist" &&
                params["dl-playlist-mode"] === "audio")
            }
            onRetryWithArgs={(nextArgs) => {
              void launchDownload(
                nextArgs,
                lastAttempt.targetUrl,
                lastAttempt.destination,
              );
            }}
          />
        </>
      )}
    </div>
  );
}

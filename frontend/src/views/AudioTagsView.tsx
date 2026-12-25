import { useEffect, useMemo, useState } from "react";
import { FieldGroup } from "@/components/ui/field";
import { InputField } from "@/components/ui/FormControls";
import { Separator } from "@/components/ui/separator";
import { CommandPreviewBar } from "@/components/workspace/CommandPreviewBar";
import { LogDrawer } from "@/components/workspace/LogDrawer";
import { MediaInputCard } from "@/components/workspace/MediaInputCard";
import { OutputTargetCard } from "@/components/workspace/OutputTargetCard";
import { useJobExecutor } from "@/hooks/useJobExecutor";
import { applyOverwriteFlag, buildToolCommand } from "@/lib/commandAdapter";
import {
  canAcquireForegroundJob,
  checkOverwriteBeforeRun,
  createJobId,
} from "@/lib/jobRunner";
import { getSmartOutputDirForTool } from "@/lib/smartOutputDir";
import { tauriApi } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolParamsStore } from "@/stores/useToolParamsStore";

const TAG_FIELDS = [
  { id: "tag-title", label: "Title" },
  { id: "tag-artist", label: "Artist" },
  { id: "tag-album", label: "Album" },
  { id: "tag-album-artist", label: "Album Artist" },
  { id: "tag-genre", label: "Genre" },
  { id: "tag-year", label: "Year" },
  { id: "tag-track", label: "Track #" },
  { id: "tag-total-tracks", label: "Total Tracks" },
  { id: "tag-disc", label: "Disc #" },
  { id: "tag-composer", label: "Composer" },
  { id: "tag-comment", label: "Comment" },
];

export function AudioTagsView() {
  const inputFile = useMediaStore((s) => s.inputFile);
  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const settings = useSettingsStore((s) => s.settings);
  const paramsByTool = useToolParamsStore((s) => s.paramsByTool);
  const getToolParams = useToolParamsStore((s) => s.getToolParams);
  const setToolParam = useToolParamsStore((s) => s.setToolParam);
  const setToolParams = useToolParamsStore((s) => s.setToolParams);
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);

  const [metaState, setMetaState] = useState<{
    file: string;
    status: "ready" | "error";
    error?: string;
    coverUrl: string | null;
  }>({ file: "", status: "ready", coverUrl: null });

  useEffect(() => {
    if (!inputFile) {
      return;
    }
    let cancelled = false;
    tauriApi
      .getAudioMetadata(inputFile)
      .then((meta) => {
        if (cancelled) return;
        setMetaState({
          file: inputFile,
          status: "ready",
          coverUrl: meta.cover_data_url ?? null,
        });
        setToolParams("audio_tags", {
          "tag-title": meta.title || "",
          "tag-artist": meta.artist || "",
          "tag-album": meta.album || "",
          "tag-album-artist": meta.album_artist || "",
          "tag-genre": meta.genre || "",
          "tag-year": meta.year || "",
          "tag-track": meta.track || "",
          "tag-total-tracks": meta.total_tracks || "",
          "tag-disc": meta.disc || "",
          "tag-composer": meta.composer || "",
          "tag-comment": meta.comment || "",
        });
      })
      .catch((err) => {
        if (cancelled) return;
        setMetaState({
          file: inputFile,
          status: "error",
          error: `Could not read audio tags: ${String(err)}`,
          coverUrl: null,
        });
      });
    return () => {
      cancelled = true;
    };
  }, [inputFile, setToolParams]);

  const isLoadedForCurrent = Boolean(inputFile && metaState.file === inputFile);
  const isMetaReady = isLoadedForCurrent && metaState.status === "ready";
  const isMetaError = isLoadedForCurrent && metaState.status === "error";
  const isMetaLoading = Boolean(inputFile && !isLoadedForCurrent);
  const coverUrl = isMetaReady ? metaState.coverUrl : null;

  const params = useMemo(
    () => (isMetaReady ? getToolParams("audio_tags", {}) : {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [isMetaReady, paramsByTool],
  );

  const rawOutDir = outputDirByTool["audio_tags"];
  const effectiveOutDir =
    rawOutDir !== undefined && rawOutDir.trim() !== ""
      ? rawOutDir.trim()
      : getSmartOutputDirForTool("audio_tags", settings.outputDir);
  const built = useMemo(
    () => buildToolCommand("audio_tags", inputFile, effectiveOutDir, settings, params),
    [inputFile, effectiveOutDir, settings, params],
  );

  const handleExecute = async () => {
    if (!canAcquireForegroundJob()) return;
    if (!inputFile || !isMetaReady) return;

    const overwriteCheck = await checkOverwriteBeforeRun(
      built.destination ? [built.destination] : [],
      settings.promptOverwrite,
      false,
    );
    if (!overwriteCheck.proceed) return;

    const finalArgs = applyOverwriteFlag(
      built.args,
      overwriteCheck.overwriteAllowed || !settings.promptOverwrite,
    );
    const ffmpegBin =
      settings.ffmpegBin !== "ffmpeg (System PATH)" ? settings.ffmpegBin : undefined;

    clearLogs();
    const jobId = createJobId();
    const started = startJob("audio_tags", built.destination ?? null, jobId);
    if (!started) return;

    try {
      await tauriApi.executeFfmpeg(finalArgs, undefined, ffmpegBin, jobId);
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

  useJobExecutor({
    canExecute: Boolean(inputFile && isMetaReady),
    disabledReason: !inputFile
      ? "Select an audio file to edit tags"
      : isMetaLoading
        ? "Loading existing audio metadata..."
        : metaState.error || "Audio metadata could not be loaded",
    actionLabel: isMetaLoading ? "Loading Tags..." : "Save Tags",
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelFfmpeg().catch(() => {}),
  });

  return (
    <div className="flex flex-col gap-3.5">
      <MediaInputCard filterMode="audio" allowBatch={false} />
      <Separator />

      <fieldset disabled={isRunning || !isMetaReady} className="contents">
        <section className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            ID3 Metadata & Cover Art
          </span>
          {isMetaError && (
            <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
              {metaState.error}
            </div>
          )}
          <div className="flex flex-col gap-3 sm:flex-row">
            {coverUrl && (
              <img
                src={coverUrl}
                alt="Album Cover"
                className="size-28 shrink-0 rounded-md border object-cover"
              />
            )}
            <FieldGroup className="grid flex-1 grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {TAG_FIELDS.map((f) => (
                <InputField
                  key={f.id}
                  id={f.id}
                  label={f.label}
                  value={String(params[f.id] ?? "")}
                  onChange={(v) => setToolParam("audio_tags", f.id, v)}
                />
              ))}
            </FieldGroup>
          </div>
        </section>
      </fieldset>

      <Separator />
      <OutputTargetCard />
      <CommandPreviewBar commandText={built.fullString} />
      <LogDrawer />
    </div>
  );
}

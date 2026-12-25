import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiArrowDownLine,
  RiArrowUpLine,
  RiCloseLine,
  RiDeleteBinLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import { SelectField } from "@/components/ui/FormControls";
import { Separator } from "@/components/ui/separator";
import { CommandPreviewBar } from "@/components/workspace/CommandPreviewBar";
import { LogDrawer } from "@/components/workspace/LogDrawer";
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
import { getCachedMediaProbe, setCachedMediaProbe } from "@core/commands.js";
import { cn } from "@/lib/utils";

export function MergeView() {
  const mergeFiles = useMediaStore((s) => s.mergeFiles);
  const setMergeFiles = useMediaStore((s) => s.setMergeFiles);
  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const settings = useSettingsStore((s) => s.settings);
  const paramsByTool = useToolParamsStore((s) => s.paramsByTool);
  const getToolParams = useToolParamsStore((s) => s.getToolParams);
  const setToolParam = useToolParamsStore((s) => s.setToolParam);
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);
  const [dragging, setDragging] = useState(false);

  const defaults = useMemo(
    () => ({ "merge-engine": "demuxer", "merge-format": "mp4" }),
    [],
  );
  const params = useMemo(
    () => getToolParams("merge", defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [defaults, paramsByTool],
  );

  useEffect(() => {
    const onNativeDrop = (e: Event) => {
      if (isRunning) return;
      const paths = (e as CustomEvent<{ paths?: string[] }>).detail?.paths ?? [];
      if (paths.length > 0) {
        setMergeFiles([...mergeFiles, ...paths]);
      }
    };
    window.addEventListener("anedikit:native-drop", onNativeDrop);
    return () => window.removeEventListener("anedikit:native-drop", onNativeDrop);
  }, [isRunning, mergeFiles, setMergeFiles]);

  const handleAddFiles = async () => {
    const picked = await tauriApi.pickFiles("media");
    if (picked?.length) {
      setMergeFiles([...mergeFiles, ...picked]);
    }
  };

  const move = (idx: number, delta: -1 | 1) => {
    const target = idx + delta;
    if (target < 0 || target >= mergeFiles.length) return;
    const next = [...mergeFiles];
    [next[idx], next[target]] = [next[target], next[idx]];
    setMergeFiles(next);
  };

  const remove = (idx: number) => {
    setMergeFiles(mergeFiles.filter((_, i) => i !== idx));
  };

  const rawOutDir = outputDirByTool["merge"];
  const effectiveOutDir =
    rawOutDir !== undefined && rawOutDir.trim() !== ""
      ? rawOutDir.trim()
      : getSmartOutputDirForTool("merge", settings.outputDir);
  const built = useMemo(
    () =>
      buildToolCommand(
        "merge",
        mergeFiles[0] || "",
        effectiveOutDir,
        settings,
        params,
        { mergeFiles },
      ),
    [mergeFiles, effectiveOutDir, settings, params],
  );

  const handleExecute = async () => {
    if (!canAcquireForegroundJob()) return;
    if (mergeFiles.length < 2) return;

    const overwriteCheck = await checkOverwriteBeforeRun(
      built.destination ? [built.destination] : [],
      settings.promptOverwrite,
      false,
    );
    if (!overwriteCheck.proceed) return;

    clearLogs();
    const jobId = createJobId();
    const ffmpegBin =
      settings.ffmpegBin !== "ffmpeg (System PATH)" ? settings.ffmpegBin : undefined;
    const engine = String(params["merge-engine"] ?? "demuxer");
    let concatListPath: string | undefined;

    try {
      if (engine === "demuxer" || engine === "concat_demuxer") {
        const listBody = mergeFiles
          .map((p) => `file '${p.replace(/'/g, "'\\''")}'`)
          .join("\n");
        concatListPath = await tauriApi.writeTempTextFile(
          `anedikit_concat_${jobId}.txt`,
          listBody,
        );
      } else {
        await Promise.all(
          mergeFiles.map(async (file) => {
            if (!getCachedMediaProbe(file)) {
              try {
                const info = await tauriApi.getMediaInfo(file);
                setCachedMediaProbe(file, info as unknown as Record<string, unknown>);
              } catch {
                // ignore probe failures; builder keeps safe fallback
              }
            }
          }),
        );
      }

      const freshBuilt = buildToolCommand(
        "merge",
        mergeFiles[0] || "",
        effectiveOutDir,
        settings,
        params,
        { mergeFiles, concatListPath },
      );

      const finalArgs = applyOverwriteFlag(
        freshBuilt.args,
        overwriteCheck.overwriteAllowed || !settings.promptOverwrite,
      );

      const started = startJob("merge", freshBuilt.destination ?? null, jobId);
      if (!started) return;

      await tauriApi.executeFfmpeg(
        finalArgs,
        undefined,
        ffmpegBin,
        jobId,
        concatListPath ? [concatListPath] : undefined,
      );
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
    canExecute: mergeFiles.length >= 2,
    disabledReason: "Add at least 2 clips to merge",
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelFfmpeg().catch(() => {}),
  });

  return (
    <div className="flex flex-col gap-3.5">
      <fieldset disabled={isRunning} className="contents">
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Clips to Concatenate ({mergeFiles.length})
            </span>
            <div className="flex items-center gap-1.5">
              {mergeFiles.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setMergeFiles([])}
                >
                  <RiDeleteBinLine data-icon="inline-start" />
                  Clear
                </Button>
              )}
              <Button size="sm" onClick={handleAddFiles}>
                <RiAddLine data-icon="inline-start" />
                Add Files
              </Button>
            </div>
          </div>
          {mergeFiles.length === 0 ? (
            <button
              type="button"
              onClick={handleAddFiles}
              onDragOver={(e) => {
                e.preventDefault();
                setDragging(true);
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragging(false);
                const dropped = Array.from(e.dataTransfer.files)
                  .map((f) => (f as File & { path?: string }).path)
                  .filter((p): p is string => Boolean(p));
                if (dropped.length) setMergeFiles([...mergeFiles, ...dropped]);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-8 text-center transition-colors hover:border-primary/60 hover:bg-accent/30",
                dragging && "border-primary bg-primary/10",
              )}
            >
              <RiUploadCloud2Line className="size-7 text-muted-foreground" />
              <span className="text-xs font-medium">
                Drop 2 or more video/audio clips here, or click to add
              </span>
              <span className="text-[11px] text-muted-foreground">
                Reorder clips with arrows after adding
              </span>
            </button>
          ) : (
            <div className="divide-y rounded-md border">
              {mergeFiles.map((file, idx) => (
                <div
                  key={`${file}-${idx}`}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                >
                  <span className="truncate" title={file}>
                    {idx + 1}. {file.split(/[/\\]/).pop()}
                  </span>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      disabled={idx === 0}
                      onClick={() => move(idx, -1)}
                      aria-label={`Move ${file.split(/[/\\]/).pop()} up`}
                      title="Move up"
                    >
                      <RiArrowUpLine />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      disabled={idx === mergeFiles.length - 1}
                      onClick={() => move(idx, 1)}
                      aria-label={`Move ${file.split(/[/\\]/).pop()} down`}
                      title="Move down"
                    >
                      <RiArrowDownLine />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() => remove(idx)}
                      aria-label={`Remove ${file.split(/[/\\]/).pop()}`}
                      title="Remove clip"
                    >
                      <RiCloseLine />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        <Separator />

        <section className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Merge Options
          </span>
          <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <SelectField
              id="merge-engine"
              label="Concatenation Engine"
              value={String(params["merge-engine"] ?? "demuxer")}
              onValueChange={(v) => setToolParam("merge", "merge-engine", v)}
              options={[
                { value: "demuxer", label: "Stream Copy (Fast, Same Codecs)" },
                { value: "reencode", label: "Filter Re-Encode (Mixed Formats)" },
              ]}
            />
            <SelectField
              id="merge-format"
              label="Output Format"
              value={String(params["merge-format"] ?? "mp4")}
              onValueChange={(v) => setToolParam("merge", "merge-format", v)}
              options={[
                { value: "mp4", label: "MP4" },
                { value: "mkv", label: "MKV" },
                { value: "mp3", label: "MP3 (Audio)" },
              ]}
            />
          </FieldGroup>
        </section>
      </fieldset>

      <Separator />
      <OutputTargetCard />
      <CommandPreviewBar commandText={built.fullString} />
      <LogDrawer />
    </div>
  );
}

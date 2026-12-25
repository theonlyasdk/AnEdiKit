import { useMemo, useState } from "react";
import { RiAddLine, RiCloseLine, RiFolderOpenLine } from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import {
  InputField,
  SelectField,
  SliderField,
} from "@/components/ui/FormControls";
import { Separator } from "@/components/ui/separator";
import { CommandPreviewBar } from "@/components/workspace/CommandPreviewBar";
import { LogDrawer } from "@/components/workspace/LogDrawer";
import { MediaInputCard } from "@/components/workspace/MediaInputCard";
import { MediaQueue } from "@/components/workspace/MediaQueue";
import { OutputTargetCard } from "@/components/workspace/OutputTargetCard";
import { FFMPEG_TOOL_SCHEMAS } from "@/config/ffmpegSchemas";
import {
  BUILTIN_TOOL_PRESETS,
  loadCustomPresets,
  saveCustomPresets,
  type ToolPreset,
} from "@/config/toolPresets";
import { useJobExecutor } from "@/hooks/useJobExecutor";
import {
  applyOverwriteFlag,
  buildToolCommand,
  disambiguateDestination,
  replaceDestinationArg,
} from "@/lib/commandAdapter";
import {
  canAcquireForegroundJob,
  checkOverwriteBeforeRun,
  createJobId,
  waitForJobFinish,
} from "@/lib/jobRunner";
import { getSmartOutputDirForTool } from "@/lib/smartOutputDir";
import { tauriApi } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolParamsStore } from "@/stores/useToolParamsStore";

interface FfmpegToolViewProps {
  toolId: string;
}

const ASPECT_RATIO_BOX: Record<string, string> = {
  "9:16": "aspect-[9/16] h-24",
  "1:1": "aspect-square h-20",
  "4:5": "aspect-[4/5] h-24",
  "16:9": "aspect-video w-36",
  "21:9": "aspect-[21/9] w-44",
};

export function FfmpegToolView({ toolId }: FfmpegToolViewProps) {
  const schema = FFMPEG_TOOL_SCHEMAS[toolId];
  const inputFile = useMediaStore((s) => s.inputFile);
  const mediaInfo = useMediaStore((s) => s.mediaInfo);
  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const batchQueue = useMediaStore((s) => s.batchQueue);
  const settings = useSettingsStore((s) => s.settings);
  const paramsByTool = useToolParamsStore((s) => s.paramsByTool);
  const getToolParams = useToolParamsStore((s) => s.getToolParams);
  const setToolParam = useToolParamsStore((s) => s.setToolParam);
  const setToolParams = useToolParamsStore((s) => s.setToolParams);
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);

  const [customPresetsState, setCustomPresetsState] = useState<{
    toolId: string;
    items: ToolPreset[];
  }>(() => ({ toolId, items: loadCustomPresets(toolId) }));
  const customPresets =
    customPresetsState.toolId === toolId
      ? customPresetsState.items
      : loadCustomPresets(toolId);

  const defaults = useMemo(() => {
    const d: Record<string, string | number | boolean> = {};
    for (const f of schema?.fields ?? []) {
      d[f.id] = f.defaultValue;
    }
    if (toolId === "convert" && settings.defVCodec) {
      d["cvt-vcodec"] = settings.defVCodec;
    } else if (
      toolId === "compress" &&
      settings.defVCodec &&
      ["libx264", "libx265", "libvpx-vp9"].includes(settings.defVCodec)
    ) {
      d["comp-vcodec"] = settings.defVCodec;
    } else if (toolId === "extract_audio" && settings.defAFmt) {
      d["aud-format"] = settings.defAFmt;
    } else if (
      toolId === "compress_audio" &&
      settings.defAFmt &&
      ["opus", "mp3", "m4a"].includes(settings.defAFmt)
    ) {
      d["comp-aud-format"] = settings.defAFmt;
    }
    return d;
  }, [schema, toolId, settings.defVCodec, settings.defAFmt]);

  const params = useMemo(
    () => getToolParams(toolId, defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toolId, defaults, paramsByTool],
  );

  const rawOutDir = outputDirByTool[toolId];
  const effectiveOutDir =
    rawOutDir !== undefined && rawOutDir.trim() !== ""
      ? rawOutDir.trim()
      : getSmartOutputDirForTool(toolId, settings.outputDir);

  const built = useMemo(
    () =>
      buildToolCommand(toolId, inputFile, effectiveOutDir, settings, params, {
        mediaInfo,
      }),
    [toolId, inputFile, effectiveOutDir, settings, params, mediaInfo],
  );

  const summaryParts = useMemo(() => {
    const parts: string[] = [];
    if (toolId === "convert") {
      parts.push(String(params["cvt-container"] ?? "mp4").toUpperCase());
      if (params["cvt-vcodec"]) parts.push(String(params["cvt-vcodec"]));
      if (params["cvt-scale"] && params["cvt-scale"] !== "original") {
        parts.push(String(params["cvt-scale"]));
      }
    } else if (toolId === "extract_audio") {
      parts.push(String(params["aud-format"] ?? "mp3").toUpperCase());
      if (params["aud-bitrate"]) parts.push(String(params["aud-bitrate"]));
    } else if (toolId === "compress") {
      parts.push(String(params["comp-preset"] ?? "discord").toUpperCase());
      parts.push(String(params["comp-vcodec"] ?? "libx264"));
    } else if (toolId === "aspect_crop") {
      parts.push(String(params["crop-ratio"] ?? "9:16"));
      parts.push(String(params["crop-mode"] ?? "center_crop"));
    }
    if (settings.hwAccel && settings.hwAccel !== "cpu") {
      parts.push(`HW: ${settings.hwAccel.toUpperCase()}`);
    }
    return parts;
  }, [toolId, params, settings.hwAccel]);

  const handleExecute = async () => {
    if (!canAcquireForegroundJob()) return;
    if (built.validationError) return;
    if (!inputFile && batchQueue.length === 0) return;

    const ffmpegBin =
      settings.ffmpegBin !== "ffmpeg (System PATH)" ? settings.ffmpegBin : undefined;

    if (batchQueue.length > 0) {
      const hasIncomplete = batchQueue.some((i) => i.status !== "done");
      const targets = hasIncomplete
        ? batchQueue.filter((i) => i.status !== "done")
        : batchQueue;

      const updateBatchItemStatus = useMediaStore.getState().updateBatchItemStatus;
      const usedDests = new Set<string>();
      const planned = targets.map((item) => {
        const itemBuilt = buildToolCommand(
          toolId,
          item.filePath,
          effectiveOutDir,
          settings,
          params,
        );
        const dest = itemBuilt.destination
          ? disambiguateDestination(itemBuilt.destination, usedDests)
          : "";
        const args = dest ? replaceDestinationArg(itemBuilt.args, dest) : itemBuilt.args;
        return { item, dest, args, duration: itemBuilt.duration };
      });

      const overwriteCheck = await checkOverwriteBeforeRun(
        planned.map((p) => p.dest),
        settings.promptOverwrite,
        true,
      );
      if (!overwriteCheck.proceed) return;

      clearLogs();
      for (const entry of planned) {
        if (
          !overwriteCheck.overwriteAllowed &&
          entry.dest &&
          overwriteCheck.existingPaths.has(entry.dest.toLowerCase())
        ) {
          updateBatchItemStatus(entry.item.id, "done", undefined, entry.dest);
          useJobStore
            .getState()
            .appendLog(`Skipped existing output: ${entry.dest}`);
          continue;
        }

        const jobId = createJobId();
        updateBatchItemStatus(entry.item.id, "running", undefined, entry.dest);
        const started = startJob(toolId, entry.dest || null, jobId);
        if (!started) {
          updateBatchItemStatus(entry.item.id, "error", "Another job is running");
          break;
        }

        const finalArgs = applyOverwriteFlag(
          entry.args,
          overwriteCheck.overwriteAllowed || !settings.promptOverwrite,
        );

        try {
          await tauriApi.executeFfmpeg(
            finalArgs,
            entry.duration ?? undefined,
            ffmpegBin,
            jobId,
          );
          const finish = await waitForJobFinish(jobId);
          if (finish.cancelled) {
            updateBatchItemStatus(entry.item.id, "error", "Cancelled");
            break;
          }
          if (finish.success) {
            updateBatchItemStatus(
              entry.item.id,
              "done",
              undefined,
              finish.output_path ?? entry.dest,
            );
          } else {
            updateBatchItemStatus(entry.item.id, "error", finish.message);
          }
        } catch (err) {
          const msg = String(err);
          updateBatchItemStatus(entry.item.id, "error", msg);
          useJobStore.getState().appendLog(`Error (${entry.item.fileName}): ${msg}`);
          useJobStore.getState().finishJob({
            job_id: jobId,
            success: false,
            exit_code: -1,
            message: msg,
          });
        }
      }
      return;
    }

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

    clearLogs();
    const jobId = createJobId();
    const started = startJob(toolId, built.destination ?? null, jobId);
    if (!started) return;

    try {
      await tauriApi.executeFfmpeg(
        finalArgs,
        mediaInfo?.duration_seconds ?? built.duration ?? undefined,
        ffmpegBin,
        jobId,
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

  const handleCancel = () => {
    tauriApi.cancelFfmpeg().catch(() => {});
  };

  const canRun = Boolean(
    schema &&
      (inputFile || batchQueue.length > 0) &&
      !built.validationError,
  );
  const disabledReason = built.validationError
    ? built.validationError
    : "Select an input file or add files to batch queue";

  useJobExecutor({
    canExecute: canRun,
    disabledReason,
    onExecute: handleExecute,
    onCancel: handleCancel,
  });

  if (!schema) {
    return null;
  }

  const visibleFields = schema.fields.filter(
    (f) => !f.visibleWhen || f.visibleWhen(params),
  );

  const gridClass =
    visibleFields.length <= 1
      ? "grid-cols-1"
      : visibleFields.length === 2 || visibleFields.length === 4
        ? "grid-cols-1 sm:grid-cols-2"
        : "grid-cols-1 sm:grid-cols-2 lg:grid-cols-3";

  const builtins = BUILTIN_TOOL_PRESETS[toolId] ?? [];

  const handleSaveCustomPreset = () => {
    const label = `Custom ${customPresets.length + 1}`;
    const next: ToolPreset[] = [
      ...customPresets,
      { id: `custom-${Date.now()}`, label, values: { ...params } },
    ];
    setCustomPresetsState({ toolId, items: next });
    saveCustomPresets(toolId, next);
  };

  const handleDeleteCustomPreset = (id: string) => {
    const next = customPresets.filter((p) => p.id !== id);
    setCustomPresetsState({ toolId, items: next });
    saveCustomPresets(toolId, next);
  };

  return (
    <div className="flex flex-col gap-3.5">
      <MediaInputCard filterMode={schema.filterMode} />
      <MediaQueue />
      <Separator />

      <fieldset disabled={isRunning} className="contents">
        {(builtins.length > 0 || customPresets.length > 0 || schema.fields.length > 1) && (
          <section className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
              Presets
            </span>
            {builtins.map((preset) => (
              <Button
                key={preset.id}
                variant="outline"
                size="xs"
                onClick={() => setToolParams(toolId, preset.values)}
              >
                {preset.label}
              </Button>
            ))}
            {customPresets.map((preset) => (
              <div key={preset.id} className="inline-flex items-center">
                <Button
                  variant="secondary"
                  size="xs"
                  onClick={() => setToolParams(toolId, preset.values)}
                >
                  {preset.label}
                </Button>
                <button
                  type="button"
                  onClick={() => handleDeleteCustomPreset(preset.id)}
                  className="-ml-1 rounded p-0.5 text-muted-foreground hover:text-destructive"
                  title="Delete custom preset"
                >
                  <RiCloseLine className="size-3" />
                </button>
              </div>
            ))}
            <Button variant="ghost" size="xs" onClick={handleSaveCustomPreset}>
              <RiAddLine data-icon="inline-start" />
              Save Preset
            </Button>
          </section>
        )}

        {toolId === "aspect_crop" && (
          <div className="flex items-center justify-center rounded-md border bg-muted/20 p-3">
            <div
              className={`flex items-center justify-center rounded border-2 border-dashed border-primary bg-primary/10 text-xs font-semibold text-primary transition-all duration-200 ${
                ASPECT_RATIO_BOX[String(params["crop-ratio"] ?? "9:16")] ??
                "aspect-[9/16] h-24"
              }`}
            >
              {String(params["crop-ratio"] ?? "9:16")}
            </div>
          </div>
        )}

        <section className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Parameters
          </span>
          <FieldGroup className={`grid gap-3 ${gridClass}`}>
            {visibleFields.map((field) => {
              if (field.type === "select") {
                return (
                  <SelectField
                    key={field.id}
                    id={field.id}
                    label={field.label}
                    value={String(params[field.id] ?? field.defaultValue)}
                    onValueChange={(v) => setToolParam(toolId, field.id, v)}
                    options={field.options}
                    groups={field.groups}
                  />
                );
              }
              if (field.type === "slider") {
                return (
                  <SliderField
                    key={field.id}
                    id={field.id}
                    label={field.label}
                    value={Number(params[field.id] ?? field.defaultValue)}
                    min={field.min}
                    max={field.max}
                    step={field.step}
                    unit={field.unit}
                    onValueChange={(v) => setToolParam(toolId, field.id, v)}
                  />
                );
              }
              if (field.id === "second-audio-path") {
                return (
                  <div key={field.id} className="flex items-end gap-2">
                    <div className="flex-1">
                      <InputField
                        id={field.id}
                        label={field.label}
                        type={field.inputType}
                        placeholder={field.placeholder}
                        value={String(params[field.id] ?? field.defaultValue)}
                        onChange={(v) => setToolParam(toolId, field.id, v)}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="outline"
                      size="default"
                      onClick={() =>
                        tauriApi.pickFile("audio").then((p) => {
                          if (p) setToolParam(toolId, "second-audio-path", p);
                        })
                      }
                    >
                      <RiFolderOpenLine data-icon="inline-start" />
                      Browse
                    </Button>
                  </div>
                );
              }
              return (
                <InputField
                  key={field.id}
                  id={field.id}
                  label={field.label}
                  type={field.inputType}
                  placeholder={field.placeholder}
                  value={String(params[field.id] ?? field.defaultValue)}
                  onChange={(v) => setToolParam(toolId, field.id, v)}
                />
              );
            })}
          </FieldGroup>
          {(toolId === "compress" || toolId === "compress_audio") && built.estimate && (
            <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/20 px-3 py-2 text-xs">
              <span className="font-medium">
                Target: {built.estimate.targetMb ?? "--"} MB
              </span>
              {built.estimate.videoBitrateK !== undefined && (
                <Badge variant="secondary">
                  Video ~{built.estimate.videoBitrateK.toLocaleString()} kbps
                </Badge>
              )}
              {built.estimate.audioBitrateK !== undefined && (
                <Badge variant="secondary">
                  Audio {built.estimate.audioBitrateK} kbps
                </Badge>
              )}
              {!built.estimate.hasKnownDuration && (
                <Badge variant="outline">
                  Estimated (source duration unknown)
                </Badge>
              )}
            </div>
          )}
        </section>
      </fieldset>

      <Separator />
      <OutputTargetCard />
      <CommandPreviewBar commandText={built.fullString} summaryParts={summaryParts} />
      <LogDrawer />
    </div>
  );
}

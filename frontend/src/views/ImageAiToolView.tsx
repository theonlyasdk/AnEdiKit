import { useEffect, useMemo, useState } from "react";
import {
  RiAddLine,
  RiCloseLine,
  RiContrast2Line,
  RiDeleteBinLine,
  RiUploadCloud2Line,
} from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { FieldGroup } from "@/components/ui/field";
import {
  SelectField,
  SliderField,
  SwitchField,
} from "@/components/ui/FormControls";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { ComparisonModal } from "@/components/modals/ComparisonModal";
import { LogDrawer } from "@/components/workspace/LogDrawer";
import { OutputTargetCard } from "@/components/workspace/OutputTargetCard";
import { useJobExecutor } from "@/hooks/useJobExecutor";
import { buildToolCommand, disambiguateDestination } from "@/lib/commandAdapter";
import {
  canAcquireForegroundJob,
  cancelPendingJobWaiter,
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
import { cn } from "@/lib/utils";

interface ImageAiToolViewProps {
  toolId: string;
}

const IMAGE_EXT_RE = /\.(png|jpe?g|webp|bmp|tiff?|gif)$/i;

export function ImageAiToolView({ toolId }: ImageAiToolViewProps) {
  const imageQueue = useMediaStore((s) => s.imageQueue);
  const addImageFiles = useMediaStore((s) => s.addImageFiles);
  const removeImageFile = useMediaStore((s) => s.removeImageFile);
  const clearImageQueue = useMediaStore((s) => s.clearImageQueue);
  const updateImageItem = useMediaStore((s) => s.updateImageItem);
  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const settings = useSettingsStore((s) => s.settings);
  const paramsByTool = useToolParamsStore((s) => s.paramsByTool);
  const setToolParam = useToolParamsStore((s) => s.setToolParam);
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);
  const [replaceSource, setReplaceSource] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [comparePair, setComparePair] = useState<{
    before: string;
    after: string;
  } | null>(null);

  const defaults = useMemo(
    () => ({
      "bg-model": "u2net",
      "bg-output-mode": "transparent",
      "bg-color": "#ffffff",
      "upscale-factor": "2",
      "upscale-model": "lanczos",
      "vec-mode": "color",
      "vec-colors": 8,
      "rest-method": "nlmeans",
      "rest-strength": 50,
      "icon-fit-mode": "contain",
      "meta-action": "strip_all",
    }),
    [],
  );

  const params = useMemo(
    () => ({
      ...defaults,
      ...(paramsByTool[toolId] ?? {}),
    }),
    [toolId, defaults, paramsByTool],
  );

  useEffect(() => {
    const onNativeDrop = (e: Event) => {
      if (isRunning) return;
      const paths = (e as CustomEvent<{ paths?: string[] }>).detail?.paths ?? [];
      const imgs = paths.filter((p) => IMAGE_EXT_RE.test(p));
      if (imgs.length > 0) addImageFiles(imgs);
    };
    window.addEventListener("anedikit:native-drop", onNativeDrop);
    return () => window.removeEventListener("anedikit:native-drop", onNativeDrop);
  }, [addImageFiles, isRunning]);

  const basenameCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of imageQueue) {
      counts.set(item.fileName, (counts.get(item.fileName) ?? 0) + 1);
    }
    return counts;
  }, [imageQueue]);

  const rawOutDir = outputDirByTool[toolId];
  const effectiveOutDir =
    rawOutDir !== undefined && rawOutDir.trim() !== ""
      ? rawOutDir.trim()
      : getSmartOutputDirForTool(toolId, settings.outputDir);

  const handleAddImages = async () => {
    const picked = await tauriApi.pickFiles("image");
    if (picked?.length) addImageFiles(picked);
  };

  const handleExecute = async () => {
    if (!canAcquireForegroundJob()) return;
    if (imageQueue.length === 0) return;

    const hasIncomplete = imageQueue.some((i) => i.status !== "done");
    const targets = hasIncomplete
      ? imageQueue.filter((i) => i.status !== "done")
      : imageQueue;

    const usedDests = new Set<string>();
    const planned = targets.map((item) => {
      const built = buildToolCommand(
        toolId,
        item.filePath,
        effectiveOutDir,
        settings,
        {
          ...params,
          "ai-replace-source": replaceSource,
        },
        { overwrite: replaceSource || !settings.promptOverwrite },
      );

      let dest = built.destination || "";
      if (!replaceSource && dest) {
        dest = disambiguateDestination(dest, usedDests);
      }
      const baseParams = { ...(built.params ?? {}) };
      if (dest) {
        if (toolId === "icon_generator") {
          baseParams.output_dir = dest;
        } else {
          baseParams.output_path = dest;
        }
      }

      return {
        item,
        task: built.task || toolId,
        dest,
        paramsObj: baseParams,
      };
    });

    const overwriteCheck = replaceSource
      ? {
          proceed: true,
          overwriteAllowed: true,
          existingPaths: new Set<string>(),
        }
      : await checkOverwriteBeforeRun(
          toolId === "icon_generator" ? [] : planned.map((p) => p.dest),
          settings.promptOverwrite,
          true,
        );
    if (!overwriteCheck.proceed) return;

    clearLogs();
    for (const entry of planned) {
      if (
        !replaceSource &&
        toolId !== "icon_generator" &&
        !overwriteCheck.overwriteAllowed &&
        entry.dest &&
        overwriteCheck.existingPaths.has(entry.dest.toLowerCase())
      ) {
        updateImageItem(entry.item.id, {
          status: "done",
          outputPath: entry.dest,
          error: undefined,
        });
        useJobStore
          .getState()
          .appendLog(`Skipped existing output: ${entry.dest}`);
        continue;
      }

      const jobId = createJobId();
      updateImageItem(entry.item.id, {
        status: "running",
        outputPath: undefined,
        error: undefined,
      });
      const started = startJob(toolId, entry.dest || null, jobId);
      if (!started) {
        updateImageItem(entry.item.id, {
          status: "error",
          error: "Another job is running",
        });
        break;
      }

      const finalParams = {
        ...entry.paramsObj,
        overwrite:
          replaceSource ||
          overwriteCheck.overwriteAllowed ||
          !settings.promptOverwrite,
      };

      try {
        await tauriApi.executeImageAi(
          entry.task,
          JSON.stringify(finalParams),
          jobId,
        );
        const finish = await waitForJobFinish(jobId);
        if (finish.cancelled) {
          updateImageItem(entry.item.id, {
            status: "error",
            error: "Cancelled",
          });
          break;
        }
        if (finish.success) {
          updateImageItem(entry.item.id, {
            status: "done",
            outputPath: finish.output_path ?? (entry.dest || undefined),
            error: undefined,
          });
        } else {
          updateImageItem(entry.item.id, {
            status: "error",
            error: finish.message,
          });
        }
      } catch (err) {
        const msg = String(err);
        cancelPendingJobWaiter(jobId, msg);
        updateImageItem(entry.item.id, {
          status: "error",
          error: msg,
        });
        useJobStore.getState().appendLog(`Error (${entry.item.fileName}): ${msg}`);
        useJobStore.getState().finishJob({
          job_id: jobId,
          success: false,
          exit_code: -1,
          message: msg,
        });
      }
    }
  };

  useJobExecutor({
    canExecute: imageQueue.length > 0,
    disabledReason: "Add at least one image to process",
    actionLabel: "Process Images",
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelJob().catch(() => {}),
  });

  const normalizedRestMethod =
    params["rest-method"] === "nlm"
      ? "nlmeans"
      : params["rest-method"] === "sharpen"
        ? "deblur_sharpen"
        : String(params["rest-method"] ?? "nlmeans");

  return (
    <div className="flex flex-col gap-3.5">
      <fieldset disabled={isRunning} className="contents">
        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Image Queue ({imageQueue.length})
            </span>
            <div className="flex items-center gap-1.5">
              {imageQueue.length > 0 && (
                <Button variant="ghost" size="sm" onClick={clearImageQueue}>
                  <RiDeleteBinLine data-icon="inline-start" />
                  Clear
                </Button>
              )}
              <Button size="sm" onClick={handleAddImages}>
                <RiAddLine data-icon="inline-start" />
                Add Images
              </Button>
            </div>
          </div>

          {imageQueue.length === 0 ? (
            <button
              type="button"
              onClick={handleAddImages}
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
                if (dropped.length) addImageFiles(dropped);
              }}
              className={cn(
                "flex flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed px-4 py-8 text-center transition-colors hover:border-primary/60 hover:bg-accent/30",
                dragging && "border-primary bg-primary/10",
              )}
            >
              <RiUploadCloud2Line className="size-7 text-muted-foreground" />
              <span className="text-xs font-medium">
                Drop images here, or click to add to queue
              </span>
              <span className="text-[11px] text-muted-foreground">
                Supports PNG, JPG, JPEG, WebP, BMP — processed 100% locally
              </span>
            </button>
          ) : (
            <ScrollArea className="max-h-36 rounded-md border">
              <div className="divide-y">
                {imageQueue.map((item) => {
                  const hasDup = (basenameCounts.get(item.fileName) ?? 0) > 1;
                  const canCompare =
                    Boolean(item.outputPath) && toolId !== "icon_generator";
                  return (
                    <div
                      key={item.id}
                      title={item.error ? `${item.filePath} — ${item.error}` : item.filePath}
                      className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-medium">{item.fileName}</div>
                        {hasDup && (
                          <div className="truncate font-mono text-[10px] text-muted-foreground">
                            {item.filePath}
                          </div>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {canCompare && (
                          <Button
                            variant="ghost"
                            size="xs"
                            onClick={() =>
                              setComparePair({
                                before: item.filePath,
                                after: item.outputPath!,
                              })
                            }
                            title="Compare before/after"
                          >
                            <RiContrast2Line data-icon="inline-start" />
                            Compare
                          </Button>
                        )}
                        <Badge variant="outline">{item.status}</Badge>
                        <Button
                          variant="ghost"
                          size="icon-xs"
                          aria-label={`Remove ${item.fileName}`}
                          title={`Remove ${item.fileName}`}
                          onClick={() => removeImageFile(item.id)}
                        >
                          <RiCloseLine />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </ScrollArea>
          )}
        </section>

        <Separator />

        <section className="flex flex-col gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Image Processing Options
          </span>
          <FieldGroup className="flex flex-col gap-3">
            <div
              className={cn(
                "grid grid-cols-1 gap-3",
                toolId !== "icon_generator" &&
                  toolId !== "metadata_cleaner" &&
                  "sm:grid-cols-2",
              )}
            >
              {toolId === "bg_remover" && (
                <>
                  <SelectField
                    id="bg-model"
                    label="Segmentation Model"
                    value={String(params["bg-model"] ?? "u2net")}
                    onValueChange={(v) => setToolParam(toolId, "bg-model", v)}
                    options={[
                      { value: "u2net", label: "U2-Net (General)" },
                      { value: "isnet-general-use", label: "ISNet (High Detail)" },
                      { value: "u2net_human_seg", label: "Human Portrait" },
                    ]}
                  />
                  <SelectField
                    id="bg-output-mode"
                    label="Background Mode"
                    value={String(params["bg-output-mode"] ?? "transparent")}
                    onValueChange={(v) => setToolParam(toolId, "bg-output-mode", v)}
                    options={[
                      { value: "transparent", label: "Transparent PNG" },
                      { value: "solid", label: "Solid Color" },
                      { value: "blur", label: "Blurred Background" },
                    ]}
                  />
                </>
              )}

              {toolId === "ai_upscaler" && (
                <>
                  <SelectField
                    id="upscale-factor"
                    label="Scale Factor"
                    value={String(params["upscale-factor"] ?? "2")}
                    onValueChange={(v) => setToolParam(toolId, "upscale-factor", v)}
                    options={[
                      { value: "2", label: "2x Upscale" },
                      { value: "3", label: "3x Upscale" },
                      { value: "4", label: "4x Upscale" },
                    ]}
                  />
                  <SelectField
                    id="upscale-model"
                    label="Resampling Mode"
                    value={String(params["upscale-model"] ?? "lanczos")}
                    onValueChange={(v) => setToolParam(toolId, "upscale-model", v)}
                    options={[
                      { value: "lanczos", label: "Perceptual Lanczos + Sharpen" },
                      { value: "clarity_hdr", label: "HDR Clarity (CLAHE + Lanczos)" },
                      { value: "realesrgan", label: "Detail Sharpen (Lanczos)" },
                    ]}
                  />
                </>
              )}

              {toolId === "vectorizer" && (
                <>
                  <SelectField
                    id="vec-mode"
                    label="Trace Mode"
                    value={String(params["vec-mode"] ?? "color")}
                    onValueChange={(v) => setToolParam(toolId, "vec-mode", v)}
                    options={[
                      { value: "color", label: "Multi-Color SVG" },
                      { value: "mono", label: "Monochrome Silhouette" },
                    ]}
                  />
                  <SliderField
                    id="vec-colors"
                    label="Color Palette Count"
                    value={Number(params["vec-colors"] ?? 8)}
                    min={2}
                    max={32}
                    onValueChange={(v) => setToolParam(toolId, "vec-colors", v)}
                  />
                </>
              )}

              {toolId === "restore_denoise" && (
                <>
                  <SelectField
                    id="rest-method"
                    label="Restoration Method"
                    value={normalizedRestMethod}
                    onValueChange={(v) => setToolParam(toolId, "rest-method", v)}
                    options={[
                      { value: "nlmeans", label: "Non-Local Means Denoise" },
                      { value: "bilateral", label: "Bilateral Edge-Preserving" },
                      { value: "deblur_sharpen", label: "Unsharp Mask Sharpen" },
                      { value: "clahe_enhance", label: "Contrast & Clarity (CLAHE)" },
                      { value: "guided_filter", label: "Edge-Preserving Smooth" },
                    ]}
                  />
                  <SliderField
                    id="rest-strength"
                    label="Strength"
                    value={Number(params["rest-strength"] ?? 50)}
                    min={10}
                    max={100}
                    unit="%"
                    onValueChange={(v) => setToolParam(toolId, "rest-strength", v)}
                  />
                </>
              )}

              {toolId === "icon_generator" && (
                <SelectField
                  id="icon-fit-mode"
                  label="Icon Fit Mode"
                  value={String(params["icon-fit-mode"] ?? "contain")}
                  onValueChange={(v) => setToolParam(toolId, "icon-fit-mode", v)}
                  options={[
                    { value: "contain", label: "Contain (Preserve Aspect)" },
                    { value: "cover", label: "Cover (Crop to Square)" },
                  ]}
                />
              )}

              {toolId === "metadata_cleaner" && (
                <SelectField
                  id="meta-action"
                  label="Privacy Action"
                  value={String(params["meta-action"] ?? "strip_all")}
                  onValueChange={(v) => setToolParam(toolId, "meta-action", v)}
                  options={[
                    { value: "strip_all", label: "Strip All EXIF, GPS & Camera Tags" },
                    { value: "strip_gps", label: "Strip GPS Location Only" },
                  ]}
                />
              )}
            </div>

            <SwitchField
              id="ai-replace-source"
              label="Replace Source Files"
              description="Overwrite original images instead of writing to the output folder."
              checked={replaceSource}
              onCheckedChange={setReplaceSource}
            />
          </FieldGroup>
        </section>
      </fieldset>

      {!replaceSource && (
        <>
          <Separator />
          <OutputTargetCard />
        </>
      )}
      <LogDrawer />
      {comparePair && (
        <ComparisonModal
          open={true}
          onOpenChange={(o) => {
            if (!o) setComparePair(null);
          }}
          beforePath={comparePair.before}
          afterPath={comparePair.after}
        />
      )}
    </div>
  );
}

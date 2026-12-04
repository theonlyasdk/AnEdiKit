import { useMemo, useState } from "react";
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

const IMAGE_TASK_MAP: Record<string, string> = {
  bg_remover: "bg_remove",
  ai_upscaler: "upscale",
  vectorizer: "vectorize",
  restore_denoise: "restore",
  icon_generator: "icon_gen",
  metadata_cleaner: "metadata",
};

export function ImageAiToolView({ toolId }: ImageAiToolViewProps) {
  const imageQueue = useMediaStore((s) => s.imageQueue);
  const addImageFiles = useMediaStore((s) => s.addImageFiles);
  const removeImageFile = useMediaStore((s) => s.removeImageFile);
  const clearImageQueue = useMediaStore((s) => s.clearImageQueue);
  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const settings = useSettingsStore((s) => s.settings);
  const paramsByTool = useToolParamsStore((s) => s.paramsByTool);
  const getToolParams = useToolParamsStore((s) => s.getToolParams);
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
      "upscale-model": "realesrgan",
      "vec-mode": "color",
      "vec-colors": 8,
      "rest-method": "nlm",
      "rest-strength": 50,
      "icon-fit-mode": "contain",
      "meta-action": "strip_all",
    }),
    [],
  );

  const params = useMemo(
    () => getToolParams(toolId, defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [toolId, defaults, paramsByTool],
  );

  const handleAddImages = async () => {
    const picked = await tauriApi.pickFiles("image");
    if (picked?.length) addImageFiles(picked);
  };

  const handleExecute = async () => {
    if (imageQueue.length === 0) return;
    clearLogs();
    startJob(toolId);
    const task = IMAGE_TASK_MAP[toolId] || toolId;
    const payload = {
      files: imageQueue.map((i) => i.filePath),
      output_dir:
        outputDirByTool[toolId] ||
        getSmartOutputDirForTool(toolId, settings.outputDir),
      replace_source: replaceSource,
      params,
    };
    try {
      await tauriApi.executeImageAi(task, JSON.stringify(payload));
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
    canExecute: imageQueue.length > 0,
    disabledReason: "Add at least one image to process",
    actionLabel: "Process Images",
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelJob().catch(() => {}),
  });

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
                {imageQueue.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate">{item.fileName}</span>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.outputPath && (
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
                        onClick={() => removeImageFile(item.id)}
                      >
                        <RiCloseLine />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </section>

        <Separator />

        <section className="flex flex-col gap-3">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Neural & Image Options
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
                    label="Model"
                    value={String(params["upscale-model"] ?? "realesrgan")}
                    onValueChange={(v) => setToolParam(toolId, "upscale-model", v)}
                    options={[
                      { value: "realesrgan", label: "Real-ESRGAN" },
                      { value: "lanczos", label: "Lanczos + Sharpen (Fast)" },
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
                    value={String(params["rest-method"] ?? "nlm")}
                    onValueChange={(v) => setToolParam(toolId, "rest-method", v)}
                    options={[
                      { value: "nlm", label: "Non-Local Means Denoise" },
                      { value: "bilateral", label: "Bilateral Edge-Preserving" },
                      { value: "sharpen", label: "Unsharp Mask Sharpen" },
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

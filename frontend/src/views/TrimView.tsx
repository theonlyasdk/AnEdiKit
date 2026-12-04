import { useEffect, useMemo, useRef, useState } from "react";
import { FieldGroup } from "@/components/ui/field";
import { InputField, SelectField } from "@/components/ui/FormControls";
import { Separator } from "@/components/ui/separator";
import { CommandPreviewBar } from "@/components/workspace/CommandPreviewBar";
import { LogDrawer } from "@/components/workspace/LogDrawer";
import { MediaInputCard } from "@/components/workspace/MediaInputCard";
import { OutputTargetCard } from "@/components/workspace/OutputTargetCard";
import { useJobExecutor } from "@/hooks/useJobExecutor";
import { buildToolCommand } from "@/lib/commandAdapter";
import { getSmartOutputDirForTool } from "@/lib/smartOutputDir";
import { tauriApi } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { useToolParamsStore } from "@/stores/useToolParamsStore";
import { generateSyntheticWaveform } from "@core/waveform.js";

export function TrimView() {
  const inputFile = useMediaStore((s) => s.inputFile);
  const mediaInfo = useMediaStore((s) => s.mediaInfo);
  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const settings = useSettingsStore((s) => s.settings);
  const paramsByTool = useToolParamsStore((s) => s.paramsByTool);
  const getToolParams = useToolParamsStore((s) => s.getToolParams);
  const setToolParam = useToolParamsStore((s) => s.setToolParam);
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [peaks, setPeaks] = useState<number[]>([]);

  const defaults = useMemo(
    () => ({
      "trim-start": "00:00:00",
      "trim-end": mediaInfo?.duration_string || "00:00:30",
      "trim-mode": "copy",
    }),
    [mediaInfo?.duration_string],
  );

  const params = useMemo(
    () => getToolParams("trim", defaults),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [defaults, paramsByTool],
  );

  useEffect(() => {
    if (!inputFile) {
      setPeaks([]);
      return;
    }
    let cancelled = false;
    tauriApi
      .extractAudioPeaks(inputFile, 120)
      .then((res) => {
        if (!cancelled) setPeaks(res);
      })
      .catch(() => {
        if (!cancelled) setPeaks(generateSyntheticWaveform(inputFile, 120));
      });
    return () => {
      cancelled = true;
    };
  }, [inputFile]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);
    if (peaks.length === 0) return;

    const barW = width / peaks.length;
    ctx.fillStyle = "currentColor";
    peaks.forEach((p, idx) => {
      const h = Math.max(2, p * (height - 8));
      ctx.fillRect(idx * barW, (height - h) / 2, Math.max(1, barW - 1), h);
    });
  }, [peaks]);

  const effectiveOutDir =
    outputDirByTool["trim"] || getSmartOutputDirForTool("trim", settings.outputDir);
  const built = useMemo(
    () => buildToolCommand("trim", inputFile, effectiveOutDir, settings, params),
    [inputFile, effectiveOutDir, settings, params],
  );

  const handleExecute = async () => {
    if (!inputFile) return;
    clearLogs();
    startJob("trim", built.destination ?? null);
    try {
      await tauriApi.executeFfmpeg(built.args, mediaInfo?.duration_seconds);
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
    canExecute: Boolean(inputFile),
    disabledReason: "Select a media file to trim",
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelFfmpeg().catch(() => {}),
  });

  const handleWaveformClick = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!mediaInfo?.duration_seconds || isRunning) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const secs = Math.round(ratio * mediaInfo.duration_seconds);
    const hh = String(Math.floor(secs / 3600)).padStart(2, "0");
    const mm = String(Math.floor((secs % 3600) / 60)).padStart(2, "0");
    const ss = String(secs % 60).padStart(2, "0");
    const formatted = `${hh}:${mm}:${ss}`;
    if (e.shiftKey) {
      setToolParam("trim", "trim-end", formatted);
    } else {
      setToolParam("trim", "trim-start", formatted);
    }
  };

  return (
    <div className="flex flex-col gap-3.5">
      <MediaInputCard allowBatch={false} />
      <Separator />

      <fieldset disabled={isRunning} className="contents">
        <section className="flex flex-col gap-2.5">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Waveform & Range
          </span>
          <div
            onClick={handleWaveformClick}
            title="Click to set Start (In) · Shift+Click to set End (Out)"
            className="relative cursor-crosshair rounded-md border bg-muted/30 p-2 text-primary"
          >
            <canvas ref={canvasRef} width={720} height={56} className="h-14 w-full" />
            {peaks.length === 0 && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                Select a media file to render audio waveform
              </div>
            )}
          </div>

          <FieldGroup className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <InputField
              id="trim-start"
              label="Start Time"
              value={String(params["trim-start"] ?? "00:00:00")}
              onChange={(v) => setToolParam("trim", "trim-start", v)}
              placeholder="00:00:00"
            />
            <InputField
              id="trim-end"
              label="End Time"
              value={String(params["trim-end"] ?? "00:00:30")}
              onChange={(v) => setToolParam("trim", "trim-end", v)}
              placeholder="00:00:30"
            />
            <SelectField
              id="trim-mode"
              label="Cut Mode"
              value={String(params["trim-mode"] ?? "copy")}
              onValueChange={(v) => setToolParam("trim", "trim-mode", v)}
              options={[
                { value: "copy", label: "Stream Copy (Instant, Lossless)" },
                { value: "reencode", label: "Re-Encode (Frame-Accurate)" },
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

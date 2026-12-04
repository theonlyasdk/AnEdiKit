import { useEffect, useMemo, useState } from "react";
import { FieldGroup } from "@/components/ui/field";
import { InputField } from "@/components/ui/FormControls";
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

const TAG_FIELDS = [
  { id: "tag-title", label: "Title" },
  { id: "tag-artist", label: "Artist" },
  { id: "tag-album", label: "Album" },
  { id: "tag-album-artist", label: "Album Artist" },
  { id: "tag-genre", label: "Genre" },
  { id: "tag-year", label: "Year" },
  { id: "tag-track", label: "Track #" },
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
  const [coverUrl, setCoverUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!inputFile) {
      setCoverUrl(null);
      return;
    }
    let cancelled = false;
    tauriApi
      .getAudioMetadata(inputFile)
      .then((meta) => {
        if (cancelled) return;
        setCoverUrl(meta.cover_data_url ?? null);
        setToolParams("audio_tags", {
          "tag-title": meta.title || "",
          "tag-artist": meta.artist || "",
          "tag-album": meta.album || "",
          "tag-album-artist": meta.album_artist || "",
          "tag-genre": meta.genre || "",
          "tag-year": meta.year || "",
          "tag-track": meta.track || "",
          "tag-disc": meta.disc || "",
          "tag-composer": meta.composer || "",
          "tag-comment": meta.comment || "",
        });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [inputFile, setToolParams]);

  const params = useMemo(
    () => getToolParams("audio_tags", {}),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [paramsByTool],
  );

  const effectiveOutDir =
    outputDirByTool["audio_tags"] ||
    getSmartOutputDirForTool("audio_tags", settings.outputDir);
  const built = useMemo(
    () => buildToolCommand("audio_tags", inputFile, effectiveOutDir, settings, params),
    [inputFile, effectiveOutDir, settings, params],
  );

  const handleExecute = async () => {
    if (!inputFile) return;
    clearLogs();
    startJob("audio_tags", built.destination ?? null);
    try {
      await tauriApi.executeFfmpeg(built.args);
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
    disabledReason: "Select an audio file to edit tags",
    actionLabel: "Save Tags",
    onExecute: handleExecute,
    onCancel: () => tauriApi.cancelFfmpeg().catch(() => {}),
  });

  return (
    <div className="flex flex-col gap-3.5">
      <MediaInputCard filterMode="audio" allowBatch={false} />
      <Separator />

      <fieldset disabled={isRunning} className="contents">
        <section className="flex flex-col gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            ID3 Metadata & Cover Art
          </span>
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

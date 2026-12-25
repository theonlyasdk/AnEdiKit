import { memo } from "react";
import { RiFolderLine, RiFolderOpenLine, RiRestartLine } from "@remixicon/react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getSmartOutputDirForTool } from "@/lib/smartOutputDir";
import { tauriApi } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useNavigationStore } from "@/stores/useNavigationStore";
import { useSettingsStore } from "@/stores/useSettingsStore";

export const OutputTargetCard = memo(function OutputTargetCard() {
  const activeTool = useNavigationStore((s) => s.activeTool);
  const outputDirByTool = useMediaStore((s) => s.outputDirByTool);
  const setOutputDir = useMediaStore((s) => s.setOutputDir);
  const defaultDir = useSettingsStore((s) => s.settings.outputDir);
  const isRunning = useJobStore((s) => s.isRunning);

  const smartDefault = getSmartOutputDirForTool(activeTool, defaultDir);
  const hasExplicit = Object.prototype.hasOwnProperty.call(outputDirByTool, activeTool);
  const draftDir = hasExplicit ? outputDirByTool[activeTool] : smartDefault;
  const browseSeed = draftDir.trim() || smartDefault;

  const handleBrowse = async () => {
    const picked = await tauriApi.pickFolder(browseSeed);
    if (picked) {
      setOutputDir(picked, activeTool);
    }
  };

  const handleOpenFolder = () => {
    if (!browseSeed) return;
    tauriApi.showInFolder(browseSeed).catch(() => {});
  };

  return (
    <section className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor="output-destination-input"
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Output Destination
        </label>
        {hasExplicit && draftDir !== smartDefault && (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            disabled={isRunning}
            onClick={() => setOutputDir(smartDefault, activeTool)}
            title={`Reset to ${smartDefault}`}
          >
            <RiRestartLine data-icon="inline-start" />
            Default
          </Button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Input
          id="output-destination-input"
          value={draftDir}
          disabled={isRunning}
          onChange={(e) => setOutputDir(e.target.value, activeTool)}
          placeholder={smartDefault}
          className="text-xs"
        />
        <Button
          type="button"
          variant="outline"
          size="default"
          disabled={isRunning}
          onClick={handleBrowse}
        >
          <RiFolderLine data-icon="inline-start" />
          Browse
        </Button>
        <Button
          type="button"
          variant="outline"
          size="icon"
          disabled={!browseSeed}
          onClick={handleOpenFolder}
          title={`Open folder (${browseSeed})`}
          aria-label="Open output folder"
        >
          <RiFolderOpenLine className="size-4" />
        </Button>
      </div>
      {!draftDir.trim() && (
        <span className="text-[11px] text-muted-foreground">
          Empty — exports will use {smartDefault}
        </span>
      )}
    </section>
  );
});

import { memo } from "react";
import { RiFolderLine } from "@remixicon/react";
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

  const effectiveDir =
    outputDirByTool[activeTool] ||
    getSmartOutputDirForTool(activeTool, defaultDir);

  const handleBrowse = async () => {
    const picked = await tauriApi.pickFolder(effectiveDir);
    if (picked) {
      setOutputDir(picked, activeTool);
    }
  };

  return (
    <section className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Output Destination
      </span>
      <div className="flex items-center gap-2">
        <Input
          value={effectiveDir}
          disabled={isRunning}
          onChange={(e) => setOutputDir(e.target.value, activeTool)}
          placeholder="Output folder..."
          className="text-xs"
        />
        <Button
          variant="outline"
          size="default"
          disabled={isRunning}
          onClick={handleBrowse}
        >
          <RiFolderLine data-icon="inline-start" />
          Browse
        </Button>
      </div>
    </section>
  );
});

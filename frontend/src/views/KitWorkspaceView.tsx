import { useState } from "react";
import { RiAddLine, RiDeleteBinLine, RiFolderOpenLine, RiPlayFill } from "@remixicon/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { InputField } from "@/components/ui/FormControls";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { LogDrawer } from "@/components/workspace/LogDrawer";
import { buildToolCommand } from "@/lib/commandAdapter";
import {
  canAcquireForegroundJob,
  cancelPendingJobWaiter,
  createJobId,
  waitForJobFinish,
} from "@/lib/jobRunner";
import { tauriApi } from "@/lib/tauri";
import { useJobStore } from "@/stores/useJobStore";
import { useMediaStore } from "@/stores/useMediaStore";
import { useSettingsStore } from "@/stores/useSettingsStore";
import { STORAGE_KEYS } from "@core/storage.js";

interface UserKit {
  id: string;
  name: string;
  description?: string;
  script?: string;
  inputPath?: string;
}

interface KitStep {
  tool: string;
  input?: string;
  outputDir?: string;
  params?: Record<string, string | number | boolean>;
}

interface KitWorkspaceViewProps {
  kitId: string;
}

const DEFAULT_KIT_WORKFLOW = JSON.stringify(
  {
    steps: [
      {
        tool: "convert",
        params: {
          "cvt-container": "mp4",
          "cvt-vcodec": "libx264",
          "cvt-preset": "medium",
          "cvt-crf": 23,
        },
      },
    ],
  },
  null,
  2,
);

function loadKits(): UserKit[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEYS.USER_KITS);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveKits(kits: UserKit[]) {
  try {
    localStorage.setItem(STORAGE_KEYS.USER_KITS, JSON.stringify(kits));
  } catch {
    // ignore
  }
}

/**
 * Evaluates simple legacy `return "..."` / literal kit snippets without
 * invoking `eval` or `new Function` (forbidden by packaged Tauri CSP).
 */
function runSafeLegacySnippet(source: string): string | null {
  const trimmed = source.trim();
  const returnMatch = trimmed.match(/^return\s+(['"`])([\s\S]*)\1\s*;?$/);
  if (returnMatch) return returnMatch[2];
  if (/^\d+(\.\d+)?\s*;?$/.test(trimmed)) return trimmed.replace(/;$/, "");
  return null;
}

function parseKitSteps(source: string): KitStep[] | null {
  try {
    const parsed = JSON.parse(source) as
      | KitStep
      | { steps?: KitStep[]; tool?: string; params?: Record<string, string | number | boolean> };
    if (Array.isArray((parsed as { steps?: KitStep[] }).steps)) {
      const steps = (parsed as { steps: KitStep[] }).steps;
      return steps.filter((s) => typeof s?.tool === "string" && s.tool.trim() !== "");
    }
    if (typeof (parsed as KitStep).tool === "string" && (parsed as KitStep).tool.trim()) {
      return [parsed as KitStep];
    }
    return null;
  } catch {
    return null;
  }
}

export function KitWorkspaceView({ kitId }: KitWorkspaceViewProps) {
  const [kits, setKits] = useState<UserKit[]>(() => loadKits());
  const [selectedId, setSelectedId] = useState<string>(
    () => kits.find((k) => k.id === kitId)?.id ?? kits[0]?.id ?? "",
  );
  const [outputLog, setOutputLog] = useState<string>("");
  const isRunning = useJobStore((s) => s.isRunning);
  const startJob = useJobStore((s) => s.startJob);
  const clearLogs = useJobStore((s) => s.clearLogs);
  const globalInputFile = useMediaStore((s) => s.inputFile);
  const settings = useSettingsStore((s) => s.settings);

  const activeKit = kits.find((k) => k.id === selectedId) ?? null;

  const updateActiveKit = (patch: Partial<UserKit>) => {
    if (!activeKit) return;
    const next = kits.map((k) => (k.id === activeKit.id ? { ...k, ...patch } : k));
    setKits(next);
    saveKits(next);
  };

  const handleCreate = () => {
    const newKit: UserKit = {
      id: `kit_${Date.now()}`,
      name: `Custom Kit ${kits.length + 1}`,
      description: "Declarative AnEdiKit workflow (CSP-safe JSON steps)",
      script: DEFAULT_KIT_WORKFLOW,
    };
    const next = [...kits, newKit];
    setKits(next);
    saveKits(next);
    setSelectedId(newKit.id);
    setOutputLog("");
  };

  const handleDelete = (id: string) => {
    const next = kits.filter((k) => k.id !== id);
    setKits(next);
    saveKits(next);
    if (selectedId === id) setSelectedId(next[0]?.id ?? "");
  };

  const handlePickInput = async () => {
    if (!activeKit) return;
    const picked = await tauriApi.pickFile("all");
    if (picked) updateActiveKit({ inputPath: picked });
  };

  const handleRun = async () => {
    if (!activeKit?.script) return;
    const raw = activeKit.script.trim();

    const legacyResult = runSafeLegacySnippet(raw);
    if (legacyResult !== null) {
      setOutputLog(legacyResult);
      return;
    }

    const steps = parseKitSteps(raw);
    if (!steps || steps.length === 0) {
      setOutputLog(
        'Error: Scripts must be declarative workflow JSON (e.g. { "steps": [{ "tool": "convert", "params": {} }] }). Arbitrary eval/Function execution is disabled under CSP.',
      );
      return;
    }

    if (!canAcquireForegroundJob()) return;
    clearLogs();
    setOutputLog(`Running ${steps.length} workflow step(s)...`);

    let currentInput = activeKit.inputPath || globalInputFile;
    const ffmpegBin =
      settings.ffmpegBin !== "ffmpeg (System PATH)" ? settings.ffmpegBin : undefined;

    for (let idx = 0; idx < steps.length; idx++) {
      const step = steps[idx];
      const stepInput = step.input || currentInput;
      if (!stepInput) {
        setOutputLog(`Error: Step ${idx + 1} ("${step.tool}") requires an input file.`);
        return;
      }
      const built = buildToolCommand(
        step.tool,
        stepInput,
        step.outputDir || settings.outputDir || "",
        settings,
        step.params ?? {},
      );
      if (built.validationError) {
        setOutputLog(`Error in step ${idx + 1}: ${built.validationError}`);
        return;
      }

      const jobId = createJobId();
      const started = startJob(step.tool, built.destination ?? null, jobId);
      if (!started) {
        setOutputLog("Error: Another job is already running.");
        return;
      }

      try {
        if (built.executable === "image_ai" && built.task && built.params) {
          await tauriApi.executeImageAi(
            built.task,
            JSON.stringify(built.params),
            jobId,
          );
        } else if (built.executable === "ytdlp") {
          await tauriApi.executeYtdlp(built.args, jobId);
        } else {
          await tauriApi.executeFfmpeg(
            built.args,
            built.duration ?? undefined,
            ffmpegBin,
            jobId,
          );
        }

        const finish = await waitForJobFinish(jobId);
        if (finish.cancelled) {
          setOutputLog(`Cancelled at step ${idx + 1} (${step.tool}).`);
          return;
        }
        if (!finish.success) {
          setOutputLog(`Step ${idx + 1} (${step.tool}) failed: ${finish.message}`);
          return;
        }
        currentInput = finish.output_path ?? built.destination ?? currentInput;
      } catch (err) {
        const msg = String(err);
        cancelPendingJobWaiter(jobId, msg);
        useJobStore.getState().finishJob({
          job_id: jobId,
          success: false,
          exit_code: -1,
          message: msg,
        });
        setOutputLog(`Error in step ${idx + 1}: ${msg}`);
        return;
      }
    }

    setOutputLog(
      currentInput
        ? `Workflow finished (${steps.length} step(s)). Output: ${currentInput}`
        : `Workflow finished (${steps.length} step(s)).`,
    );
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Saved User Kits
          </span>
          <Badge variant="secondary">{kits.length}</Badge>
        </div>
        <Button size="sm" onClick={handleCreate} disabled={isRunning}>
          <RiAddLine data-icon="inline-start" />
          New Kit
        </Button>
      </div>

      {kits.length > 0 && (
        <div className="divide-y rounded-md border">
          {kits.map((k) => (
            <div
              key={k.id}
              className="flex items-center justify-between gap-2 px-3 py-1.5 text-xs"
            >
              <button
                type="button"
                onClick={() => setSelectedId(k.id)}
                className="flex min-w-0 flex-1 items-center gap-2 text-left font-medium hover:text-primary"
              >
                <span className="truncate">{k.name}</span>
                {k.id === selectedId && <Badge variant="outline">Active</Badge>}
              </button>
              <Button
                variant="ghost"
                size="icon-xs"
                aria-label={`Delete ${k.name}`}
                onClick={() => handleDelete(k.id)}
                disabled={isRunning}
                title="Delete kit"
              >
                <RiDeleteBinLine />
              </Button>
            </div>
          ))}
        </div>
      )}

      {activeKit && (
        <>
          <Separator />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <InputField
              id="kit-name"
              label="Kit Name"
              value={activeKit.name}
              onChange={(v) => updateActiveKit({ name: v })}
            />
            <InputField
              id="kit-desc"
              label="Description"
              value={activeKit.description ?? ""}
              onChange={(v) => updateActiveKit({ description: v })}
            />
          </div>

          <div className="flex items-end gap-2">
            <div className="min-w-0 flex-1">
              <InputField
                id="kit-input"
                label="Workflow Input File"
                value={activeKit.inputPath ?? globalInputFile ?? ""}
                onChange={(v) => updateActiveKit({ inputPath: v })}
                placeholder="Optional: choose an input file for workflow steps"
              />
            </div>
            <Button variant="outline" size="sm" onClick={handlePickInput} disabled={isRunning}>
              <RiFolderOpenLine data-icon="inline-start" />
              Browse
            </Button>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Workflow JSON
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => updateActiveKit({ script: DEFAULT_KIT_WORKFLOW })}
                  disabled={isRunning}
                >
                  Reset Template
                </Button>
                <Button size="sm" onClick={handleRun} disabled={isRunning}>
                  <RiPlayFill data-icon="inline-start" />
                  Run Workflow
                </Button>
              </div>
            </div>
            <Textarea
              rows={8}
              aria-label="Workflow JSON"
              value={activeKit.script ?? ""}
              onChange={(e) => updateActiveKit({ script: e.target.value })}
              className="font-mono text-xs"
            />
          </div>

          {outputLog && (
            <div className="rounded-md border bg-muted/30 p-2.5 font-mono text-xs">
              {outputLog}
            </div>
          )}
          <LogDrawer />
        </>
      )}
    </div>
  );
}

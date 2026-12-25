import { buildCommandForTool } from "@core/commands.js";
import type { ToolParamValues } from "@/stores/useToolParamsStore";
import type { AppSettings } from "@/stores/useSettingsStore";
import type { MediaInfo } from "@/types/tauri";

export interface BuiltCommand {
  executable: string;
  args: string[];
  task?: string;
  params?: Record<string, unknown>;
  destination?: string;
  fullString: string;
  duration?: number | null;
  validationError?: string | null;
  estimate?: {
    targetMb?: number;
    videoBitrateK?: number;
    audioBitrateK?: number;
    hasKnownDuration?: boolean;
    hasKnownSize?: boolean;
  };
}

/**
 * Invokes the pure command builder for `toolId` using explicit typed options,
 * destination directory, and probed media metadata without touching the DOM.
 */
export function buildToolCommand(
  toolId: string,
  inputFile: string,
  outputDir: string,
  settings: AppSettings,
  params: ToolParamValues,
  extraParams: Record<string, unknown> & {
    mediaInfo?: MediaInfo | null;
    overwrite?: boolean;
  } = {},
): BuiltCommand {
  const cleanDir = outputDir?.trim() || "";
  const effectiveSettings: Record<string, unknown> = {
    ...(settings as unknown as Record<string, unknown>),
    ...(cleanDir ? { customOutputDir: cleanDir, imageOutputDir: cleanDir } : {}),
  };

  const overwrite =
    extraParams.overwrite !== undefined
      ? extraParams.overwrite
      : !settings.promptOverwrite;

  const res = buildCommandForTool(
    toolId,
    inputFile,
    cleanDir,
    effectiveSettings,
    {
      ...extraParams,
      options: params,
      overwrite,
    },
  ) as unknown as BuiltCommand | null;

  return {
    executable: res?.executable || "ffmpeg",
    args: Array.isArray(res?.args) ? res.args : [],
    task: res?.task,
    params: res?.params,
    destination: res?.destination,
    fullString: res?.fullString || "",
    duration: res?.duration ?? null,
    validationError: res?.validationError ?? null,
    estimate: res?.estimate,
  };
}

/**
 * Replaces `-n` with `-y` when the user explicitly confirms overwriting an
 * existing destination file, or ensures `-n` is present otherwise.
 */
export function applyOverwriteFlag(args: string[], allowOverwrite: boolean): string[] {
  const flag = allowOverwrite ? "-y" : "-n";
  if (args.length > 0 && (args[0] === "-y" || args[0] === "-n")) {
    return [flag, ...args.slice(1)];
  }
  return [flag, ...args];
}

/**
 * Generates a non-colliding sibling file path when multiple batch items
 * resolve to the same destination path.
 */
export function disambiguateDestination(
  desiredPath: string,
  usedPaths: Set<string>,
): string {
  const norm = (p: string) => p.toLowerCase();
  if (!usedPaths.has(norm(desiredPath))) {
    usedPaths.add(norm(desiredPath));
    return desiredPath;
  }
  const lastSlash = Math.max(desiredPath.lastIndexOf("\\"), desiredPath.lastIndexOf("/"));
  const dir = lastSlash >= 0 ? desiredPath.slice(0, lastSlash + 1) : "";
  const file = lastSlash >= 0 ? desiredPath.slice(lastSlash + 1) : desiredPath;
  const dot = file.lastIndexOf(".");
  const stem = dot > 0 ? file.slice(0, dot) : file;
  const ext = dot > 0 ? file.slice(dot) : "";
  let n = 2;
  while (usedPaths.has(norm(`${dir}${stem}_${n}${ext}`))) {
    n += 1;
  }
  const unique = `${dir}${stem}_${n}${ext}`;
  usedPaths.add(norm(unique));
  return unique;
}

export function replaceDestinationArg(args: string[], nextDest: string): string[] {
  if (args.length === 0) return args;
  return [...args.slice(0, -1), nextDest];
}

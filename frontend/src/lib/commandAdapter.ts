import { buildCommandForTool } from "@core/commands.js";
import type { ToolParamValues } from "@/stores/useToolParamsStore";
import type { AppSettings } from "@/stores/useSettingsStore";

export interface BuiltCommand {
  executable: string;
  args: string[];
  destination?: string;
  fullString: string;
  duration?: number | null;
}

/**
 * Invokes the pure command builder for `toolId` while supplying React-managed
 * `params` for any `document.getElementById(id)` lookups inside the legacy
 * builder modules, without mutating the real DOM.
 */
export function buildToolCommand(
  toolId: string,
  inputFile: string,
  outputDir: string,
  settings: AppSettings,
  params: ToolParamValues,
  extraParams: Record<string, unknown> = {},
): BuiltCommand {
  const origGetById = document.getElementById.bind(document);

  document.getElementById = ((id: string) => {
    if (Object.prototype.hasOwnProperty.call(params, id)) {
      const val = params[id];
      return {
        value: val === undefined || val === null ? "" : String(val),
        checked: Boolean(val),
      } as unknown as HTMLElement;
    }
    return origGetById(id);
  }) as typeof document.getElementById;

  try {
    const res = buildCommandForTool(
      toolId,
      inputFile,
      outputDir,
      settings as unknown as Record<string, unknown>,
      extraParams,
    ) as unknown as BuiltCommand;

    return {
      executable: res?.executable || "ffmpeg",
      args: Array.isArray(res?.args) ? res.args : [],
      destination: res?.destination,
      fullString: res?.fullString || "",
      duration: res?.duration ?? null,
    };
  } finally {
    document.getElementById = origGetById;
  }
}

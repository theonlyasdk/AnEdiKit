import { create } from "zustand";
import { tauriApi } from "@/lib/tauri";
import {
  fetchLatestToolVersions,
  getToolStatus,
  type ToolId,
} from "@/lib/toolVersions";
import type {
  ToolDownloadProgressPayload,
  ToolExtractProgressPayload,
} from "@/types/tauri";

export type UpdatePhase = "downloading" | "extracting" | "updating";

export interface ToolProgressState {
  pct: number;
  phase: UpdatePhase;
  detail?: string;
}

const UPDATABLE_TOOL_IDS: ToolId[] = ["ffmpeg", "ytdlp", "deno"];

const TOOL_LABELS: Record<ToolId, string> = {
  ffmpeg: "FFmpeg",
  ffprobe: "FFprobe",
  ytdlp: "yt-dlp",
  deno: "Deno",
};

export function normalizeEventToolId(rawName: string): ToolId | null {
  const clean = rawName.trim().toLowerCase().replace(/[_-]/g, "");
  if (clean === "ffmpeg" || clean === "ffprobe") return "ffmpeg";
  if (clean === "ytdlp") return "ytdlp";
  if (clean === "deno") return "deno";
  return null;
}

export function getOutdatedToolIds(
  versions: Record<string, string>,
  latestVersions: Partial<Record<ToolId, string>>,
  loadingLocal: boolean,
  includeMissing: boolean,
): ToolId[] {
  const result: ToolId[] = [];
  for (const id of UPDATABLE_TOOL_IDS) {
    if (versions[`${id}_managed`] === "false") continue;
    const key = `${id}_installed`;
    const status = getToolStatus(versions[key], latestVersions[id], loadingLocal);
    if (status === "update_available" || (includeMissing && status === "missing")) {
      result.push(id);
    }
  }
  // If ffprobe is outdated/missing while ffmpeg itself was up-to-date, updating ffmpeg restores both
  if (!result.includes("ffmpeg") && versions.ffprobe_managed !== "false") {
    const ffprobeStatus = getToolStatus(
      versions.ffprobe_installed,
      latestVersions.ffprobe,
      loadingLocal,
    );
    if (
      ffprobeStatus === "update_available" ||
      (includeMissing && ffprobeStatus === "missing")
    ) {
      result.push("ffmpeg");
    }
  }
  return result;
}

interface ToolsState {
  versions: Record<string, string>;
  latestVersions: Partial<Record<ToolId, string>>;
  loadingLocal: boolean;
  checkingLatest: boolean;
  latestCheckFailed: boolean;
  updatingTool: ToolId | null;
  batchTotal: number;
  batchCompleted: number;
  deletingTool: ToolId | null;
  progressState: ToolProgressState | null;
  errorMsg: string | null;
  cancelRequested: boolean;

  clearError: () => void;
  loadVersions: (force?: boolean) => Promise<void>;
  updateSingleTool: (toolId: ToolId) => Promise<void>;
  updateAllTools: () => Promise<void>;
  updateBatch: (toolIds: ToolId[]) => Promise<void>;
  cancelUpdate: () => Promise<void>;
  deleteTool: (toolId: ToolId) => Promise<void>;
  runAutoUpdateCheck: () => Promise<void>;
  handleDownloadProgress: (payload: ToolDownloadProgressPayload) => void;
  handleExtractionProgress: (payload: ToolExtractProgressPayload) => void;
}

export const useToolsStore = create<ToolsState>((set, get) => ({
  versions: {},
  latestVersions: {},
  loadingLocal: false,
  checkingLatest: false,
  latestCheckFailed: false,
  updatingTool: null,
  batchTotal: 0,
  batchCompleted: 0,
  deletingTool: null,
  progressState: null,
  errorMsg: null,
  cancelRequested: false,

  clearError: () => set({ errorMsg: null }),

  loadVersions: async (force = false) => {
    set({
      loadingLocal: true,
      checkingLatest: true,
      latestCheckFailed: false,
      errorMsg: null,
    });

    const localPromise = tauriApi
      .checkToolVersions(force)
      .then((res) => {
        set({ versions: res });
      })
      .catch((err) => {
        set({ errorMsg: `Failed to check tool versions: ${String(err)}` });
      })
      .finally(() => {
        set({ loadingLocal: false });
      });

    const latestPromise = fetchLatestToolVersions(force)
      .then((res) => {
        set({
          latestVersions: res,
          latestCheckFailed: Object.keys(res).length === 0,
        });
      })
      .catch(() => {
        set({ latestCheckFailed: true });
      })
      .finally(() => {
        set({ checkingLatest: false });
      });

    await Promise.all([localPromise, latestPromise]);
  },

  updateSingleTool: async (toolId) => {
    await get().updateBatch([toolId]);
  },

  updateAllTools: async () => {
    const { versions, latestVersions, loadingLocal } = get();
    const targets = getOutdatedToolIds(
      versions,
      latestVersions,
      loadingLocal,
      true,
    );
    if (targets.length === 0) return;
    await get().updateBatch(targets);
  },

  updateBatch: async (toolIds) => {
    if (toolIds.length === 0) return;
    const { updatingTool, deletingTool } = get();
    if (updatingTool || deletingTool) return;

    set({
      batchTotal: toolIds.length,
      batchCompleted: 0,
      errorMsg: null,
      cancelRequested: false,
    });

    try {
      for (let i = 0; i < toolIds.length; i++) {
        if (get().cancelRequested) break;
        const toolId = toolIds[i];
        set({
          updatingTool: toolId,
          progressState: {
            pct: 0,
            phase: toolId === "ytdlp" ? "updating" : "downloading",
          },
        });

        try {
          await tauriApi.updateTool(toolId);
          set({ batchCompleted: i + 1 });
        } catch (err) {
          const msg = String(err);
          if (msg.toLowerCase().includes("cancelled") || get().cancelRequested) {
            break;
          }
          set({
            errorMsg: `Failed to update ${TOOL_LABELS[toolId]}: ${msg}`,
          });
          break;
        }
      }
    } finally {
      set({
        updatingTool: null,
        batchTotal: 0,
        batchCompleted: 0,
        progressState: null,
        cancelRequested: false,
      });
      await get().loadVersions(true);
    }
  },

  cancelUpdate: async () => {
    set({ cancelRequested: true });
    try {
      await tauriApi.cancelToolUpdate();
    } catch (err) {
      set({ errorMsg: `Failed to cancel update: ${String(err)}` });
    }
  },

  deleteTool: async (toolId) => {
    const { updatingTool, deletingTool } = get();
    if (updatingTool || deletingTool) return;
    set({ deletingTool: toolId, errorMsg: null });
    try {
      await tauriApi.deleteTool(toolId);
      await get().loadVersions(true);
    } catch (err) {
      set({ errorMsg: String(err) });
    } finally {
      set({ deletingTool: null });
    }
  },

  runAutoUpdateCheck: async () => {
    const { updatingTool, deletingTool } = get();
    if (updatingTool || deletingTool) return;
    await get().loadVersions(false);
    const { versions, latestVersions, loadingLocal, latestCheckFailed } = get();
    if (latestCheckFailed) return;
    const outdated = getOutdatedToolIds(
      versions,
      latestVersions,
      loadingLocal,
      false,
    );
    if (outdated.length > 0) {
      await get().updateBatch(outdated);
    }
  },

  handleDownloadProgress: (payload) => {
    const activeTool = get().updatingTool;
    if (!payload || !activeTool) return;
    const eventTool = normalizeEventToolId(payload.tool_name);
    if (eventTool && eventTool !== activeTool) return;

    const parts: string[] = [];
    if (payload.downloaded && payload.total) {
      parts.push(`${payload.downloaded} / ${payload.total}`);
    }
    if (payload.speed) {
      parts.push(
        payload.speed.endsWith("/s") ? payload.speed : `${payload.speed}/s`,
      );
    }
    if (payload.eta) {
      parts.push(`${payload.eta} left`);
    }

    set({
      progressState: {
        pct: Math.min(100, Math.max(0, Math.round(payload.pct))),
        phase: "downloading",
        detail: parts.length > 0 ? parts.join(" • ") : undefined,
      },
    });
  },

  handleExtractionProgress: (payload) => {
    const activeTool = get().updatingTool;
    if (!payload || !activeTool) return;
    const eventTool = normalizeEventToolId(payload.tool_name);
    if (eventTool && eventTool !== activeTool) return;

    const detail = payload.progress
      ? `${payload.step} (${payload.progress})`
      : payload.step;

    set((state) => ({
      progressState: {
        pct: activeTool === "ytdlp" ? (state.progressState?.pct ?? 50) : 100,
        phase: activeTool === "ytdlp" ? "updating" : "extracting",
        detail,
      },
    }));
  },
}));

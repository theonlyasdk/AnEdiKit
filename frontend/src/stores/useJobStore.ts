import { create } from "zustand";
import {
  clearPendingPlaylistResume,
  readPendingPlaylistResume,
  writePendingPlaylistResume,
  type PendingPlaylistResume,
} from "@/lib/playlistResume";
import {
  applyPlaylistLogLines,
  createPlaylistRunState,
  finalizePlaylistRun,
  preparePlaylistRetryRun,
  type PlaylistRunState,
} from "@/lib/playlistTracker";
import type { FinishPayload, ProgressPayload } from "@/types/tauri";

const MAX_LOG_LINES = 2000;
const MAX_HISTORY = 30;

export interface LogEntry {
  id: number;
  line: string;
  level: "info" | "warn" | "error";
}

export interface JobExecutor {
  canExecute: boolean;
  disabledReason?: string;
  actionLabel?: string;
  onExecute: () => void;
  onCancel: () => void;
}

export interface JobRecord {
  id: string;
  toolId: string;
  status: "running" | "done" | "error";
  startedAt: number;
  outputPath?: string | null;
  message?: string;
}

function classifyLine(line: string): LogEntry["level"] {
  const lower = line.toLowerCase();
  if (lower.includes("error") || lower.includes("failed") || lower.includes("fatal")) {
    return "error";
  }
  if (lower.includes("warn") || lower.includes("deprecated")) {
    return "warn";
  }
  return "info";
}

export interface PlaylistJobMeta {
  jobId: string;
  targetUrl: string;
  args: string[];
  destination: string;
  autoRetried: boolean;
}

interface JobState {
  isRunning: boolean;
  activeJobId: string | null;
  activeToolId: string | null;
  progress: ProgressPayload | null;
  lastFinish: FinishPayload | null;
  logs: LogEntry[];
  nextLogId: number;
  executor: JobExecutor | null;
  lastOutputPath: string | null;
  history: JobRecord[];
  playlistRun: PlaylistRunState | null;
  playlistJobMeta: PlaylistJobMeta | null;
  pendingPlaylistResume: PendingPlaylistResume | null;

  startJob: (toolId: string, outputPath?: string | null, explicitId?: string) => string | null;
  startPlaylistRun: (
    jobId: string,
    targetUrl: string,
    args: string[],
    destination: string,
    opts?: { unfiltered?: boolean; retry?: boolean; isAutoRetry?: boolean },
  ) => void;
  processPlaylistLogs: (lines: string[], jobId?: string | null) => string[];
  clearPlaylistRun: () => void;
  flushPlaylistResume: () => void;
  clearPendingResume: () => void;
  setProgress: (payload: ProgressPayload) => void;
  appendLog: (line: string) => void;
  appendLogs: (lines: string[]) => void;
  finishJob: (payload: FinishPayload) => void;
  clearLogs: () => void;
  clearHistory: () => void;
  setExecutor: (executor: JobExecutor | null) => void;
  setLastOutputPath: (path: string | null) => void;
}

export const useJobStore = create<JobState>((set, get) => ({
  isRunning: false,
  activeJobId: null,
  activeToolId: null,
  progress: null,
  lastFinish: null,
  logs: [],
  nextLogId: 1,
  executor: null,
  lastOutputPath: null,
  history: [],
  playlistRun: null,
  playlistJobMeta: null,
  pendingPlaylistResume: readPendingPlaylistResume(),

  startJob: (toolId, outputPath = null, explicitId) => {
    if (get().isRunning) return null;
    const id = explicitId || `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    set((state) => {
      const record: JobRecord = {
        id,
        toolId,
        status: "running",
        startedAt: Date.now(),
        outputPath,
      };
      return {
        isRunning: true,
        activeJobId: id,
        activeToolId: toolId,
        progress: null,
        lastFinish: null,
        lastOutputPath: outputPath ?? null,
        playlistRun: toolId === "ytdlp_playlist" ? state.playlistRun : null,
        playlistJobMeta: toolId === "ytdlp_playlist" ? state.playlistJobMeta : null,
        history: [record, ...state.history].slice(0, MAX_HISTORY),
      };
    });
    return id;
  },

  startPlaylistRun: (jobId, targetUrl, args, destination, opts = {}) =>
    set((state) => {
      const nextRun =
        opts.retry && state.playlistRun
          ? preparePlaylistRetryRun(
              state.playlistRun,
              jobId,
              Boolean(opts.isAutoRetry),
            )
          : createPlaylistRunState(jobId, targetUrl, opts.unfiltered ?? true);
      const baseArgs =
        opts.retry &&
        state.pendingPlaylistResume &&
        state.pendingPlaylistResume.targetUrl === targetUrl
          ? state.pendingPlaylistResume.args
          : args;
      const resume: PendingPlaylistResume = {
        targetUrl,
        args: baseArgs,
        destination,
        downloadedCount: nextRun.downloadedCount,
        skippedCount: nextRun.skippedCount,
        failedCount: nextRun.failedCount,
        totalExpected: nextRun.totalExpected,
        currentPosition: nextRun.currentPosition,
        currentItemTitle: state.progress?.current_item_title ?? null,
        updatedAt: Date.now(),
      };
      writePendingPlaylistResume(resume);
      return {
        playlistRun: nextRun,
        playlistJobMeta: {
          jobId,
          targetUrl,
          args,
          destination,
          autoRetried: Boolean(
            opts.isAutoRetry || (opts.retry && state.playlistJobMeta?.autoRetried),
          ),
        },
        pendingPlaylistResume: resume,
      };
    }),

  processPlaylistLogs: (lines, jobId) => {
    const cur = get().playlistRun;
    if (!cur || cur.finished) return lines;
    if (jobId && cur.jobId !== jobId) return lines;
    const { state: next, visibleLines } = applyPlaylistLogLines(cur, lines);
    const meta = get().playlistJobMeta;
    const prevResume = get().pendingPlaylistResume;
    const changedProgress =
      next.downloadedCount !== cur.downloadedCount ||
      next.skippedCount !== cur.skippedCount ||
      next.failedCount !== cur.failedCount ||
      next.currentPosition !== cur.currentPosition ||
      next.totalExpected !== cur.totalExpected;
    if (changedProgress && meta && meta.jobId === next.jobId) {
      const resume: PendingPlaylistResume = {
        targetUrl: meta.targetUrl,
        args:
          prevResume && prevResume.targetUrl === meta.targetUrl
            ? prevResume.args
            : meta.args,
        destination: meta.destination,
        downloadedCount: next.downloadedCount,
        skippedCount: next.skippedCount,
        failedCount: next.failedCount,
        totalExpected: next.totalExpected,
        currentPosition: next.currentPosition,
        currentItemTitle: get().progress?.current_item_title ?? prevResume?.currentItemTitle ?? null,
        updatedAt: Date.now(),
      };
      writePendingPlaylistResume(resume);
      set({ playlistRun: next, pendingPlaylistResume: resume });
    } else {
      set({ playlistRun: next });
    }
    return visibleLines;
  },

  clearPlaylistRun: () => set({ playlistRun: null, playlistJobMeta: null }),

  flushPlaylistResume: () => {
    const { playlistRun, playlistJobMeta, pendingPlaylistResume, progress } = get();
    if (!playlistJobMeta || !playlistRun) return;
    const resume: PendingPlaylistResume = {
      targetUrl: playlistJobMeta.targetUrl,
      args:
        pendingPlaylistResume &&
        pendingPlaylistResume.targetUrl === playlistJobMeta.targetUrl
          ? pendingPlaylistResume.args
          : playlistJobMeta.args,
      destination: playlistJobMeta.destination,
      downloadedCount: playlistRun.downloadedCount,
      skippedCount: playlistRun.skippedCount,
      failedCount: playlistRun.failedCount,
      totalExpected: playlistRun.totalExpected,
      currentPosition: playlistRun.currentPosition,
      currentItemTitle:
        progress?.current_item_title ?? pendingPlaylistResume?.currentItemTitle ?? null,
      updatedAt: Date.now(),
    };
    writePendingPlaylistResume(resume);
    set({ pendingPlaylistResume: resume });
  },

  clearPendingResume: () => {
    clearPendingPlaylistResume();
    set({ pendingPlaylistResume: null });
  },

  setProgress: (payload) =>
    set((state) => {
      if (payload.job_id && state.activeJobId && payload.job_id !== state.activeJobId) {
        return state;
      }
      return { progress: payload };
    }),

  appendLog: (line) => get().appendLogs([line]),

  appendLogs: (lines) =>
    set((state) => {
      if (lines.length === 0) return state;
      let nextId = state.nextLogId;
      const incoming: LogEntry[] = lines.map((line) => ({
        id: nextId++,
        line,
        level: classifyLine(line),
      }));
      const combined = [...state.logs, ...incoming];
      const trimmed =
        combined.length > MAX_LOG_LINES
          ? combined.slice(combined.length - MAX_LOG_LINES)
          : combined;
      return { logs: trimmed, nextLogId: nextId };
    }),

  finishJob: (payload) =>
    set((state) => {
      const targetId = payload.job_id || state.activeJobId;
      let matchedOutputPath: string | null | undefined = payload.output_path;
      let matched = false;
      const updatedHistory = state.history.map((rec) => {
        const isMatch = targetId ? rec.id === targetId : rec.status === "running";
        if (!matched && isMatch && rec.status === "running") {
          matched = true;
          if (!matchedOutputPath) matchedOutputPath = rec.outputPath;
          return {
            ...rec,
            status: payload.success ? ("done" as const) : ("error" as const),
            outputPath: matchedOutputPath ?? rec.outputPath ?? null,
            message: payload.message,
          };
        }
        return rec;
      });
      const isCurrentActive =
        !payload.job_id || !state.activeJobId || payload.job_id === state.activeJobId;
      const nextPlaylistRun =
        state.playlistRun && (!targetId || state.playlistRun.jobId === targetId)
          ? finalizePlaylistRun(state.playlistRun, Boolean(payload.cancelled))
          : state.playlistRun;
      return {
        isRunning: isCurrentActive ? false : state.isRunning,
        activeJobId: isCurrentActive ? null : state.activeJobId,
        lastFinish: isCurrentActive ? payload : state.lastFinish,
        lastOutputPath:
          isCurrentActive && payload.success
            ? (matchedOutputPath ?? state.lastOutputPath)
            : state.lastOutputPath,
        playlistRun: nextPlaylistRun,
        history: updatedHistory,
      };
    }),

  clearLogs: () => set({ logs: [] }),
  clearHistory: () =>
    set((state) => ({
      history: state.history.filter((h) => h.status === "running"),
    })),
  setExecutor: (executor) => set({ executor }),
  setLastOutputPath: (path) => set({ lastOutputPath: path }),
}));

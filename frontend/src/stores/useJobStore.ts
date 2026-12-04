import { create } from "zustand";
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

interface JobState {
  isRunning: boolean;
  activeToolId: string | null;
  progress: ProgressPayload | null;
  lastFinish: FinishPayload | null;
  logs: LogEntry[];
  nextLogId: number;
  executor: JobExecutor | null;
  lastOutputPath: string | null;
  history: JobRecord[];

  startJob: (toolId: string, outputPath?: string | null) => void;
  setProgress: (payload: ProgressPayload) => void;
  appendLog: (line: string) => void;
  finishJob: (payload: FinishPayload) => void;
  clearLogs: () => void;
  clearHistory: () => void;
  setExecutor: (executor: JobExecutor | null) => void;
  setLastOutputPath: (path: string | null) => void;
}

export const useJobStore = create<JobState>((set) => ({
  isRunning: false,
  activeToolId: null,
  progress: null,
  lastFinish: null,
  logs: [],
  nextLogId: 1,
  executor: null,
  lastOutputPath: null,
  history: [],

  startJob: (toolId, outputPath = null) =>
    set((state) => {
      const record: JobRecord = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        toolId,
        status: "running",
        startedAt: Date.now(),
        outputPath,
      };
      return {
        isRunning: true,
        activeToolId: toolId,
        progress: null,
        lastFinish: null,
        lastOutputPath: outputPath ?? null,
        history: [record, ...state.history].slice(0, MAX_HISTORY),
      };
    }),

  setProgress: (payload) => set({ progress: payload }),

  appendLog: (line) =>
    set((state) => {
      const entry: LogEntry = {
        id: state.nextLogId,
        line,
        level: classifyLine(line),
      };
      const nextLogs =
        state.logs.length >= MAX_LOG_LINES
          ? [...state.logs.slice(state.logs.length - MAX_LOG_LINES + 1), entry]
          : [...state.logs, entry];
      return { logs: nextLogs, nextLogId: state.nextLogId + 1 };
    }),

  finishJob: (payload) =>
    set((state) => {
      const updatedHistory = state.history.map((rec, idx) =>
        idx === 0 && rec.status === "running"
          ? {
              ...rec,
              status: payload.success ? ("done" as const) : ("error" as const),
              message: payload.message,
            }
          : rec,
      );
      return {
        isRunning: false,
        lastFinish: payload,
        history: updatedHistory,
      };
    }),

  clearLogs: () => set({ logs: [] }),
  clearHistory: () => set({ history: [] }),
  setExecutor: (executor) => set({ executor }),
  setLastOutputPath: (path) => set({ lastOutputPath: path }),
}));

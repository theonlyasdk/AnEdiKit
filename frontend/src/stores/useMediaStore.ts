import { create } from "zustand";
import { tauriApi } from "@/lib/tauri";
import { STORAGE_KEYS } from "@core/storage.js";
import { setCachedMediaProbe } from "@core/commands.js";
import type { MediaInfo } from "@/types/tauri";

export interface BatchQueueItem {
  id: string;
  filePath: string;
  fileName: string;
  outputPath?: string;
  status: "pending" | "running" | "done" | "error";
  error?: string;
}

export interface ImageQueueItem {
  id: string;
  filePath: string;
  fileName: string;
  outputPath?: string;
  status: "pending" | "running" | "done" | "error";
  error?: string;
}

interface MediaState {
  inputFile: string;
  mediaInfo: MediaInfo | null;
  isProbing: boolean;
  probeError: string | null;
  probeRequestId: number;
  outputDir: string;
  outputDirByTool: Record<string, string>;
  outputFilePath: string;
  batchQueue: BatchQueueItem[];
  imageQueue: ImageQueueItem[];
  mergeFiles: string[];
  pdfRoutedFiles: string[];

  setInputFile: (path: string) => void;
  selectAndProbeFile: (path: string) => Promise<void>;
  clearInputFile: () => void;
  setMediaInfo: (info: MediaInfo | null) => void;
  setIsProbing: (probing: boolean) => void;
  setOutputDir: (dir: string, toolId?: string) => void;
  setOutputFilePath: (path: string) => void;

  addBatchFiles: (paths: string[]) => void;
  removeBatchFile: (id: string) => void;
  clearBatchQueue: () => void;
  updateBatchItemStatus: (
    id: string,
    status: BatchQueueItem["status"],
    error?: string,
    outputPath?: string,
  ) => void;

  addImageFiles: (paths: string[]) => void;
  removeImageFile: (id: string) => void;
  clearImageQueue: () => void;
  updateImageItem: (id: string, patch: Partial<ImageQueueItem>) => void;

  setMergeFiles: (paths: string[]) => void;
  setPdfRoutedFiles: (paths: string[]) => void;
}

function getBaseName(p: string): string {
  return p.split(/[/\\]/).pop() || p;
}

function normalizePathKey(p: string): string {
  return p.trim().replace(/\//g, "\\").toLowerCase();
}

export const useMediaStore = create<MediaState>((set, get) => ({
  inputFile: localStorage.getItem(STORAGE_KEYS.LAST_INPUT_FILE) || "",
  mediaInfo: null,
  isProbing: false,
  probeError: null,
  probeRequestId: 0,
  outputDir: localStorage.getItem(STORAGE_KEYS.LAST_OUTPUT_DIR) || "",
  outputDirByTool: {},
  outputFilePath: "",
  batchQueue: [],
  imageQueue: [],
  mergeFiles: [],
  pdfRoutedFiles: [],

  setInputFile: (path) => {
    try {
      localStorage.setItem(STORAGE_KEYS.LAST_INPUT_FILE, path);
    } catch {
      // ignore
    }
    set((state) => ({
      inputFile: path,
      probeRequestId: state.probeRequestId + 1,
      mediaInfo: path ? state.mediaInfo : null,
      isProbing: false,
      probeError: null,
    }));
  },

  clearInputFile: () => {
    try {
      localStorage.setItem(STORAGE_KEYS.LAST_INPUT_FILE, "");
    } catch {
      // ignore
    }
    set((state) => ({
      inputFile: "",
      mediaInfo: null,
      isProbing: false,
      probeError: null,
      probeRequestId: state.probeRequestId + 1,
    }));
  },

  selectAndProbeFile: async (picked) => {
    const clean = picked.trim();
    if (!clean) {
      get().clearInputFile();
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEYS.LAST_INPUT_FILE, clean);
    } catch {
      // ignore
    }
    const reqId = get().probeRequestId + 1;
    set({
      inputFile: clean,
      mediaInfo: null,
      isProbing: true,
      probeError: null,
      probeRequestId: reqId,
    });
    try {
      const info = await tauriApi.getMediaInfo(clean);
      if (get().probeRequestId !== reqId) return;
      setCachedMediaProbe(clean, info as unknown as Record<string, unknown>);
      set({ mediaInfo: info, isProbing: false, probeError: null });
    } catch (err) {
      if (get().probeRequestId !== reqId) return;
      set({
        mediaInfo: null,
        isProbing: false,
        probeError: String(err),
      });
    }
  },

  setMediaInfo: (info) => set({ mediaInfo: info }),
  setIsProbing: (probing) => set({ isProbing: probing }),

  setOutputDir: (dir, toolId) => {
    try {
      localStorage.setItem(STORAGE_KEYS.LAST_OUTPUT_DIR, dir);
    } catch {
      // ignore
    }
    set((state) => ({
      outputDir: dir,
      outputDirByTool: toolId
        ? { ...state.outputDirByTool, [toolId]: dir }
        : state.outputDirByTool,
    }));
  },

  setOutputFilePath: (path) => set({ outputFilePath: path }),

  addBatchFiles: (paths) =>
    set((state) => {
      const seen = new Set(state.batchQueue.map((i) => normalizePathKey(i.filePath)));
      const added: BatchQueueItem[] = [];
      for (const raw of paths) {
        const p = raw?.trim();
        if (!p) continue;
        const key = normalizePathKey(p);
        if (seen.has(key)) continue;
        seen.add(key);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          filePath: p,
          fileName: getBaseName(p),
          status: "pending",
        });
      }
      return { batchQueue: [...state.batchQueue, ...added] };
    }),

  removeBatchFile: (id) =>
    set((state) => ({
      batchQueue: state.batchQueue.filter((i) => i.id !== id),
    })),

  clearBatchQueue: () => set({ batchQueue: [] }),

  updateBatchItemStatus: (id, status, error, outputPath) =>
    set((state) => ({
      batchQueue: state.batchQueue.map((i) =>
        i.id === id
          ? {
              ...i,
              status,
              error,
              outputPath: outputPath !== undefined ? outputPath : i.outputPath,
            }
          : i,
      ),
    })),

  addImageFiles: (paths) =>
    set((state) => {
      const seen = new Set(state.imageQueue.map((i) => normalizePathKey(i.filePath)));
      const added: ImageQueueItem[] = [];
      for (const raw of paths) {
        const p = raw?.trim();
        if (!p) continue;
        const key = normalizePathKey(p);
        if (seen.has(key)) continue;
        seen.add(key);
        added.push({
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          filePath: p,
          fileName: getBaseName(p),
          status: "pending",
        });
      }
      return { imageQueue: [...state.imageQueue, ...added] };
    }),

  removeImageFile: (id) =>
    set((state) => ({
      imageQueue: state.imageQueue.filter((i) => i.id !== id),
    })),

  clearImageQueue: () => set({ imageQueue: [] }),

  updateImageItem: (id, patch) =>
    set((state) => ({
      imageQueue: state.imageQueue.map((i) => (i.id === id ? { ...i, ...patch } : i)),
    })),

  setMergeFiles: (paths) => set({ mergeFiles: paths }),
  setPdfRoutedFiles: (paths) => set({ pdfRoutedFiles: paths }),
}));

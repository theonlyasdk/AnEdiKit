import { create } from "zustand";
import { readPendingPlaylistResume } from "@/lib/playlistResume";

export type OverwriteDecision = "overwrite" | "skip" | "cancel";

export interface OverwritePromptState {
  paths: string[];
  allowSkip: boolean;
  resolve: (decision: OverwriteDecision) => void;
}

interface ConfirmState {
  overwritePrompt: OverwritePromptState | null;
  exitConfirmOpen: boolean;
  resumePromptOpen: boolean;

  requestOverwrite: (paths: string[], allowSkip: boolean) => Promise<OverwriteDecision>;
  resolveOverwrite: (decision: OverwriteDecision) => void;
  setExitConfirmOpen: (open: boolean) => void;
  setResumePromptOpen: (open: boolean) => void;
}

export const useConfirmStore = create<ConfirmState>((set, get) => ({
  overwritePrompt: null,
  exitConfirmOpen: false,
  resumePromptOpen: Boolean(readPendingPlaylistResume()),

  requestOverwrite: (paths, allowSkip) =>
    new Promise<OverwriteDecision>((resolve) => {
      const existing = get().overwritePrompt;
      if (existing) {
        existing.resolve("cancel");
      }
      set({ overwritePrompt: { paths, allowSkip, resolve } });
    }),

  resolveOverwrite: (decision) => {
    const prompt = get().overwritePrompt;
    if (prompt) {
      set({ overwritePrompt: null });
      prompt.resolve(decision);
    }
  },

  setExitConfirmOpen: (open) => set({ exitConfirmOpen: open }),
  setResumePromptOpen: (open) => set({ resumePromptOpen: open }),
}));

import { create } from "zustand";
import { STORAGE_KEYS } from "@core/storage.js";
import { isKnownTool, TOOL_METADATA, TOOL_ORDER } from "@core/tool_metadata.js";

interface NavigationState {
  activeTool: string;
  direction: "up" | "down";
  setActiveTool: (toolId: string) => void;
}

function getInitialTool(): string {
  try {
    const saved = localStorage.getItem(STORAGE_KEYS.ACTIVE_TOOL) || "all_tools";
    if (saved.startsWith("kit_") || isKnownTool(saved)) {
      return saved;
    }
  } catch {
    // ignore
  }
  return "all_tools";
}

export const useNavigationStore = create<NavigationState>((set, get) => ({
  activeTool: getInitialTool(),
  direction: "down",
  setActiveTool: (toolId) => {
    const prev = get().activeTool;
    if (prev === toolId) return;
    const prevIdx = TOOL_ORDER.indexOf(prev);
    const nextIdx = TOOL_ORDER.indexOf(toolId);
    const direction = nextIdx !== -1 && prevIdx !== -1 && nextIdx < prevIdx ? "up" : "down";
    try {
      localStorage.setItem(STORAGE_KEYS.ACTIVE_TOOL, toolId);
    } catch {
      // ignore
    }
    set({ activeTool: toolId, direction });
  },
}));

export function getToolMeta(toolId: string) {
  return (
    TOOL_METADATA[toolId] ?? {
      title: toolId,
      desc: "",
      viewId: `view-${toolId}`,
    }
  );
}

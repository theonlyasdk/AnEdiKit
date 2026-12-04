import { create } from "zustand";
import { STORAGE_KEYS } from "@core/storage.js";

export type ToolParamValues = Record<string, string | number | boolean>;

interface ToolParamsState {
  paramsByTool: Record<string, ToolParamValues>;
  getToolParams: (toolId: string, defaults?: ToolParamValues) => ToolParamValues;
  setToolParam: (
    toolId: string,
    key: string,
    value: string | number | boolean,
  ) => void;
  setToolParams: (toolId: string, patch: ToolParamValues) => void;
  resetToolParams: (toolId: string, defaults?: ToolParamValues) => void;
}

function loadToolParamsFromStorage(toolId: string): ToolParamValues | null {
  try {
    const raw = localStorage.getItem(`${STORAGE_KEYS.TOOL_PARAMS_PREFIX}${toolId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.properties)) {
      // Backward-compat with legacy { moduleId, properties: [{ id, value }] } format
      const obj: ToolParamValues = {};
      for (const prop of parsed.properties) {
        if (prop && prop.id) obj[prop.id] = prop.value;
      }
      return obj;
    }
    return typeof parsed === "object" && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

function saveToolParamsToStorage(toolId: string, values: ToolParamValues) {
  try {
    localStorage.setItem(
      `${STORAGE_KEYS.TOOL_PARAMS_PREFIX}${toolId}`,
      JSON.stringify(values),
    );
  } catch {
    // ignore
  }
}

export const useToolParamsStore = create<ToolParamsState>((set, get) => ({
  paramsByTool: {},

  getToolParams: (toolId, defaults = {}) => {
    const cached = get().paramsByTool[toolId];
    if (cached) return { ...defaults, ...cached };
    const stored = loadToolParamsFromStorage(toolId);
    if (stored) return { ...defaults, ...stored };
    return { ...defaults };
  },

  setToolParam: (toolId, key, value) =>
    set((state) => {
      const current =
        state.paramsByTool[toolId] ?? loadToolParamsFromStorage(toolId) ?? {};
      const next = { ...current, [key]: value };
      saveToolParamsToStorage(toolId, next);
      return { paramsByTool: { ...state.paramsByTool, [toolId]: next } };
    }),

  setToolParams: (toolId, patch) =>
    set((state) => {
      const current =
        state.paramsByTool[toolId] ?? loadToolParamsFromStorage(toolId) ?? {};
      const next = { ...current, ...patch };
      saveToolParamsToStorage(toolId, next);
      return { paramsByTool: { ...state.paramsByTool, [toolId]: next } };
    }),

  resetToolParams: (toolId, defaults = {}) =>
    set((state) => {
      saveToolParamsToStorage(toolId, defaults);
      return { paramsByTool: { ...state.paramsByTool, [toolId]: defaults } };
    }),
}));

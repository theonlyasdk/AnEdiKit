import {
  BUILTIN_TOOL_PRESETS,
  loadCustomPresets,
  saveCustomPresets,
  type ToolPreset,
} from "@/config/toolPresets";
import type { ToolParamValues } from "@/stores/useToolParamsStore";

export type MediaPresetCategory =
  | "all"
  | "social"
  | "compression"
  | "audio"
  | "editing"
  | "custom";

export interface HubPresetItem {
  id: string;
  toolId: string;
  label: string;
  description: string;
  category: Exclude<MediaPresetCategory, "all">;
  tags: string[];
  values: ToolParamValues;
  source: "builtin" | "custom";
}

export interface PresetHubBundle {
  format: "anedikit-media-presets";
  version: 1;
  exportedAt: string;
  presets: Record<string, ToolPreset[]>;
}

const BUILTIN_META: Record<string, { description: string; category: Exclude<MediaPresetCategory, "all">; tags: string[] }> = {
  "convert:web-mp4": {
    description: "Widely compatible H.264 + AAC MP4 balanced for web playback.",
    category: "social",
    tags: ["mp4", "h264", "web", "aac"],
  },
  "convert:hq-hevc": {
    description: "Smaller HEVC (H.265) MP4 keeping strong detail with slower encode.",
    category: "compression",
    tags: ["mp4", "hevc", "h265", "compact"],
  },
  "convert:av1-small": {
    description: "High-efficiency AV1 + Opus MKV for minimal archive size.",
    category: "compression",
    tags: ["mkv", "av1", "opus", "archive"],
  },
  "convert:discord-gif": {
    description: "Palette-optimized 15 fps animated GIF sized at 480p.",
    category: "social",
    tags: ["gif", "discord", "animation"],
  },
  "compress:discord": {
    description: "Targets under 24 MB at 720p H.264 for Discord uploads.",
    category: "compression",
    tags: ["discord", "720p", "24mb"],
  },
  "compress:whatsapp": {
    description: "Targets under 15 MB at 480p H.264 for WhatsApp sharing.",
    category: "compression",
    tags: ["whatsapp", "480p", "15mb"],
  },
  "compress:email": {
    description: "Targets under 10 MB at 480p HEVC for email attachments.",
    category: "compression",
    tags: ["email", "hevc", "10mb"],
  },
  "normalize:yt": {
    description: "Loudness target for YouTube and Spotify (-14 LUFS, -1.0 dBTP).",
    category: "audio",
    tags: ["youtube", "spotify", "lufs", "streaming"],
  },
  "normalize:podcast": {
    description: "Consistent spoken-word loudness (-16 LUFS, -1.0 dBTP).",
    category: "audio",
    tags: ["podcast", "voice", "lufs"],
  },
  "normalize:broadcast": {
    description: "EBU R128 broadcast loudness (-23 LUFS, -2.0 dBTP).",
    category: "audio",
    tags: ["broadcast", "ebu-r128", "lufs"],
  },
  "aspect_crop:tiktok": {
    description: "Vertical 9:16 center crop for TikTok, Reels, and Shorts.",
    category: "social",
    tags: ["9:16", "tiktok", "reels", "shorts", "vertical"],
  },
  "aspect_crop:square": {
    description: "Square 1:1 frame with blurred background fill.",
    category: "social",
    tags: ["1:1", "square", "instagram", "blur"],
  },
  "aspect_crop:ultrawide": {
    description: "Widescreen 21:9 cinema crop from the center.",
    category: "editing",
    tags: ["21:9", "cinema", "ultrawide"],
  },
  "extract_audio:mp3-320": {
    description: "Highest-bitrate standard MP3 (320 kbps) extraction.",
    category: "audio",
    tags: ["mp3", "320k", "audio"],
  },
  "extract_audio:flac": {
    description: "Lossless FLAC audio extraction with zero generation loss.",
    category: "audio",
    tags: ["flac", "lossless", "audio"],
  },
  "extract_audio:opus": {
    description: "Modern Opus 192 kbps audio for small high-fidelity files.",
    category: "audio",
    tags: ["opus", "192k", "audio"],
  },
};

export const PRESET_HUB_CATEGORIES: Array<{ id: MediaPresetCategory; label: string }> = [
  { id: "all", label: "All Presets" },
  { id: "social", label: "Social" },
  { id: "compression", label: "Compression" },
  { id: "audio", label: "Audio" },
  { id: "editing", label: "Editing" },
  { id: "custom", label: "Custom" },
];

export function listHubPresets(toolIds?: string[]): HubPresetItem[] {
  const keys = toolIds ?? Object.keys(BUILTIN_TOOL_PRESETS);
  const items: HubPresetItem[] = [];

  for (const toolId of keys) {
    const builtins = BUILTIN_TOOL_PRESETS[toolId] ?? [];
    for (const preset of builtins) {
      const meta = BUILTIN_META[`${toolId}:${preset.id}`];
      items.push({
        id: preset.id,
        toolId,
        label: preset.label,
        description: meta?.description ?? `Built-in preset for ${toolId}.`,
        category: meta?.category ?? "editing",
        tags: meta?.tags ?? [toolId],
        values: preset.values,
        source: "builtin",
      });
    }

    const custom = loadCustomPresets(toolId);
    for (const preset of custom) {
      items.push({
        id: preset.id,
        toolId,
        label: preset.label,
        description: `Custom saved preset for ${toolId}.`,
        category: "custom",
        tags: ["custom", toolId],
        values: preset.values,
        source: "custom",
      });
    }
  }

  return items;
}

export function filterHubPresets(
  items: HubPresetItem[],
  options: { category?: MediaPresetCategory; query?: string; toolId?: string } = {},
): HubPresetItem[] {
  const category = options.category ?? "all";
  const query = (options.query ?? "").trim().toLowerCase();
  const toolId = options.toolId?.trim();

  return items.filter((item) => {
    if (toolId && item.toolId !== toolId) return false;
    if (category !== "all" && item.category !== category) return false;
    if (!query) return true;
    const haystack = [item.label, item.description, item.toolId, ...item.tags]
      .join(" ")
      .toLowerCase();
    return haystack.includes(query);
  });
}

export function exportCustomPresetBundle(toolIds?: string[]): PresetHubBundle {
  const keys = toolIds ?? Object.keys(BUILTIN_TOOL_PRESETS);
  const presets: Record<string, ToolPreset[]> = {};
  for (const toolId of keys) {
    const custom = loadCustomPresets(toolId);
    if (custom.length > 0) {
      presets[toolId] = custom;
    }
  }
  return {
    format: "anedikit-media-presets",
    version: 1,
    exportedAt: new Date().toISOString(),
    presets,
  };
}

export function importCustomPresetBundle(rawJson: string): {
  importedCount: number;
  toolsUpdated: string[];
} {
  const parsed = JSON.parse(rawJson) as Partial<PresetHubBundle>;
  if (parsed.format !== "anedikit-media-presets" || parsed.version !== 1) {
    throw new Error("Unsupported media preset bundle format.");
  }
  if (!parsed.presets || typeof parsed.presets !== "object") {
    throw new Error("Preset bundle is missing a valid 'presets' object.");
  }

  let importedCount = 0;
  const toolsUpdated: string[] = [];

  for (const [toolId, incoming] of Object.entries(parsed.presets)) {
    if (!Array.isArray(incoming) || incoming.length === 0) continue;
    const existing = loadCustomPresets(toolId);
    const byId = new Map(existing.map((p) => [p.id, p]));
    let addedForTool = 0;

    for (const preset of incoming) {
      if (!preset || typeof preset.id !== "string" || typeof preset.label !== "string") {
        continue;
      }
      if (!preset.values || typeof preset.values !== "object") continue;
      byId.set(preset.id, {
        id: preset.id,
        label: preset.label,
        values: preset.values,
      });
      addedForTool += 1;
    }

    if (addedForTool > 0) {
      saveCustomPresets(toolId, Array.from(byId.values()));
      importedCount += addedForTool;
      toolsUpdated.push(toolId);
    }
  }

  return { importedCount, toolsUpdated };
}

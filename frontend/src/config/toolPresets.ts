import type { ToolParamValues } from "@/stores/useToolParamsStore";

export interface ToolPreset {
  id: string;
  label: string;
  values: ToolParamValues;
}

export const BUILTIN_TOOL_PRESETS: Record<string, ToolPreset[]> = {
  convert: [
    {
      id: "web-mp4",
      label: "Web MP4 (H.264)",
      values: {
        "cvt-container": "mp4",
        "cvt-vcodec": "libx264",
        "cvt-acodec": "aac",
        "cvt-crf": "23",
        "cvt-preset": "medium",
      },
    },
    {
      id: "hq-hevc",
      label: "Compact HEVC",
      values: {
        "cvt-container": "mp4",
        "cvt-vcodec": "libx265",
        "cvt-acodec": "aac",
        "cvt-crf": "23",
        "cvt-preset": "slow",
      },
    },
    {
      id: "av1-small",
      label: "AV1 High Efficiency",
      values: {
        "cvt-container": "mkv",
        "cvt-vcodec": "libsvtav1",
        "cvt-acodec": "opus",
        "cvt-crf": "28",
      },
    },
    {
      id: "discord-gif",
      label: "Animated GIF (15fps)",
      values: {
        "cvt-container": "gif",
        "cvt-gif-fps": "15",
        "cvt-gif-quality": "palettegen",
        "cvt-scale": "854:480",
      },
    },
  ],
  compress: [
    {
      id: "discord",
      label: "Discord (<24 MB)",
      values: { "comp-preset": "discord", "comp-vcodec": "libx264", "comp-scale": "1280:720" },
    },
    {
      id: "whatsapp",
      label: "WhatsApp (<15 MB)",
      values: { "comp-preset": "whatsapp", "comp-vcodec": "libx264", "comp-scale": "854:480" },
    },
    {
      id: "email",
      label: "Email (<10 MB)",
      values: { "comp-preset": "email", "comp-vcodec": "libx265", "comp-scale": "854:480" },
    },
  ],
  normalize: [
    {
      id: "yt",
      label: "YouTube / Spotify (-14 LUFS)",
      values: { "norm-target": "-14", "norm-tp": "-1.0" },
    },
    {
      id: "podcast",
      label: "Podcast (-16 LUFS)",
      values: { "norm-target": "-16", "norm-tp": "-1.0" },
    },
    {
      id: "broadcast",
      label: "Broadcast (-23 LUFS)",
      values: { "norm-target": "-23", "norm-tp": "-2.0" },
    },
  ],
  aspect_crop: [
    {
      id: "tiktok",
      label: "TikTok / Reels (9:16)",
      values: { "crop-ratio": "9:16", "crop-mode": "center_crop" },
    },
    {
      id: "square",
      label: "Square (1:1)",
      values: { "crop-ratio": "1:1", "crop-mode": "blur_pad" },
    },
    {
      id: "ultrawide",
      label: "Cinema (21:9)",
      values: { "crop-ratio": "21:9", "crop-mode": "center_crop" },
    },
  ],
  extract_audio: [
    {
      id: "mp3-320",
      label: "MP3 320k",
      values: { "aud-format": "mp3", "aud-bitrate": "320k" },
    },
    {
      id: "flac",
      label: "FLAC Lossless",
      values: { "aud-format": "flac" },
    },
    {
      id: "opus",
      label: "Opus 192k",
      values: { "aud-format": "opus", "aud-bitrate": "192k" },
    },
  ],
};

export function loadCustomPresets(toolId: string): ToolPreset[] {
  try {
    const raw = localStorage.getItem(`anedikit:tools:presets:${toolId}`);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveCustomPresets(toolId: string, presets: ToolPreset[]) {
  try {
    localStorage.setItem(`anedikit:tools:presets:${toolId}`, JSON.stringify(presets));
  } catch {
    // ignore
  }
}

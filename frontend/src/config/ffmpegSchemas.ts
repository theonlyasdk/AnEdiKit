import type { SelectOption, SelectOptionGroup } from "@/components/ui/FormControls";
import type { ToolParamValues } from "@/stores/useToolParamsStore";

export type FieldSchema =
  | {
      type: "select";
      id: string;
      label: string;
      defaultValue: string;
      options?: SelectOption[];
      groups?: SelectOptionGroup[];
      visibleWhen?: (params: ToolParamValues) => boolean;
    }
  | {
      type: "input";
      id: string;
      label: string;
      defaultValue: string;
      placeholder?: string;
      inputType?: string;
      visibleWhen?: (params: ToolParamValues) => boolean;
    }
  | {
      type: "slider";
      id: string;
      label: string;
      defaultValue: number;
      min: number;
      max: number;
      step?: number;
      unit?: string;
      visibleWhen?: (params: ToolParamValues) => boolean;
    };

export interface FfmpegToolSchema {
  filterMode: "media" | "video" | "audio";
  fields: FieldSchema[];
}

export const FFMPEG_TOOL_SCHEMAS: Record<string, FfmpegToolSchema> = {
  convert: {
    filterMode: "media",
    fields: [
      {
        type: "select",
        id: "cvt-container",
        label: "Output Format",
        defaultValue: "mp4",
        groups: [
          {
            label: "Common Video Formats",
            options: [
              { value: "mp4", label: "MP4 (.mp4)" },
              { value: "mkv", label: "MKV (.mkv)" },
              { value: "webm", label: "WebM (.webm)" },
              { value: "mov", label: "QuickTime MOV (.mov)" },
              { value: "avi", label: "AVI (.avi)" },
              { value: "flv", label: "Flash Video (.flv)" },
              { value: "ts", label: "MPEG-TS (.ts)" },
            ],
          },
          {
            label: "Animation Formats",
            options: [
              { value: "gif", label: "Animated GIF (.gif)" },
              { value: "webp", label: "Animated WebP (.webp)" },
            ],
          },
        ],
      },
      {
        type: "select",
        id: "cvt-vcodec",
        label: "Video Codec",
        defaultValue: "libx264",
        visibleWhen: (p) => p["cvt-container"] !== "gif" && p["cvt-container"] !== "webp",
        options: [
          { value: "libx264", label: "H.264 (libx264)" },
          { value: "libx265", label: "H.265 / HEVC (libx265)" },
          { value: "libvpx-vp9", label: "VP9 (libvpx-vp9)" },
          { value: "libsvtav1", label: "AV1 (libsvtav1)" },
          { value: "copy", label: "Stream Copy (Lossless)" },
        ],
      },
      {
        type: "select",
        id: "cvt-acodec",
        label: "Audio Codec",
        defaultValue: "aac",
        visibleWhen: (p) => p["cvt-container"] !== "gif" && p["cvt-container"] !== "webp",
        options: [
          { value: "aac", label: "AAC (Standard)" },
          { value: "mp3", label: "MP3" },
          { value: "opus", label: "Opus" },
          { value: "flac", label: "FLAC (Lossless)" },
          { value: "copy", label: "Stream Copy" },
        ],
      },
      {
        type: "select",
        id: "cvt-crf",
        label: "Quality (CRF)",
        defaultValue: "23",
        visibleWhen: (p) => p["cvt-container"] !== "gif" && p["cvt-container"] !== "webp",
        options: [
          { value: "18", label: "High Quality (CRF 18)" },
          { value: "23", label: "Balanced (CRF 23)" },
          { value: "28", label: "Low Size (CRF 28)" },
        ],
      },
      {
        type: "select",
        id: "cvt-preset",
        label: "Encoding Speed",
        defaultValue: "medium",
        visibleWhen: (p) => p["cvt-container"] !== "gif" && p["cvt-container"] !== "webp",
        options: [
          { value: "ultrafast", label: "Ultrafast" },
          { value: "veryfast", label: "Very Fast" },
          { value: "fast", label: "Fast" },
          { value: "medium", label: "Medium (Standard)" },
          { value: "slow", label: "Slow (Better compression)" },
        ],
      },
      {
        type: "select",
        id: "cvt-scale",
        label: "Resolution Scale",
        defaultValue: "original",
        options: [
          { value: "original", label: "Original Resolution" },
          { value: "1920:1080", label: "1080p (1920x1080)" },
          { value: "1280:720", label: "720p (1280x720)" },
          { value: "854:480", label: "480p (854x480)" },
        ],
      },
      {
        type: "select",
        id: "cvt-gif-fps",
        label: "GIF Frame Rate",
        defaultValue: "15",
        visibleWhen: (p) => p["cvt-container"] === "gif",
        options: [
          { value: "10", label: "10 FPS" },
          { value: "15", label: "15 FPS (Standard)" },
          { value: "24", label: "24 FPS" },
          { value: "30", label: "30 FPS" },
        ],
      },
      {
        type: "select",
        id: "cvt-gif-quality",
        label: "Palette Generation",
        defaultValue: "palettegen",
        visibleWhen: (p) => p["cvt-container"] === "gif",
        options: [
          { value: "palettegen", label: "High Quality (PaletteGen + Dither)" },
          { value: "basic", label: "Fast (256 Colors)" },
        ],
      },
    ],
  },

  extract_audio: {
    filterMode: "media",
    fields: [
      {
        type: "select",
        id: "aud-format",
        label: "Audio Format",
        defaultValue: "mp3",
        options: [
          { value: "mp3", label: "MP3 (.mp3)" },
          { value: "m4a", label: "M4A / AAC (.m4a)" },
          { value: "flac", label: "FLAC Lossless (.flac)" },
          { value: "wav", label: "WAV Uncompressed (.wav)" },
          { value: "opus", label: "Opus (.opus)" },
          { value: "ogg", label: "Ogg Vorbis (.ogg)" },
        ],
      },
      {
        type: "select",
        id: "aud-bitrate",
        label: "Bitrate",
        defaultValue: "192k",
        options: [
          { value: "128k", label: "128 kbps" },
          { value: "192k", label: "192 kbps (Standard)" },
          { value: "256k", label: "256 kbps" },
          { value: "320k", label: "320 kbps (High)" },
        ],
      },
      {
        type: "select",
        id: "aud-samplerate",
        label: "Sample Rate",
        defaultValue: "original",
        options: [
          { value: "original", label: "Original" },
          { value: "44100", label: "44.1 kHz" },
          { value: "48000", label: "48 kHz" },
        ],
      },
      {
        type: "select",
        id: "aud-channels",
        label: "Channels",
        defaultValue: "original",
        options: [
          { value: "original", label: "Original" },
          { value: "2", label: "Stereo (2 ch)" },
          { value: "1", label: "Mono (1 ch)" },
        ],
      },
    ],
  },

  compress: {
    filterMode: "video",
    fields: [
      {
        type: "select",
        id: "comp-preset",
        label: "Target Size Preset",
        defaultValue: "discord",
        options: [
          { value: "discord", label: "Discord (24 MB)" },
          { value: "whatsapp", label: "WhatsApp (15 MB)" },
          { value: "email", label: "Email Attachment (10 MB)" },
          { value: "custom", label: "Custom Target (MB)" },
        ],
      },
      {
        type: "input",
        id: "comp-custom-mb",
        label: "Custom Target Size (MB)",
        defaultValue: "20",
        inputType: "number",
        visibleWhen: (p) => p["comp-preset"] === "custom",
      },
      {
        type: "select",
        id: "comp-vcodec",
        label: "Video Codec",
        defaultValue: "libx264",
        options: [
          { value: "libx264", label: "H.264 (libx264)" },
          { value: "libx265", label: "H.265 / HEVC (libx265)" },
          { value: "libvpx-vp9", label: "VP9 (libvpx-vp9)" },
        ],
      },
      {
        type: "select",
        id: "comp-scale",
        label: "Max Resolution",
        defaultValue: "original",
        options: [
          { value: "original", label: "Original" },
          { value: "1280:720", label: "720p" },
          { value: "854:480", label: "480p" },
        ],
      },
    ],
  },

  compress_audio: {
    filterMode: "audio",
    fields: [
      {
        type: "select",
        id: "comp-aud-preset",
        label: "Target Preset",
        defaultValue: "discord",
        options: [
          { value: "discord", label: "Discord (24 MB)" },
          { value: "whatsapp", label: "WhatsApp (15 MB)" },
          { value: "email", label: "Email (10 MB)" },
          { value: "custom", label: "Custom (MB)" },
        ],
      },
      {
        type: "input",
        id: "comp-aud-custom-mb",
        label: "Custom Size (MB)",
        defaultValue: "8",
        inputType: "number",
        visibleWhen: (p) => p["comp-aud-preset"] === "custom",
      },
      {
        type: "select",
        id: "comp-aud-format",
        label: "Codec / Format",
        defaultValue: "opus",
        options: [
          { value: "opus", label: "Opus (.opus)" },
          { value: "mp3", label: "MP3 (.mp3)" },
          { value: "m4a", label: "AAC (.m4a)" },
        ],
      },
      {
        type: "select",
        id: "comp-aud-bitrate",
        label: "Bitrate",
        defaultValue: "64k",
        options: [
          { value: "32k", label: "32 kbps (Voice)" },
          { value: "64k", label: "64 kbps" },
          { value: "96k", label: "96 kbps" },
          { value: "128k", label: "128 kbps" },
        ],
      },
    ],
  },

  speed_motion: {
    filterMode: "video",
    fields: [
      {
        type: "select",
        id: "speed-preset",
        label: "Playback Speed",
        defaultValue: "2.0",
        options: [
          { value: "0.25", label: "0.25x (Super Slow)" },
          { value: "0.5", label: "0.5x (Slow Motion)" },
          { value: "1.5", label: "1.5x" },
          { value: "2.0", label: "2.0x (Fast)" },
          { value: "4.0", label: "4.0x (Timelapse)" },
          { value: "custom", label: "Custom Speed" },
        ],
      },
      {
        type: "input",
        id: "speed-custom-val",
        label: "Custom Multiplier",
        defaultValue: "2.0",
        inputType: "number",
        visibleWhen: (p) => p["speed-preset"] === "custom",
      },
      {
        type: "select",
        id: "speed-audio-mode",
        label: "Audio Handling",
        defaultValue: "atempo",
        options: [
          { value: "atempo", label: "Pitch-Corrected Tempo" },
          { value: "strip", label: "Remove Audio" },
          { value: "drop", label: "Keep Original Audio" },
        ],
      },
      {
        type: "select",
        id: "speed-interp",
        label: "Frame Interpolation",
        defaultValue: "none",
        options: [
          { value: "none", label: "None" },
          { value: "blend", label: "Frame Blend" },
          { value: "minterpolate", label: "Optical Flow (Slow)" },
        ],
      },
    ],
  },

  aspect_crop: {
    filterMode: "video",
    fields: [
      {
        type: "select",
        id: "crop-ratio",
        label: "Aspect Ratio",
        defaultValue: "9:16",
        options: [
          { value: "9:16", label: "9:16 (TikTok / Shorts / Reels)" },
          { value: "1:1", label: "1:1 (Square)" },
          { value: "4:5", label: "4:5 (Instagram Portrait)" },
          { value: "16:9", label: "16:9 (Widescreen)" },
          { value: "21:9", label: "21:9 (Ultrawide)" },
        ],
      },
      {
        type: "select",
        id: "crop-mode",
        label: "Framing Mode",
        defaultValue: "center_crop",
        options: [
          { value: "center_crop", label: "Center Crop" },
          { value: "blur_pad", label: "Blurred Background Pad" },
          { value: "black_pad", label: "Black Letterbox Pad" },
        ],
      },
      {
        type: "select",
        id: "crop-crf",
        label: "Quality (CRF)",
        defaultValue: "23",
        options: [
          { value: "18", label: "High (18)" },
          { value: "23", label: "Balanced (23)" },
          { value: "28", label: "Small (28)" },
        ],
      },
    ],
  },

  stabilize: {
    filterMode: "video",
    fields: [
      {
        type: "select",
        id: "stab-smooth",
        label: "Smoothing Strength",
        defaultValue: "10",
        options: [
          { value: "5", label: "Light (5)" },
          { value: "10", label: "Medium (10)" },
          { value: "20", label: "Strong (20)" },
        ],
      },
      {
        type: "select",
        id: "stab-border",
        label: "Edge Handling",
        defaultValue: "crop",
        options: [
          { value: "crop", label: "Crop Borders" },
          { value: "keep", label: "Keep Original Borders" },
        ],
      },
      {
        type: "select",
        id: "stab-container",
        label: "Output Container",
        defaultValue: "mp4",
        options: [
          { value: "mp4", label: "MP4" },
          { value: "mkv", label: "MKV" },
          { value: "mov", label: "MOV" },
        ],
      },
    ],
  },

  loop_duration: {
    filterMode: "media",
    fields: [
      {
        type: "select",
        id: "loop-mode",
        label: "Loop Mode",
        defaultValue: "duration",
        options: [
          { value: "duration", label: "Target Duration (HH:MM:SS)" },
          { value: "count", label: "Repeat Count" },
        ],
      },
      {
        type: "input",
        id: "loop-target-hh",
        label: "Hours",
        defaultValue: "00",
        visibleWhen: (p) => p["loop-mode"] !== "count",
      },
      {
        type: "input",
        id: "loop-target-mm",
        label: "Minutes",
        defaultValue: "01",
        visibleWhen: (p) => p["loop-mode"] !== "count",
      },
      {
        type: "input",
        id: "loop-target-ss",
        label: "Seconds",
        defaultValue: "00",
        visibleWhen: (p) => p["loop-mode"] !== "count",
      },
      {
        type: "input",
        id: "loop-repeat-count",
        label: "Repeat Count",
        defaultValue: "3",
        inputType: "number",
        visibleWhen: (p) => p["loop-mode"] === "count",
      },
      {
        type: "select",
        id: "loop-engine",
        label: "Engine",
        defaultValue: "copy",
        options: [
          { value: "copy", label: "Stream Copy (Instant)" },
          { value: "reencode", label: "Re-Encode" },
        ],
      },
    ],
  },

  normalize: {
    filterMode: "media",
    fields: [
      {
        type: "select",
        id: "norm-target",
        label: "Loudness Standard",
        defaultValue: "-14",
        options: [
          { value: "-14", label: "YouTube / Spotify (-14 LUFS)" },
          { value: "-16", label: "Apple Podcasts (-16 LUFS)" },
          { value: "-23", label: "Broadcast EBU R128 (-23 LUFS)" },
          { value: "custom", label: "Custom LUFS" },
        ],
      },
      {
        type: "input",
        id: "norm-custom-lufs",
        label: "Custom LUFS",
        defaultValue: "-14",
        inputType: "number",
        visibleWhen: (p) => p["norm-target"] === "custom",
      },
      {
        type: "select",
        id: "norm-tp",
        label: "True Peak Ceiling",
        defaultValue: "-1.0",
        options: [
          { value: "-1.0", label: "-1.0 dBTP (Streaming)" },
          { value: "-2.0", label: "-2.0 dBTP (Safe)" },
        ],
      },
      {
        type: "select",
        id: "norm-video-mode",
        label: "Video Stream",
        defaultValue: "copy",
        options: [
          { value: "copy", label: "Copy Video Stream" },
          { value: "reencode", label: "Re-Encode Video" },
        ],
      },
    ],
  },

  mute_replace: {
    filterMode: "video",
    fields: [
      {
        type: "select",
        id: "mute-action",
        label: "Audio Operation",
        defaultValue: "mute",
        options: [
          { value: "mute", label: "Mute / Strip Audio" },
          { value: "replace", label: "Replace with New Audio" },
          { value: "mix", label: "Mix with New Audio" },
        ],
      },
      {
        type: "input",
        id: "second-audio-path",
        label: "Secondary Audio File Path",
        defaultValue: "",
        placeholder: "Path to audio track...",
        visibleWhen: (p) => p["mute-action"] === "replace" || p["mute-action"] === "mix",
      },
      {
        type: "slider",
        id: "second-audio-vol",
        label: "Secondary Track Volume",
        defaultValue: 100,
        min: 0,
        max: 200,
        step: 5,
        unit: "%",
        visibleWhen: (p) => p["mute-action"] === "replace" || p["mute-action"] === "mix",
      },
    ],
  },

  gif_frames: {
    filterMode: "video",
    fields: [
      {
        type: "select",
        id: "gif-mode",
        label: "Export Mode",
        defaultValue: "gif",
        options: [
          { value: "gif", label: "Animated GIF (PaletteGen)" },
          { value: "frames", label: "Image Sequence (PNG)" },
          { value: "snapshot", label: "Single Frame Snapshot" },
        ],
      },
      {
        type: "select",
        id: "gif-fps",
        label: "Frame Rate (FPS)",
        defaultValue: "15",
        visibleWhen: (p) => p["gif-mode"] !== "snapshot",
        options: [
          { value: "10", label: "10 FPS" },
          { value: "15", label: "15 FPS" },
          { value: "24", label: "24 FPS" },
        ],
      },
      {
        type: "input",
        id: "gif-width",
        label: "Width (px, -1 for original)",
        defaultValue: "480",
      },
      {
        type: "input",
        id: "gif-start",
        label: "Start Time (HH:MM:SS)",
        defaultValue: "00:00:00",
      },
    ],
  },

  custom: {
    filterMode: "media",
    fields: [
      {
        type: "input",
        id: "custom-args",
        label: "Custom FFmpeg Arguments",
        defaultValue: "-c:v libx264 -crf 22 -c:a aac",
        placeholder: "e.g. -c:v libx264 -crf 20 -an",
      },
      {
        type: "input",
        id: "custom-ext",
        label: "Output Extension",
        defaultValue: "mp4",
        placeholder: "mp4, mkv, mp3...",
      },
    ],
  },
};

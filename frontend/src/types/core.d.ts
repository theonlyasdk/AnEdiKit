declare module "@core/tool_metadata.js" {
  export interface ToolMeta {
    title: string;
    desc: string;
    viewId: string;
  }
  export const TOOL_METADATA: Record<string, ToolMeta>;
  export const TOOL_ORDER: string[];
  export function isPdfToolId(toolId: string): boolean;
  export function getViewIdForTool(toolId: string): string | null;
  export function isKnownTool(toolId: string): boolean;
}

declare module "@core/storage.js" {
  export const STORAGE_KEYS: Record<string, string>;
  export const DEFAULT_SETTINGS: Record<string, unknown>;
}

declare module "@core/commands.js" {
  export function buildCommandForTool(
    toolId: string,
    inputFile: string,
    outputDir: string,
    options?: Record<string, unknown>,
    extraParams?: Record<string, unknown>,
  ): {
    executable?: string;
    args?: string[];
    outputPath?: string;
    displayCommand?: string;
    error?: string;
  };
  export function isAudioPath(path: string): boolean;
  export function setDetectedHardware(hw: Record<string, unknown>): void;
  export function setCachedMediaProbe(path: string, info: Record<string, unknown>): void;
  export function getCachedMediaProbe(path: string): Record<string, unknown> | null;
  export function formatSecondsToTimestamp(seconds: number): string;
  export function parseTimestampToSeconds(ts: string): number;
  export function getPlaylistArchivePath(outDir: string, mode?: string): string;
}

declare module "@core/ytdlp_url.js" {
  export function fixYoutubeUrl(url: string): string;
  export function isPlaylistOrAlbumUrl(url: string): boolean;
}

declare module "@core/ytdlp_format.js" {
  export interface FormatTokenItem {
    type: "token" | "text";
    value: string;
  }
  export function parseFormatStringToItems(fmt: string): FormatTokenItem[];
  export function compileItemsToFormatString(items: FormatTokenItem[]): string;
  export function previewFormatString(fmt: string): string;
}

declare module "@core/waveform.js" {
  export function extractPeaksFromAudioBuffer(
    buffer: AudioBuffer,
    samples?: number,
  ): number[];
  export function generateSyntheticWaveform(seed: string, samples?: number): number[];
}

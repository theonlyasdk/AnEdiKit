import type { DefaultDirs } from "@/types/tauri";

const AUDIO_TOOLS = new Set([
  "ytdlp_audio",
  "extract_audio",
  "compress_audio",
  "audio_tags",
  "normalize",
]);

const IMAGE_TOOLS = new Set([
  "bg_remover",
  "ai_upscaler",
  "vectorizer",
  "restore_denoise",
  "icon_generator",
  "metadata_cleaner",
]);

let cachedDefaultDirs: DefaultDirs | null = null;

export function setDefaultDirs(dirs: DefaultDirs) {
  cachedDefaultDirs = dirs;
}

export function getCachedDefaultDirs(): DefaultDirs | null {
  return cachedDefaultDirs;
}

const LEGACY_PLACEHOLDER_VIDEOS = "C:\\Users\\User\\Videos";

export function getSmartOutputDirForTool(
  toolId: string,
  baseOutputDir: string,
): string {
  const clean = (baseOutputDir || "").trim().replace(/[\\/]+$/, "");
  const isDefaultVideos =
    !clean ||
    clean.toLowerCase() === LEGACY_PLACEHOLDER_VIDEOS.toLowerCase() ||
    (cachedDefaultDirs?.videos &&
      clean.toLowerCase() === cachedDefaultDirs.videos.replace(/[\\/]+$/, "").toLowerCase());

  if (!isDefaultVideos) {
    // User explicitly configured a custom global folder (e.g. D:\Exports);
    // return it directly instead of rewriting to sibling Music/Pictures/Documents.
    return clean;
  }

  if (cachedDefaultDirs) {
    if (AUDIO_TOOLS.has(toolId)) return cachedDefaultDirs.music;
    if (IMAGE_TOOLS.has(toolId)) return cachedDefaultDirs.pictures;
    if (toolId === "pdf" || toolId.startsWith("pdf_")) return cachedDefaultDirs.documents;
    if (toolId.startsWith("ytdlp_")) return cachedDefaultDirs.downloads;
    return cachedDefaultDirs.videos;
  }

  const base = (clean || LEGACY_PLACEHOLDER_VIDEOS).replace(/[\\/]+$/, "");
  const sep = base.includes("\\") ? "\\" : "/";
  const home = base.replace(/[\\/](Videos|Music|Pictures|Documents|Downloads)$/i, "");

  if (AUDIO_TOOLS.has(toolId)) return `${home}${sep}Music`;
  if (IMAGE_TOOLS.has(toolId)) return `${home}${sep}Pictures`;
  if (toolId === "pdf" || toolId.startsWith("pdf_")) return `${home}${sep}Documents`;
  if (toolId.startsWith("ytdlp_")) return `${home}${sep}Downloads`;
  return `${home}${sep}Videos`;
}

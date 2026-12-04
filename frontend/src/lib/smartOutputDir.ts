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

export function getSmartOutputDirForTool(
  toolId: string,
  baseOutputDir: string,
): string {
  const base = (baseOutputDir || "C:\\Users\\User\\Videos").replace(/[\\/]+$/, "");
  const sep = base.includes("\\") ? "\\" : "/";
  const home = base.replace(/[\\/](Videos|Music|Pictures|Documents|Downloads)$/i, "");

  if (AUDIO_TOOLS.has(toolId)) return `${home}${sep}Music`;
  if (IMAGE_TOOLS.has(toolId)) return `${home}${sep}Pictures`;
  if (toolId === "pdf" || toolId.startsWith("pdf_")) return `${home}${sep}Documents`;
  return `${home}${sep}Videos`;
}

import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { listen, type UnlistenFn } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import type {
  AudioMetadataInfo,
  DefaultDirs,
  HardwareInfo,
  MediaInfo,
  PlaylistVideo,
  TauriEventMap,
  YtdlpArchiveInfo,
  YtdlpFormatsResult,
} from "@/types/tauri";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function toAssetUrl(filePath: string): string {
  if (!filePath) return "";
  if (
    filePath.startsWith("data:") ||
    filePath.startsWith("blob:") ||
    filePath.startsWith("http://") ||
    filePath.startsWith("https://") ||
    filePath.startsWith("asset:")
  ) {
    return filePath;
  }
  if (!isTauriRuntime()) return filePath;
  return convertFileSrc(filePath);
}

export async function listenTauriEvent<K extends keyof TauriEventMap>(
  event: K,
  handler: (payload: TauriEventMap[K]) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) {
    return () => {};
  }
  return listen<TauriEventMap[K]>(event, (e) => handler(e.payload));
}

export const tauriApi = {
  // File & System
  pickFile: (filterMode?: string) =>
    invoke<string | null>("pick_file", { filterMode: filterMode ?? null }),
  pickFiles: (filterMode?: string) =>
    invoke<string[]>("pick_files", { filterMode: filterMode ?? null }),
  pickFolder: (defaultPath?: string) =>
    invoke<string | null>("pick_folder", { defaultPath: defaultPath ?? null }),
  saveImageAs: (sourcePath: string, suggestedName?: string) =>
    invoke<string | null>("save_image_as", {
      sourcePath,
      suggestedName: suggestedName ?? null,
    }),
  checkFileExists: (filePath: string) =>
    invoke<boolean>("check_file_exists", { filePath }),
  checkFilesExist: (paths: string[]) =>
    invoke<string[]>("check_files_exist", { paths }),
  getDefaultDirs: () => invoke<DefaultDirs>("get_default_dirs"),
  readImageData: (filePath: string) =>
    invoke<string>("read_image_data", { filePath }),
  writeTempTextFile: (filename: string, content: string) =>
    invoke<string>("write_temp_text_file", { filename, content }),
  replaceFile: (sourceTemp: string, targetDest: string) =>
    invoke<void>("replace_file", { sourceTemp, targetDest }),
  openFile: (filePath: string) => invoke<void>("open_file", { filePath }),
  showInFolder: (filePath: string) =>
    invoke<void>("show_in_folder", { filePath }),
  sendSystemNotification: (title: string, body: string) =>
    invoke<void>("send_system_notification", { title, body }),
  isWindows10: () => invoke<boolean>("is_windows_10"),
  getHardwareInfo: () => invoke<HardwareInfo>("get_hardware_info"),
  probeHardwareAcceleration: () =>
    invoke<HardwareInfo>("probe_hardware_acceleration"),

  // Media Probing & Extraction
  getMediaInfo: (filePath: string) =>
    invoke<MediaInfo>("get_media_info", { filePath }),
  extractAlbumArt: (filePath: string) =>
    invoke<string>("extract_album_art", { filePath }),
  getAudioMetadata: (filePath: string) =>
    invoke<AudioMetadataInfo>("get_audio_metadata", { filePath }),
  prepareOggCoverMetadata: (imagePath: string) =>
    invoke<string>("prepare_ogg_cover_metadata", { imagePath }),
  extractAudioPeaks: (filePath: string, numSamples?: number) =>
    invoke<number[]>("extract_audio_peaks", {
      filePath,
      numSamples: numSamples ?? null,
    }),
  cancelAudioPeaks: () => invoke<void>("cancel_audio_peaks"),
  extractActionFrame: (filePath: string, durationSeconds?: number) =>
    invoke<string>("extract_action_frame", {
      filePath,
      durationSeconds: durationSeconds ?? null,
    }),
  extractTimelineThumbnails: (
    filePath: string,
    durationSeconds: number,
    count: number,
  ) =>
    invoke<string[]>("extract_timeline_thumbnails", {
      filePath,
      durationSeconds,
      count,
    }),
  extractTimelineFrame: (filePath: string, timestampSeconds: number) =>
    invoke<string>("extract_timeline_frame", { filePath, timestampSeconds }),
  fetchPlaylistVideos: (url: string) =>
    invoke<PlaylistVideo[]>("fetch_playlist_videos", { url }),
  listYtdlpFormats: (url: string, extraArgs?: string[]) =>
    invoke<YtdlpFormatsResult>("list_ytdlp_formats", {
      url,
      extraArgs: extraArgs ?? null,
    }),
  getYtdlpArchiveInfo: (archivePath: string) =>
    invoke<YtdlpArchiveInfo>("get_ytdlp_archive_info", { archivePath }),
  clearYtdlpArchive: (archivePath: string) =>
    invoke<void>("clear_ytdlp_archive", { archivePath }),

  // Jobs
  executeFfmpeg: (
    args: string[],
    durationSeconds?: number,
    ffmpegPath?: string,
    jobId?: string,
    cleanupPaths?: string[],
  ) =>
    invoke<string>("execute_ffmpeg", {
      args,
      durationSeconds: durationSeconds ?? null,
      ffmpegPath: ffmpegPath ?? null,
      jobId: jobId ?? null,
      cleanupPaths: cleanupPaths ?? null,
    }),
  executeYtdlp: (args: string[], jobId?: string) =>
    invoke<string>("execute_ytdlp", { args, jobId: jobId ?? null }),
  executeImageAi: (task: string, params: string, jobId?: string) =>
    invoke<string>("execute_image_ai", { task, params, jobId: jobId ?? null }),
  cancelFfmpeg: () => invoke<void>("cancel_ffmpeg"),
  cancelJob: () => invoke<void>("cancel_job"),
  isJobActive: () => invoke<boolean>("is_job_active"),
  forceExitApp: () => invoke<void>("force_exit_app"),

  // PDF
  renderPdfPages: (filePath: string) =>
    invoke<string[]>("render_pdf_pages", { filePath }),
  renderPdfPageRange: (
    filePath: string,
    startPage: number,
    endPage: number,
    scale?: number,
  ) =>
    invoke<string[]>("render_pdf_page_range", {
      filePath,
      startPage,
      endPage,
      scale: scale ?? null,
    }),
  getPdfInfo: (filePath: string) =>
    invoke<Record<string, unknown>>("get_pdf_info", { filePath }),
  installPdfDependencies: () => invoke<string>("install_pdf_dependencies"),

  // Tools Manager
  checkToolVersions: (force?: boolean) =>
    invoke<Record<string, string>>("check_tool_versions", { force: force ?? null }),
  updateTool: (toolName: string) =>
    invoke<string>("update_tool", { toolName }),
  deleteTool: (toolName: string) =>
    invoke<string>("delete_tool", { toolName }),
  openBinariesFolder: () => invoke<void>("open_binaries_folder"),
  cancelToolUpdate: () => invoke<string>("cancel_tool_update"),

  // Window
  setDecorations: (decorations: boolean) =>
    invoke<void>("set_decorations", { decorations }),
  setWindowBlur: (mode: string) => invoke<void>("set_window_blur", { mode }),
  minimizeWindow: () =>
    isTauriRuntime() ? getCurrentWindow().minimize() : Promise.resolve(),
  toggleMaximizeWindow: () =>
    isTauriRuntime() ? getCurrentWindow().toggleMaximize() : Promise.resolve(),
  closeWindow: () =>
    isTauriRuntime() ? getCurrentWindow().close() : Promise.resolve(),
};

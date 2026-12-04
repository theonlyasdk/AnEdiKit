export interface MediaInfo {
  file_path: string;
  file_name: string;
  duration_seconds: number;
  duration_string: string;
  resolution: string;
  video_codec: string;
  audio_codec: string;
  file_size_mb: number;
  file_size_formatted: string;
  bitrate_kbps: number;
  album_art_url?: string | null;
}

export interface AudioMetadataInfo {
  title: string;
  artist: string;
  album: string;
  album_artist: string;
  genre: string;
  year: string;
  track: string;
  total_tracks: string;
  disc: string;
  composer: string;
  comment: string;
  has_cover: boolean;
  cover_data_url?: string | null;
  raw_tags: Record<string, string>;
}

export interface ProgressPayload {
  time: string;
  eta?: string | null;
  fps: string;
  speed: string;
  bitrate: string;
  pct: number;
  playlist_item?: number | null;
  playlist_total?: number | null;
  current_item_title?: string | null;
}

export interface LogPayload {
  line: string;
}

export interface FinishPayload {
  success: boolean;
  exit_code: number;
  message: string;
}

export interface HardwareInfo {
  cpu_name?: string | null;
  nvidia_gpu?: string | null;
  intel_gpu?: string | null;
  amd_gpu?: string | null;
  default_recommended: string;
  nvenc_available: boolean;
  qsv_available: boolean;
  amf_available: boolean;
  d3d11va_available: boolean;
  videotoolbox_available: boolean;
}

export interface PlaylistVideo {
  index: number;
  id: string;
  title: string;
  url: string;
  duration?: number | null;
  duration_string?: string | null;
}

export interface ToolDownloadProgressPayload {
  tool_name: string;
  pct: number;
  downloaded?: string | null;
  total?: string | null;
  speed?: string | null;
  eta?: string | null;
}

export interface ToolExtractProgressPayload {
  tool_name: string;
  step: string;
  progress?: string | null;
}

export type TauriEventMap = {
  "ffmpeg-log": LogPayload;
  "ffmpeg-progress": ProgressPayload;
  "ffmpeg-finished": FinishPayload;
  "confirm-exit-requested": undefined;
  tool_download_progress: ToolDownloadProgressPayload;
  tool_extraction_progress: ToolExtractProgressPayload;
};

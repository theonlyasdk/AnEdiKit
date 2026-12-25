use serde::{Deserialize, Serialize};

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
pub struct MediaInfo {
    pub file_path: String,
    pub file_name: String,
    pub duration_seconds: f64,
    pub duration_string: String,
    pub resolution: String,
    pub video_codec: String,
    pub audio_codec: String,
    pub file_size_mb: f64,
    pub file_size_formatted: String,
    pub bitrate_kbps: u64,
    pub album_art_url: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
pub struct AudioMetadataInfo {
    pub title: String,
    pub artist: String,
    pub album: String,
    pub album_artist: String,
    pub genre: String,
    pub year: String,
    pub track: String,
    pub total_tracks: String,
    pub disc: String,
    pub composer: String,
    pub comment: String,
    pub has_cover: bool,
    pub cover_data_url: Option<String>,
    pub raw_tags: std::collections::HashMap<String, String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct ProgressPayload {
    pub job_id: Option<String>,
    pub time: String,
    pub eta: Option<String>,
    pub fps: String,
    pub speed: String,
    pub bitrate: String,
    pub pct: u32,
    pub playlist_item: Option<u32>,
    pub playlist_total: Option<u32>,
    pub current_item_title: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct LogPayload {
    pub job_id: Option<String>,
    pub line: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct ToolExtractProgressPayload {
    pub tool_name: String,
    pub step: String,
    pub progress: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct ToolDownloadProgressPayload {
    pub tool_name: String,
    pub pct: f32,
    pub downloaded: Option<String>,
    pub total: Option<String>,
    pub speed: Option<String>,
    pub eta: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
pub struct HardwareInfo {
    pub cpu_name: Option<String>,
    pub nvidia_gpu: Option<String>,
    pub intel_gpu: Option<String>,
    pub amd_gpu: Option<String>,
    pub default_recommended: String,
    pub nvenc_available: bool,
    pub qsv_available: bool,
    pub amf_available: bool,
    pub d3d11va_available: bool,
    pub videotoolbox_available: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct FinishPayload {
    pub job_id: Option<String>,
    pub success: bool,
    pub exit_code: i32,
    pub message: String,
    pub output_path: Option<String>,
    pub cancelled: bool,
    pub result_json: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
pub struct DefaultDirs {
    pub home: String,
    pub videos: String,
    pub music: String,
    pub pictures: String,
    pub documents: String,
    pub downloads: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct PlaylistVideo {
    pub index: usize,
    pub id: String,
    pub title: String,
    pub url: String,
    pub duration: Option<f64>,
    pub duration_string: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
pub struct ToolVersionsInfo {
    pub ytdlp_installed: String,
    pub deno_installed: String,
    pub ffmpeg_installed: String,
    pub ffprobe_installed: String,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct YtdlpFormatEntry {
    pub id: String,
    pub ext: String,
    pub resolution: String,
    pub note: String,
    pub is_storyboard: bool,
    pub is_video_only: bool,
    pub is_audio_only: bool,
}

#[derive(Serialize, Deserialize, Debug, Clone)]
pub struct YtdlpFormatsResult {
    pub url: String,
    pub formats: Vec<YtdlpFormatEntry>,
    pub raw_output: String,
    pub warnings: Vec<String>,
    pub error: Option<String>,
}

#[derive(Serialize, Deserialize, Debug, Clone, Default)]
pub struct YtdlpArchiveInfo {
    pub count: usize,
    pub ids: Vec<String>,
}

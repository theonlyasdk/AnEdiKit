// AnEdiKit - Command builders facade (API-preserving).
// Implementations live in ./commands/*.js; this module re-exports
// every public symbol plus the buildCommandForTool dispatcher so all
// existing import paths keep working.

import {
  setCachedMediaProbe,
  getCachedMediaProbe,
  probeHasAudio,
  probeIsAudioOnly,
} from "./commands/probe_cache.js";
import {
  isAudioPath,
  audioCodecToContainer,
  resolveDestinationPath,
  formatSecondsToTimestamp,
  parseTimestampToSeconds,
} from "./commands/path_helpers.js";
import {
  setDetectedHardware,
  getResolvedHwaccel,
  mapHardwareEncoder,
  getHwaccelInputArgs,
  applyVideoEncoderOptions,
} from "./commands/hwaccel.js";
import {
  buildConvertCommand,
  buildAudioExtractCommand,
  buildTrimCommand,
  buildCompressCommand,
  buildCompressAudioCommand,
  buildAudioTagsCommand,
  buildLoopDurationCommand,
  buildMergeCommand,
  buildMuteReplaceCommand,
  buildGifFramesCommand,
  buildCustomCommand,
} from "./commands/video_builders.js";
import {
  appendGlobalYtDlpArgs,
  normalizeYtDlpTemplate,
  sanitizePlaylistItems,
  appendYtDlpFilenameSafety,
  resolveYtDlpOutputDir,
  resolveYtDlpFilenameFormat,
  buildYtDlpVideoCommand,
  buildYtDlpAudioCommand,
  buildYtDlpPlaylistCommand,
  buildYtDlpSubtitlesCommand,
  getPlaylistArchivePath,
} from "./commands/ytdlp_builders.js";
import {
  buildSpeedMotionCommand,
  buildAspectCropCommand,
  buildStabilizeCommand,
  buildNormalizeCommand,
} from "./commands/filter_builders.js";
export {
  setCachedMediaProbe,
  getCachedMediaProbe,
  probeHasAudio,
  probeIsAudioOnly,
  isAudioPath,
  audioCodecToContainer,
  resolveDestinationPath,
  formatSecondsToTimestamp,
  parseTimestampToSeconds,
  setDetectedHardware,
  getResolvedHwaccel,
  mapHardwareEncoder,
  getHwaccelInputArgs,
  applyVideoEncoderOptions,
  buildConvertCommand,
  buildAudioExtractCommand,
  buildTrimCommand,
  buildCompressCommand,
  buildCompressAudioCommand,
  buildAudioTagsCommand,
  buildLoopDurationCommand,
  buildMergeCommand,
  buildMuteReplaceCommand,
  buildGifFramesCommand,
  buildCustomCommand,
  appendGlobalYtDlpArgs,
  normalizeYtDlpTemplate,
  sanitizePlaylistItems,
  appendYtDlpFilenameSafety,
  resolveYtDlpOutputDir,
  resolveYtDlpFilenameFormat,
  buildYtDlpVideoCommand,
  buildYtDlpAudioCommand,
  buildYtDlpPlaylistCommand,
  buildYtDlpSubtitlesCommand,
  getPlaylistArchivePath,
  buildSpeedMotionCommand,
  buildAspectCropCommand,
  buildStabilizeCommand,
  buildNormalizeCommand,
};

// Re-export Image & AI commands from image_commands.js
export {
  resolveImageAiDestinationPath,
  buildBgRemoverCommand,
  buildAiUpscalerCommand,
  buildVectorizerCommand,
  buildRestoreDenoiseCommand,
  buildIconGeneratorCommand,
  buildMetadataCleanerCommand,
} from "./image_commands.js";

import {
  buildBgRemoverCommand,
  buildAiUpscalerCommand,
  buildVectorizerCommand,
  buildRestoreDenoiseCommand,
  buildIconGeneratorCommand,
  buildMetadataCleanerCommand,
} from "./image_commands.js";

export function buildCommandForTool(
  toolId,
  inputFile,
  outputDir,
  settings = {},
  extraParams = {},
) {
  switch (toolId) {
    case "all_tools":
    case "pdf_organize":
    case "pdf_optimize":
    case "pdf_to":
    case "pdf_from":
    case "pdf_edit":
    case "pdf_security":
    case "pdf_intelligence":
      return null;
    case "convert":
      return buildConvertCommand(inputFile, outputDir, settings, extraParams);
    case "extract_audio":
      return buildAudioExtractCommand(inputFile, outputDir, settings, extraParams);
    case "trim":
      return buildTrimCommand(inputFile, outputDir, settings, extraParams);
    case "speed_motion":
      return buildSpeedMotionCommand(inputFile, outputDir, settings, extraParams.durationSec ?? null, extraParams);
    case "aspect_crop":
      return buildAspectCropCommand(inputFile, outputDir, settings, extraParams.durationSec ?? null, extraParams);
    case "stabilize":
      return buildStabilizeCommand(inputFile, outputDir, settings, extraParams.durationSec ?? null, extraParams);
    case "loop_duration":
      return buildLoopDurationCommand(inputFile, outputDir, settings, extraParams);
    case "normalize":
      return buildNormalizeCommand(inputFile, outputDir, settings, extraParams.durationSec ?? null, extraParams);
    case "compress":
      return buildCompressCommand(inputFile, outputDir, settings, extraParams);
    case "compress_audio":
      return buildCompressAudioCommand(inputFile, outputDir, settings, extraParams);
    case "audio_tags":
      return buildAudioTagsCommand(inputFile, outputDir, settings, extraParams);
    case "merge":
      return buildMergeCommand(extraParams.mergeFiles || [], outputDir, settings, extraParams.concatListPath, extraParams);
    case "mute_replace":
      return buildMuteReplaceCommand(inputFile, outputDir, settings, extraParams);
    case "gif_frames":
      return buildGifFramesCommand(inputFile, outputDir, settings, extraParams);
    case "bg_remover":
      return buildBgRemoverCommand(inputFile, outputDir, settings, extraParams);
    case "ai_upscaler":
      return buildAiUpscalerCommand(inputFile, outputDir, settings, extraParams);
    case "vectorizer":
      return buildVectorizerCommand(inputFile, outputDir, settings, extraParams);
    case "restore_denoise":
      return buildRestoreDenoiseCommand(inputFile, outputDir, settings, extraParams);
    case "icon_generator":
      return buildIconGeneratorCommand(inputFile, outputDir, settings, extraParams);
    case "metadata_cleaner":
      return buildMetadataCleanerCommand(inputFile, outputDir, settings, extraParams);
    case "custom":
      return buildCustomCommand(inputFile, outputDir, settings, extraParams);
    case "ytdlp_video":
      return buildYtDlpVideoCommand(extraParams.url, outputDir, settings, extraParams);
    case "ytdlp_audio":
      return buildYtDlpAudioCommand(extraParams.url, outputDir, settings, extraParams);
    case "ytdlp_playlist":
      return buildYtDlpPlaylistCommand(extraParams.url, outputDir, settings, extraParams.selectedIndices, extraParams);
    case "ytdlp_subtitles":
      return buildYtDlpSubtitlesCommand(extraParams.url, outputDir, settings, extraParams);
    default:
      return buildConvertCommand(inputFile, outputDir, settings, extraParams);
  }
}

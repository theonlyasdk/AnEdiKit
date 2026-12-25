// AnEdiKit - Per-tool ffmpeg command builders (video/audio/queue).
import { getCachedMediaProbe, probeHasAudio, probeIsAudioOnly } from "./probe_cache.js";
import {
  isAudioPath,
  audioCodecToContainer,
  resolveDestinationPath,
  parseTimestampToSeconds,
  readOpt,
  readSelectOpt,
  getOverwriteArg,
} from "./path_helpers.js";
import { getResolvedHwaccel, getHwaccelInputArgs, applyVideoEncoderOptions } from "./hwaccel.js";

export function buildConvertCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output";

  const container = readSelectOpt(options, "cvt-container", "mp4");
  const scale = readSelectOpt(options, "cvt-scale", "original");

  const dst = resolveDestinationPath(`${baseName}_converted.${container}`, settings, src, options);

  // Overwrite flag
  args.push(getOverwriteArg(extraParams));

  // Hardware acceleration (only for standard video formats, not GIF)
  const hwChoice = getResolvedHwaccel(settings);
  if (container !== "gif" && container !== "webp") {
    args.push(...getHwaccelInputArgs(hwChoice));
  }

  // Encoding threads
  const threads = settings.threads || "0";
  if (threads !== "0") {
    args.push("-threads", threads);
  }

  // Input file
  args.push("-i", src);

  if (container === "gif") {
    const fps = readSelectOpt(options, "cvt-gif-fps", "15");
    const quality = readSelectOpt(options, "cvt-gif-quality", "palettegen");
    let scaleFilter = scale !== "original"
      ? (scale.includes(":") ? scale.split(":")[0] : scale)
      : "480";
    if (scaleFilter === "original") scaleFilter = "-1";

    if (quality === "palettegen") {
      args.push(
        "-vf",
        `fps=${fps},scale=${scaleFilter}:-1:flags=lanczos,split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse`,
      );
    } else {
      args.push("-vf", `fps=${fps},scale=${scaleFilter}:-1:flags=lanczos`);
    }
    args.push("-an");
  } else if (container === "webp") {
    const fps = readSelectOpt(options, "cvt-webp-fps", "24");
    const quality = readSelectOpt(options, "cvt-webp-quality", "75");
    let vfList = [`fps=${fps}`];
    if (scale !== "original") {
      const [w, h] = scale.split(":");
      vfList.push(`scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`);
    }
    args.push("-vf", vfList.join(","));
    args.push("-c:v", "libwebp", "-loop", "0");
    if (quality === "lossless") {
      args.push("-lossless", "1");
    } else {
      args.push("-q:v", quality);
    }
    args.push("-an");
  } else {
    const vcodec = readSelectOpt(options, "cvt-vcodec", "libx264");
    const acodec = readSelectOpt(options, "cvt-acodec", "aac");
    const crf = readSelectOpt(options, "cvt-crf", "23");
    const preset = readSelectOpt(options, "cvt-preset", "medium");

    // Video resolution filter
    if (scale !== "original") {
      const [w, h] = scale.split(":");
      args.push(
        "-vf",
        `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`,
      );
    }

    // Video Codec with hardware encoder mapping
    applyVideoEncoderOptions(args, vcodec, settings, { crf, preset });

    // Audio Codec
    if (acodec === "copy") {
      args.push("-c:a", "copy");
    } else {
      const audioCodecMap = {
        aac: "aac",
        mp3: "libmp3lame",
        opus: "libopus",
        flac: "flac",
      };
      const mappedAcodec = audioCodecMap[acodec] || "aac";
      args.push("-c:a", mappedAcodec);
      if (mappedAcodec !== "flac") {
        args.push("-b:a", "192k");
      }
    }
  }

  // Standard progress output for real-time tracking
  args.push("-progress", "pipe:1");
  args.push(dst);

  const fullString = `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`;

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    fullString,
  };
}


export function buildAudioExtractCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_audio";
  const fmt = readSelectOpt(options, "aud-format", "mp3");
  const bitrate = readSelectOpt(options, "aud-bitrate", "256k");
  const bitdepth = readSelectOpt(options, "aud-bitdepth", "16");
  const channels = readSelectOpt(options, "aud-channels", "original");
  const samplerate = readSelectOpt(options, "aud-samplerate", "original");
  const volume = readSelectOpt(options, "aud-volume", "none");

  // Stream Copy (-c:a copy) cannot remux into an incompatible container
  // (e.g. AAC/Opus/FLAC bitstreams into .mp3). Align the destination
  // extension with the source audio codec when it is known via probe.
  let outFmt = fmt;
  if (bitrate === "copy") {
    const srcCodec = extraParams?.mediaInfo?.audio_codec ?? getCachedMediaProbe(src)?.audioCodec;
    outFmt = (srcCodec && audioCodecToContainer(srcCodec)) || fmt;
  }

  const dst = resolveDestinationPath(`${baseName}_extracted.${outFmt}`, settings, src, options);

  args.push("-i", src);
  args.push("-vn");

  if (bitrate === "copy") {
    args.push("-c:a", "copy");
  } else {
    let codec = "libmp3lame";
    if (fmt === "wav") {
      codec = bitdepth === "24" ? "pcm_s24le" : bitdepth === "32" ? "pcm_f32le" : "pcm_s16le";
    } else if (fmt === "aiff") {
      codec = bitdepth === "24" ? "pcm_s24be" : bitdepth === "32" ? "pcm_f32be" : "pcm_s16be";
    } else if (fmt === "flac") {
      codec = "flac";
    } else {
      const codecMap = {
        mp3: "libmp3lame",
        m4a: "aac",
        ogg: "libvorbis",
        opus: "libopus",
        wma: "wmav2",
        ac3: "ac3",
        dts: "dca",
        amr: "libopencore_amrnb",
        mka: "flac",
        mp2: "mp2",
      };
      codec = codecMap[fmt] || "libmp3lame";
    }

    args.push("-c:a", codec);

    if (codec !== "flac" && !codec.startsWith("pcm_")) {
      args.push("-b:a", bitrate);
    }

    if (channels !== "original") {
      args.push("-ac", channels);
    }

    if (samplerate !== "original") {
      args.push("-ar", samplerate);
    }

    if (volume === "loudnorm") {
      args.push("-af", "loudnorm=I=-16:TP=-1.5:LRA=11");
    } else if (volume === "vol_3db") {
      args.push("-af", "volume=3dB");
    } else if (volume === "vol_6db") {
      args.push("-af", "volume=6dB");
    }
  }

  // Preserve metadata tags
  args.push("-map_metadata", "0");

  args.push("-progress", "pipe:1");
  args.push(dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildTrimCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_trimmed";
  const ext = (src.split(".").pop() || "mp4").toLowerCase();
  const isAudioOnly = ["mp3", "wav", "flac", "m4a", "ogg", "opus", "wma", "aiff"].includes(ext);

  const start = readOpt(options, "trim-start", "00:00:00.000").trim() || "00:00:00.000";
  const end = readOpt(options, "trim-end", "00:01:00.000").trim() || "00:01:00.000";
  const mode = readSelectOpt(options, "trim-mode", "copy");

  const dst = resolveDestinationPath(`${baseName}_trimmed.${ext}`, settings, src, options);

  if (start && start !== "00:00:00" && start !== "00:00:00.000") {
    args.push("-ss", start);
  }
  if (end) {
    args.push("-to", end);
  }
  args.push("-i", src);

  if (mode === "copy") {
    args.push("-c", "copy");
  } else {
    if (isAudioOnly) {
      args.push("-c:a", ext === "flac" ? "flac" : ext === "wav" ? "pcm_s16le" : "aac");
      if (ext !== "flac" && ext !== "wav") args.push("-b:a", "192k");
    } else {
      args.push("-c:v", "libx264", "-crf", "20", "-preset", "medium", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "192k");
    }
  }

  // Preserve metadata
  args.push("-map_metadata", "0");

  args.push("-progress", "pipe:1");
  args.push(dst);

  const startSec = parseTimestampToSeconds(start);
  const endSec = parseTimestampToSeconds(end);
  const duration = Math.max(1.0, endSec - startSec);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildCompressCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_compressed";

  const preset = readSelectOpt(options, "comp-preset", "discord");
  const customMb = parseFloat(readOpt(options, "comp-custom-mb", "24")) || 24;
  const scale = readSelectOpt(options, "comp-scale", "original");
  const vcodec = readSelectOpt(options, "comp-vcodec", "libx264");

  const probed = extraParams?.mediaInfo ?? getCachedMediaProbe(src);
  const probedDur = Number(probed?.duration_seconds ?? probed?.duration ?? NaN);
  const probedSizeMb = Number(probed?.file_size_mb ?? probed?.fileSizeMb ?? NaN);

  let durationSec = 120.0;
  let hasKnownDuration = false;
  if (Number.isFinite(probedDur) && probedDur > 0) {
    durationSec = probedDur;
    hasKnownDuration = true;
  } else if (!options) {
    const metaDurationEl = document.getElementById("meta-duration");
    if (metaDurationEl && metaDurationEl.textContent && metaDurationEl.textContent !== "--:--:--") {
      const parsedDur = parseTimestampToSeconds(metaDurationEl.textContent);
      if (parsedDur > 0) {
        durationSec = parsedDur;
        hasKnownDuration = true;
      }
    }
  }

  let srcSizeMb = 48.0;
  let hasKnownSize = false;
  if (Number.isFinite(probedSizeMb) && probedSizeMb > 0) {
    srcSizeMb = probedSizeMb;
    hasKnownSize = true;
  } else if (!options) {
    const metaSizeEl = document.getElementById("meta-size");
    if (metaSizeEl && metaSizeEl.textContent) {
      const parsedMb = parseFloat(metaSizeEl.textContent);
      if (!isNaN(parsedMb) && parsedMb > 0) {
        srcSizeMb = parsedMb;
        hasKnownSize = true;
      }
    }
  }

  let targetMb = 24;
  if (preset === "discord") targetMb = 24;
  else if (preset === "discord_nitro") targetMb = 500;
  else if (preset === "whatsapp") targetMb = 15;
  else if (preset === "email") targetMb = options ? 10 : 20;
  else if (preset === "reduce_50") targetMb = Math.max(1, Math.round(srcSizeMb * 0.5));
  else if (preset === "reduce_75") targetMb = Math.max(1, Math.round(srcSizeMb * 0.25));
  else if (preset === "custom") targetMb = customMb;

  const audioBitrateK = targetMb <= 15 ? 64 : 96;
  // 5% margin for container overhead
  const totalBitrateK = Math.floor((targetMb * 8192 * 0.95) / Math.max(1.0, durationSec));
  const videoBitrateK = Math.max(60, totalBitrateK - audioBitrateK);

  if (!options) {
    const estTarget = document.getElementById("comp-est-target");
    const estVBitrate = document.getElementById("comp-est-vbitrate");
    const estABitrate = document.getElementById("comp-est-abitrate");
    if (estTarget) estTarget.textContent = `${targetMb} MB`;
    if (estVBitrate) estVBitrate.textContent = `~${videoBitrateK.toLocaleString()} kbps`;
    if (estABitrate) estABitrate.textContent = `${audioBitrateK} kbps`;
  }

  const dst = resolveDestinationPath(`${baseName}_compressed.mp4`, settings, src, options);

  const hwChoice = getResolvedHwaccel(settings);
  args.push(...getHwaccelInputArgs(hwChoice));

  args.push("-i", src);

  // Resolution Filter
  if (scale !== "original") {
    const [w, h] = scale.split(":");
    args.push(
      "-vf",
      `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2`,
    );
  }

  // Video Codec & Bitrate Budgeting with hardware encoder mapping
  applyVideoEncoderOptions(args, vcodec, settings, {
    bitrate: `${videoBitrateK}k`,
    maxrate: `${Math.round(videoBitrateK * 1.4)}k`,
    bufsize: `${videoBitrateK * 2}k`,
    preset: "medium",
  });

  // Audio Codec
  args.push("-c:a", "aac");
  args.push("-b:a", `${audioBitrateK}k`);

  // Preserve metadata
  args.push("-map_metadata", "0");

  args.push("-progress", "pipe:1");
  args.push(dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration: durationSec,
    estimate: {
      targetMb,
      videoBitrateK,
      audioBitrateK,
      hasKnownDuration,
      hasKnownSize,
    },
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildCompressAudioCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Music\\audio_sample.mp3";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_compressed_audio";

  const preset = readSelectOpt(options, "comp-aud-preset", "discord");
  const customMb = parseFloat(readOpt(options, "comp-aud-custom-mb", "5")) || 5;
  const format = readSelectOpt(options, "comp-aud-format", "opus");
  const bitrateSelect = readSelectOpt(options, "comp-aud-bitrate", "auto");
  const channels = readSelectOpt(options, "comp-aud-channels", "original");
  const sampleRate = readSelectOpt(options, "comp-aud-samplerate", "original");

  const probed = extraParams?.mediaInfo ?? getCachedMediaProbe(src);
  const probedDur = Number(probed?.duration_seconds ?? probed?.duration ?? NaN);
  const probedSizeMb = Number(probed?.file_size_mb ?? probed?.fileSizeMb ?? NaN);

  let durationSec = 180.0;
  let hasKnownDuration = false;
  if (Number.isFinite(probedDur) && probedDur > 0) {
    durationSec = probedDur;
    hasKnownDuration = true;
  } else if (!options) {
    const metaDurationEl = document.getElementById("meta-duration");
    if (metaDurationEl && metaDurationEl.textContent && metaDurationEl.textContent !== "--:--:--") {
      const parsedDur = parseTimestampToSeconds(metaDurationEl.textContent);
      if (parsedDur > 0) {
        durationSec = parsedDur;
        hasKnownDuration = true;
      }
    }
  }

  let srcSizeMb = 15.0;
  let hasKnownSize = false;
  if (Number.isFinite(probedSizeMb) && probedSizeMb > 0) {
    srcSizeMb = probedSizeMb;
    hasKnownSize = true;
  } else if (!options) {
    const metaSizeEl = document.getElementById("meta-size");
    if (metaSizeEl && metaSizeEl.textContent) {
      const parsedMb = parseFloat(metaSizeEl.textContent);
      if (!isNaN(parsedMb) && parsedMb > 0) {
        srcSizeMb = parsedMb;
        hasKnownSize = true;
      }
    }
  }

  let targetMb = 5;
  let targetBitrateK = 64;

  if (preset === "discord") {
    if (options) {
      targetMb = 24;
      targetBitrateK = Math.min(320, Math.max(16, Math.floor((targetMb * 8192 * 0.95) / Math.max(1.0, durationSec))));
    } else {
      targetBitrateK = 64;
    }
  } else if (preset === "whatsapp") {
    if (options) {
      targetMb = 15;
      targetBitrateK = Math.min(320, Math.max(16, Math.floor((targetMb * 8192 * 0.95) / Math.max(1.0, durationSec))));
    } else {
      targetBitrateK = 32;
    }
  } else if (preset === "email") {
    targetMb = options ? 10 : 5;
    targetBitrateK = Math.min(192, Math.max(16, Math.floor((targetMb * 8192 * 0.95) / Math.max(1.0, durationSec))));
  } else if (preset === "reduce_50") {
    targetMb = Math.max(0.5, Math.round(srcSizeMb * 0.5 * 10) / 10);
    targetBitrateK = Math.min(192, Math.max(16, Math.floor((targetMb * 8192 * 0.95) / Math.max(1.0, durationSec))));
  } else if (preset === "reduce_75") {
    targetMb = Math.max(0.2, Math.round(srcSizeMb * 0.25 * 10) / 10);
    targetBitrateK = Math.min(128, Math.max(16, Math.floor((targetMb * 8192 * 0.95) / Math.max(1.0, durationSec))));
  } else if (preset === "custom_mb" || preset === "custom") {
    targetMb = customMb;
    targetBitrateK = Math.min(320, Math.max(16, Math.floor((targetMb * 8192 * 0.95) / Math.max(1.0, durationSec))));
  } else if (preset === "custom_bitrate") {
    targetBitrateK = bitrateSelect !== "auto" ? parseInt(bitrateSelect, 10) || 64 : 64;
  }

  // If user explicitly selected a bitrate (not auto)
  if (bitrateSelect !== "auto") {
    targetBitrateK = parseInt(bitrateSelect, 10) || targetBitrateK;
  }

  // Recalculate targetMb dynamically based on bitrate, channels, sample rate and format
  if (format === "flac") {
    const channelRatio = channels === "1" ? 0.5 : 1.0;
    const rateRatio = sampleRate !== "original" ? Math.min(1.0, parseInt(sampleRate, 10) / 48000) : 1.0;
    targetMb = Math.round(srcSizeMb * 0.6 * channelRatio * rateRatio * 100) / 100 || 0.5;
    targetBitrateK = Math.round((targetMb * 8192) / Math.max(1.0, durationSec));
  } else {
    targetMb = Math.round(((targetBitrateK * durationSec) / 8192) * 100) / 100 || 0.1;
  }

  if (!options) {
    const estTarget = document.getElementById("comp-aud-est-target");
    const estBitrate = document.getElementById("comp-aud-est-bitrate");
    const estCodec = document.getElementById("comp-aud-est-codec");
    if (estTarget) estTarget.textContent = `${targetMb} MB`;
    if (estBitrate) estBitrate.textContent = format === "flac" ? `~${targetBitrateK} kbps (Lossless)` : `${targetBitrateK} kbps`;
    if (estCodec) {
      const codecNames = {
        opus: "Opus",
        mp3: "MP3 (LAME)",
        m4a: "AAC (M4A)",
        ogg: "OGG Vorbis",
        flac: "FLAC",
      };
      estCodec.textContent = codecNames[format] || format.toUpperCase();
    }
  }

  let ext = format;
  if (format === "opus") ext = "opus";
  else if (format === "mp3") ext = "mp3";
  else if (format === "m4a") ext = "m4a";
  else if (format === "ogg") ext = "ogg";
  else if (format === "flac") ext = "flac";

  const dst = resolveDestinationPath(`${baseName}_compressed.${ext}`, settings, src, options);

  args.push("-i", src);

  if (format === "opus") {
    args.push("-c:a", "libopus", "-b:a", `${targetBitrateK}k`);
    args.push("-vbr", "on", "-compression_level", "10");
  } else if (format === "mp3") {
    args.push("-c:a", "libmp3lame", "-b:a", `${targetBitrateK}k`);
  } else if (format === "m4a") {
    args.push("-c:a", "aac", "-b:a", `${targetBitrateK}k`);
  } else if (format === "ogg") {
    args.push("-c:a", "libvorbis", "-b:a", `${targetBitrateK}k`);
  } else if (format === "flac") {
    args.push("-c:a", "flac", "-compression_level", "8");
  }

  if (channels === "1") {
    args.push("-ac", "1");
  } else if (channels === "2") {
    args.push("-ac", "2");
  }

  if (sampleRate !== "original") {
    args.push("-ar", sampleRate);
  }

  args.push("-map_metadata", "0");
  args.push("-progress", "pipe:1");
  args.push(dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration: durationSec,
    estimate: {
      targetMb,
      audioBitrateK: targetBitrateK,
      hasKnownDuration,
      hasKnownSize,
    },
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildAudioTagsCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const src = inputFile || "C:\\Users\\User\\Music\\audio_sample.mp3";
  const ext = (src.split(".").pop() || "mp3").toLowerCase();
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_tagged";

  const defaultOutName = `${baseName}_tagged.${ext}`;
  const dst = extraParams.customOutPath || resolveDestinationPath(defaultOutName, settings, src, options);

  const title = extraParams.title !== undefined ? extraParams.title : readOpt(options, "tag-title", "").trim();
  const artist = extraParams.artist !== undefined ? extraParams.artist : readOpt(options, "tag-artist", "").trim();
  const album = extraParams.album !== undefined ? extraParams.album : readOpt(options, "tag-album", "").trim();
  const albumArtist = extraParams.albumArtist !== undefined ? extraParams.albumArtist : readOpt(options, "tag-album-artist", "").trim();
  const track = extraParams.track !== undefined ? extraParams.track : readOpt(options, "tag-track", "").trim();
  const totalTracks = extraParams.totalTracks !== undefined ? extraParams.totalTracks : readOpt(options, "tag-total-tracks", "").trim();
  const disc = extraParams.disc !== undefined ? extraParams.disc : readOpt(options, "tag-disc", "").trim();
  const year = extraParams.year !== undefined ? extraParams.year : readOpt(options, "tag-year", "").trim();
  const genre = extraParams.genre !== undefined ? extraParams.genre : readOpt(options, "tag-genre", "").trim();
  const composer = extraParams.composer !== undefined ? extraParams.composer : readOpt(options, "tag-composer", "").trim();
  const comment = extraParams.comment !== undefined ? extraParams.comment : readOpt(options, "tag-comment", "").trim();

  const coverAction = extraParams.coverAction || "keep";
  const coverPath = extraParams.coverPath || "";
  const tempOggMetaPath = extraParams.tempOggMetaPath || "";

  const args = [getOverwriteArg(extraParams), "-i", src];

  if (coverAction === "replace" && coverPath) {
    if (ext === "ogg" && tempOggMetaPath) {
      args.push("-i", tempOggMetaPath, "-map", "0:a", "-map_metadata", "1", "-c:a", "copy");
    } else if (ext === "mp3") {
      args.push(
        "-i", coverPath,
        "-map", "0:a",
        "-map", "1",
        "-c:a", "copy",
        "-c:v", "mjpeg",
        "-id3v2_version", "3",
        "-metadata:s:v", "title=Album cover",
        "-metadata:s:v", "comment=Cover (front)",
        "-disposition:v:0", "attached_pic"
      );
    } else if (ext === "m4a" || ext === "mp4" || ext === "m4b") {
      args.push(
        "-i", coverPath,
        "-map", "0:a",
        "-map", "1",
        "-c:a", "copy",
        "-c:v", "copy",
        "-disposition:v:0", "attached_pic"
      );
    } else if (ext === "flac") {
      args.push(
        "-i", coverPath,
        "-map", "0:a",
        "-map", "1",
        "-c:a", "copy",
        "-c:v", "mjpeg",
        "-disposition:v:0", "attached_pic"
      );
    } else {
      args.push(
        "-i", coverPath,
        "-map", "0:a",
        "-map", "1",
        "-c:a", "copy",
        "-c:v", "copy",
        "-disposition:v:0", "attached_pic"
      );
    }
  } else if (coverAction === "remove") {
    args.push("-map", "0:a", "-c:a", "copy");
    if (ext === "mp3") {
      args.push("-id3v2_version", "3");
    }
  } else {
    args.push("-map", "0", "-c", "copy");
    if (ext === "mp3") {
      args.push("-id3v2_version", "3");
    }
  }

  // Set or clear tags
  args.push("-metadata", `title=${title}`);
  args.push("-metadata", `artist=${artist}`);
  args.push("-metadata", `album=${album}`);
  args.push("-metadata", `album_artist=${albumArtist}`);
  args.push("-metadata", `genre=${genre}`);

  if (year) {
    args.push("-metadata", `date=${year}`);
    if (ext === "mp3") {
      args.push("-metadata", `year=${year}`);
    }
  } else {
    args.push("-metadata", "date=");
    if (ext === "mp3") args.push("-metadata", "year=");
  }

  if (track || totalTracks) {
    const trackVal = totalTracks ? `${track || "1"}/${totalTracks}` : track;
    args.push("-metadata", `track=${trackVal}`);
  } else {
    args.push("-metadata", "track=");
  }

  args.push("-metadata", `disc=${disc}`);
  args.push("-metadata", `composer=${composer}`);
  args.push("-metadata", `comment=${comment}`);

  args.push("-progress", "pipe:1");
  args.push(dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildLoopDurationCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\sample.mp4";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_looped";

  const mode = readSelectOpt(options, "loop-mode", "duration");
  const engine = readSelectOpt(options, "loop-engine", "copy");
  const audioMode = readSelectOpt(options, "loop-audio-mode", "keep");
  const container = readSelectOpt(options, "loop-container", "mp4");
  const vcodec = readSelectOpt(options, "loop-vcodec", "libx264");

  const probedDur = Number(extraParams?.mediaInfo?.duration_seconds ?? getCachedMediaProbe(src)?.duration ?? NaN);
  let srcDurationSec = 10.0;
  if (Number.isFinite(probedDur) && probedDur > 0) {
    srcDurationSec = probedDur;
  } else if (!options) {
    const metaDurationEl = document.getElementById("meta-duration");
    if (metaDurationEl && metaDurationEl.textContent && metaDurationEl.textContent !== "--:--:--") {
      srcDurationSec = parseTimestampToSeconds(metaDurationEl.textContent) || 10.0;
    }
  }

  let targetDurationSec = 3600;
  let loopCount = 10;

  if (mode === "duration") {
    const hh = parseInt(readOpt(options, "loop-target-hh", "0"), 10) || 0;
    const mm = parseInt(readOpt(options, "loop-target-mm", "0"), 10) || 0;
    const ss = parseInt(readOpt(options, "loop-target-ss", "0"), 10) || 0;
    targetDurationSec = Math.max(1, hh * 3600 + mm * 60 + ss);
    loopCount = Math.max(1, Math.ceil(targetDurationSec / Math.max(0.1, srcDurationSec)));

    args.push("-stream_loop", "-1", "-i", src);
    args.push("-t", String(targetDurationSec));
  } else {
    // Repeat count mode
    loopCount = parseInt(readOpt(options, "loop-repeat-count", "10"), 10) || 10;
    targetDurationSec = Math.round(srcDurationSec * loopCount);
    args.push("-stream_loop", String(Math.max(0, loopCount - 1)), "-i", src);
  }

  // Audio handling
  if (audioMode === "mute") {
    args.push("-an");
  }

  if (engine === "copy") {
    args.push("-c:v", "copy");
    if (audioMode !== "mute") {
      args.push("-c:a", "copy");
    }
  } else {
    // Re-encode
    applyVideoEncoderOptions(args, vcodec, settings, { crf: "23", preset: "medium" });
    if (audioMode !== "mute") {
      args.push("-c:a", "aac", "-b:a", "192k");
    }
  }

  const defaultFileName = `${baseName}_looped.${container}`;
  const dst = resolveDestinationPath(defaultFileName, settings, inputFile, options);

  args.push("-progress", "pipe:1", dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration: targetDurationSec,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildMergeCommand(mergeFiles = [], outputDir, settings = {}, concatListPath = null, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const rawEngine = readSelectOpt(options, "merge-engine", "concat_demuxer");
  const engine = rawEngine === "demuxer" ? "concat_demuxer" : rawEngine;
  const fmt = readSelectOpt(options, "merge-format", "mp4");
  const isAudioOnly = ["mp3", "wav", "flac", "m4a", "ogg"].includes(fmt);

  const firstFile = mergeFiles[0] || "merged_output";
  const baseName =
    firstFile
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "merged_output";

  const dst = resolveDestinationPath(`${baseName}_merged.${fmt}`, settings, firstFile, options);

  if (engine === "concat_demuxer" && concatListPath) {
    args.push("-f", "concat", "-safe", "0", "-i", concatListPath, "-c", "copy", "-map_metadata", "0");
  } else if (engine === "concat_demuxer") {
    args.push("-f", "concat", "-safe", "0", "-i", "concat_list.txt", "-c", "copy", "-map_metadata", "0");
  } else {
    // filter_complex re-encode concat. Every concat segment must expose the
    // same streams: referencing [i:a:0] for a silent input aborts FFmpeg with
    // "Stream specifier ':a:0' ... matches no streams". Consult the probe
    // cache (unknown inputs conservatively assume audio, i.e. legacy graph).
    const files = mergeFiles.length > 0 ? mergeFiles : ["clip1.mp4", "clip2.mp4"];
    files.forEach((f) => {
      args.push("-i", f);
    });

    const audioKnown = files.map((f) => probeHasAudio(f)); // true | false | null
    const isSilent = (i) => audioKnown[i] === false;
    const silentCount = audioKnown.filter((v) => v === false).length;

    const pushLavfiSilence = (durSec) => {
      // Returns the input index of an appended finite silence stream.
      args.push("-f", "lavfi", "-t", String(durSec), "-i", "anullsrc=channel_layout=stereo:sample_rate=48000");
      return args.filter((a) => a === "-i").length - 1;
    };

    const count = files.length;
    if (isAudioOnly) {
      // Concat audio segments; known-silent inputs contribute generated
      // silence of matching duration, or are skipped when duration is unknown.
      const segments = [];
      files.forEach((f, i) => {
        if (!isSilent(i)) {
          segments.push(`[${i}:a:0]`);
        } else {
          const dur = getCachedMediaProbe(f)?.duration;
          if (Number.isFinite(dur) && dur > 0) {
            segments.push(`[${pushLavfiSilence(dur)}:a:0]`);
          }
        }
      });
      const segCount = segments.length > 0 ? segments.length : count;
      const graph = segments.length > 0 ? segments.join("") : files.map((_, i) => `[${i}:a:0]`).join("");
      args.push("-filter_complex", `${graph}concat=n=${segCount}:v=0:a=1[outa]`, "-map", "[outa]");
      args.push("-c:a", fmt === "flac" ? "flac" : fmt === "wav" ? "pcm_s16le" : "aac");
      if (fmt !== "flac" && fmt !== "wav") args.push("-b:a", "192k");
    } else if (silentCount === 0) {
      const inputs = files.map((_, i) => `[${i}:v:0][${i}:a:0]`).join("");
      args.push("-filter_complex", `${inputs}concat=n=${count}:v=1:a=1[outv][outa]`, "-map", "[outv]", "-map", "[outa]");
      applyVideoEncoderOptions(args, "libx264", settings, { crf: "22", preset: "medium" });
      args.push("-c:a", "aac", "-b:a", "192k");
    } else if (silentCount === count) {
      // All inputs silent: video-only concat, no audio mapping at all.
      const inputs = files.map((_, i) => `[${i}:v:0]`).join("");
      args.push("-filter_complex", `${inputs}concat=n=${count}:v=1:a=0[outv]`, "-map", "[outv]");
      applyVideoEncoderOptions(args, "libx264", settings, { crf: "22", preset: "medium" });
    } else {
      // Mixed silent/sounding inputs: synthesize silence for silent segments
      // when durations are known; otherwise fall back to video-only concat
      // (drops audio but never crashes on stream specifiers).
      const durations = files.map((f) => getCachedMediaProbe(f)?.duration);
      const synthesizable = files.every((_, i) => !isSilent(i) || (Number.isFinite(durations[i]) && durations[i] > 0));
      if (synthesizable) {
        const segments = files.map((_, i) => {
          if (!isSilent(i)) return `[${i}:v:0][${i}:a:0]`;
          return `[${i}:v:0][${pushLavfiSilence(durations[i])}:a:0]`;
        }).join("");
        args.push("-filter_complex", `${segments}concat=n=${count}:v=1:a=1[outv][outa]`, "-map", "[outv]", "-map", "[outa]");
        applyVideoEncoderOptions(args, "libx264", settings, { crf: "22", preset: "medium" });
        args.push("-c:a", "aac", "-b:a", "192k");
      } else {
        const inputs = files.map((_, i) => `[${i}:v:0]`).join("");
        args.push("-filter_complex", `${inputs}concat=n=${count}:v=1:a=0[outv]`, "-map", "[outv]");
        applyVideoEncoderOptions(args, "libx264", settings, { crf: "22", preset: "medium" });
      }
    }
  }

  args.push("-progress", "pipe:1");
  args.push(dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildMuteReplaceCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_video";
  const ext = (src.split(".").pop() || "mp4").toLowerCase();

  const rawAction = readSelectOpt(options, "mute-action", "strip");
  const action = rawAction === "mute" ? "strip" : rawAction;
  const secondAudio =
    readOpt(options, "second-audio-path", "").trim() ||
    (options ? "" : "C:\\Users\\User\\Music\\background_audio.mp3");
  const rawVol = readOpt(options, "second-audio-vol", options ? "100" : "1.0");
  let vol = rawVol || "1.0";
  if (options && Object.prototype.hasOwnProperty.call(options, "second-audio-vol")) {
    const numVol = Number(rawVol);
    if (Number.isFinite(numVol)) {
      const ratio = numVol / 100;
      vol = Number.isInteger(ratio) ? ratio.toFixed(1) : String(ratio);
    }
  }

  let suffix = "_muted";
  if (action === "replace") suffix = "_audio_replaced";
  else if (action === "mix") suffix = "_audio_mixed";

  const dst = resolveDestinationPath(`${baseName}${suffix}.${ext}`, settings, src, options);

  let validationError = null;
  if ((action === "replace" || action === "mix") && !secondAudio) {
    validationError = "Select a secondary audio file to replace or mix audio.";
  }

  args.push("-i", src);

  if (action === "strip") {
    args.push("-an", "-c:v", "copy");
  } else if (action === "replace") {
    args.push("-i", secondAudio);
    args.push("-map", "0:v:0", "-map", "1:a:0");
    args.push("-c:v", "copy");
    args.push("-c:a", "aac", "-b:a", "192k");
    if (vol !== "1.0") {
      args.push("-af", `volume=${vol}`);
    }
    args.push("-shortest");
  } else if (action === "mix") {
    args.push("-i", secondAudio);
    // Mixing references [0:a]; a silent primary input has no audio stream and
    // FFmpeg would abort on the stream specifier. Fall back to the secondary
    // track alone (equivalent to replace for silent primaries).
    if (probeHasAudio(src) === false) {
      if (vol !== "1.0") {
        args.push("-filter_complex", `[1:a]volume=${vol}[a]`);
        args.push("-map", "0:v:0", "-map", "[a]");
      } else {
        args.push("-map", "0:v:0", "-map", "1:a:0");
      }
      args.push("-c:v", "copy");
      args.push("-c:a", "aac", "-b:a", "192k");
    } else {
      const filter =
        vol !== "1.0"
          ? `[1:a]volume=${vol}[bg];[0:a][bg]amix=inputs=2:duration=first[a]`
          : `[0:a][1:a]amix=inputs=2:duration=first[a]`;
      args.push("-filter_complex", filter);
      args.push("-map", "0:v:0", "-map", "[a]");
      args.push("-c:v", "copy");
      args.push("-c:a", "aac", "-b:a", "192k");
    }
  } else {
    validationError = `Unsupported mute/replace action: ${rawAction}`;
  }

  args.push("-map_metadata", "0");
  args.push("-progress", "pipe:1");
  args.push(dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    validationError,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildGifFramesCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_media";

  const rawMode = readSelectOpt(options, "gif-mode", "gif_hq");
  const mode = rawMode === "gif" ? "gif_hq" : rawMode === "frames" ? "frames_seq" : rawMode;
  const fps = readSelectOpt(options, "gif-fps", "15");
  const width = readSelectOpt(options, "gif-width", "480");
  const start = readOpt(options, "gif-start", "00:00:00.000").trim() || "00:00:00.000";
  const dur = parseFloat(readOpt(options, "gif-dur", "5")) || 5;
  const snapFmt = readSelectOpt(options, "gif-snap-fmt", "png");

  let dst = "";
  let durationSec = dur;
  let validationError = null;

  if (mode === "gif_hq") {
    dst = resolveDestinationPath(`${baseName}_animated.gif`, settings, src, options);
    if (start && start !== "00:00:00" && start !== "00:00:00.000") {
      args.push("-ss", start);
    }
    args.push("-t", dur.toString());
    args.push("-i", src);

    const scaleFilter = width === "original" || width === "-1" ? "" : `,scale=${width}:-1:flags=lanczos`;
    const filter = `[0:v]fps=${fps}${scaleFilter},split[s0][s1];[s0]palettegen=max_colors=256:reserve_transparent=0[p];[s1][p]paletteuse=dither=bayer:bayer_scale=3`;

    args.push("-filter_complex", filter);
  } else if (mode === "snapshot") {
    dst = resolveDestinationPath(`${baseName}_snapshot.${snapFmt}`, settings, src, options);
    durationSec = 1.0;
    if (start && start !== "00:00:00" && start !== "00:00:00.000") {
      args.push("-ss", start);
    }
    args.push("-i", src);
    args.push("-frames:v", "1");
    if (width !== "original" && width !== "-1") {
      args.push("-vf", `scale=${width}:-1:flags=lanczos`);
    }
  } else if (mode === "frames_seq") {
    dst = resolveDestinationPath(`${baseName}_frame_%04d.${snapFmt}`, settings, src, options);
    if (start && start !== "00:00:00" && start !== "00:00:00.000") {
      args.push("-ss", start);
    }
    if (dur > 0) {
      args.push("-t", dur.toString());
    }
    args.push("-i", src);
    args.push("-vf", `fps=${fps}${width !== "original" && width !== "-1" ? `,scale=${width}:-1:flags=lanczos` : ""}`);
  } else {
    validationError = `Unsupported GIF/Frames export mode: ${rawMode}`;
    if (!options) {
      throw new Error(validationError);
    }
  }

  args.push("-progress", "pipe:1");
  args.push(dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration: durationSec,
    validationError,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildCustomCommand(inputFile, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName =
    src
      .split(/[/\\]/)
      .pop()
      ?.replace(/\.[^/.]+$/, "") || "output_custom";

  const ext = readSelectOpt(options, "custom-ext", "mp4");
  const customArgsStr = readOpt(options, "custom-args", "").trim();
  const dst = resolveDestinationPath(`${baseName}_custom.${ext}`, settings, src, options);

  args.push("-i", src);

  if (customArgsStr) {
    const matches = customArgsStr.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g);
    if (matches) {
      matches.forEach((m) => {
        args.push(m.replace(/^['"]|['"]$/g, ""));
      });
    }
  }

  args.push("-progress", "pipe:1");
  args.push(dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}

// AnEdiKit - Filter-graph builders (speed/crop/stabilize/normalize).
import { probeIsAudioOnly } from "./probe_cache.js";
import {
  isAudioPath,
  resolveDestinationPath,
  readOpt,
  readSelectOpt,
  getOverwriteArg,
} from "./path_helpers.js";
import { getResolvedHwaccel, getHwaccelInputArgs, applyVideoEncoderOptions } from "./hwaccel.js";

function buildAtempoFilter(speed) {
  // Sanitize first: non-finite or non-positive speeds would spin the
  // halving/doubling loops below forever and freeze the tab. Clamp to the
  // UI slider range (0.25x–16x).
  let remaining = Number(speed);
  if (!Number.isFinite(remaining) || remaining <= 0) remaining = 2.0;
  remaining = Math.min(16, Math.max(0.25, remaining));
  const filters = [];
  while (remaining > 2.0) {
    filters.push("atempo=2.0");
    remaining /= 2.0;
  }
  while (remaining < 0.5) {
    filters.push("atempo=0.5");
    remaining /= 0.5;
  }
  filters.push(`atempo=${remaining.toFixed(4)}`);
  return filters.join(",");
}


export function buildSpeedMotionCommand(inputFile, outputDir, settings = {}, durationSec = null, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";

  const presetVal = readSelectOpt(options, "speed-preset", "2.0");
  let speed = 2.0;
  if (presetVal === "custom") {
    speed = parseFloat(readOpt(options, "speed-custom-val", "2.0")) || 2.0;
  } else {
    speed = parseFloat(presetVal) || 2.0;
  }
  if (speed <= 0) speed = 1.0;

  const audioMode = readSelectOpt(options, "speed-audio-mode", "atempo");
  const interpMode = readSelectOpt(options, "speed-interp", "none");
  const container = readSelectOpt(options, "speed-container", "mp4");

  const dst = resolveDestinationPath(`${baseName}_${speed}x.${container}`, settings, src, options);

  const hwChoice = getResolvedHwaccel(settings);
  args.push(...getHwaccelInputArgs(hwChoice));

  args.push("-i", src);

  // Video Filter
  const vFilters = [`setpts=${(1 / speed).toFixed(6)}*PTS`];
  if (interpMode === "blend") {
    vFilters.push("tblend=all_mode=average");
  } else if (interpMode === "minterpolate") {
    vFilters.push("minterpolate=mi_mode=mci:mc_mode=aobmc:search_param=8:scd=fdiff:fps=60");
  }

  // Audio filter handling
  if (audioMode === "strip") {
    args.push("-vf", vFilters.join(","), "-an");
  } else if (audioMode === "drop") {
    args.push("-vf", vFilters.join(","), "-c:a", "copy");
  } else {
    // Pitch corrected audio
    const atempoStr = buildAtempoFilter(speed);
    args.push("-filter_complex", `[0:v]${vFilters.join(",")}[v];[0:a]${atempoStr}[a]`, "-map", "[v]", "-map", "[a]");
  }

  applyVideoEncoderOptions(args, "libx264", settings, { crf: "22", preset: "medium" });
  if (audioMode === "atempo") {
    args.push("-c:a", "aac", "-b:a", "192k");
  }

  args.push("-progress", "pipe:1", dst);

  const newDur = durationSec ? durationSec / speed : null;

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration: newDur,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") || a.includes("[") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildAspectCropCommand(inputFile, outputDir, settings = {}, durationSec = null, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";

  const ratio = readSelectOpt(options, "crop-ratio", "9:16");
  const mode = readSelectOpt(options, "crop-mode", "center_crop");
  const crf = readSelectOpt(options, "crop-crf", "23");
  const container = readSelectOpt(options, "crop-container", "mp4");

  const dst = resolveDestinationPath(`${baseName}_${ratio.replace(":", "x")}.${container}`, settings, src, options);

  const hwChoice = getResolvedHwaccel(settings);
  args.push(...getHwaccelInputArgs(hwChoice));

  args.push("-i", src);

  // Ratio dimensions mapping
  let [rw, rh] = ratio.split(":").map((v) => parseFloat(v));
  if (!rw || !rh) { rw = 9; rh = 16; }

  if (mode === "center_crop") {
    args.push("-vf", `crop='min(iw,ih*(${rw}/${rh}))':'min(ih,iw*(${rh}/${rw}))'`);
    applyVideoEncoderOptions(args, "libx264", settings, { crf, preset: "medium" });
    args.push("-c:a", "copy");
  } else if (mode === "pad_black" || mode === "black_pad") {
    args.push("-vf", `pad='max(iw,ih*(${rw}/${rh}))':'max(ih,iw*(${rh}/${rw}))':(ow-iw)/2:(oh-ih)/2:black`);
    applyVideoEncoderOptions(args, "libx264", settings, { crf, preset: "medium" });
    args.push("-c:a", "copy");
  } else if (mode === "pad_blur" || mode === "blur_pad") {
    let targetW = 1080;
    let targetH = Math.round(targetW * (rh / rw));
    if (targetH % 2 !== 0) targetH++;
    args.push(
      "-filter_complex",
      `[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=increase,crop=${targetW}:${targetH},boxblur=20:5[bg];[0:v]scale=${targetW}:${targetH}:force_original_aspect_ratio=decrease[fg];[bg][fg]overlay=(W-w)/2:(H-h)/2[v]`,
      "-map", "[v]",
      "-map", "0:a?",
    );
    applyVideoEncoderOptions(args, "libx264", settings, { crf, preset: "medium" });
    args.push("-c:a", "copy");
  } else {
    let targetW = 1080;
    let targetH = Math.round(targetW * (rh / rw));
    if (targetH % 2 !== 0) targetH++;
    args.push("-vf", `scale=${targetW}:${targetH}`);
    applyVideoEncoderOptions(args, "libx264", settings, { crf, preset: "medium" });
    args.push("-c:a", "copy");
  }

  args.push("-progress", "pipe:1", dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration: durationSec,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") || a.includes("[") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildStabilizeCommand(inputFile, outputDir, settings = {}, durationSec = null, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";

  const smooth = readSelectOpt(options, "stab-smooth", "medium");
  const border = readSelectOpt(options, "stab-border", "crop");
  const container = readSelectOpt(options, "stab-container", "mp4");

  const dst = resolveDestinationPath(`${baseName}_stabilized.${container}`, settings, src, options);

  const hwChoice = getResolvedHwaccel(settings);
  args.push(...getHwaccelInputArgs(hwChoice));

  args.push("-i", src);

  let rx = 32;
  let ry = 32;
  if (smooth === "low" || smooth === "5") { rx = 16; ry = 16; }
  else if (smooth === "medium" || smooth === "10") { rx = 32; ry = 32; }
  else if (smooth === "high" || smooth === "tripod" || smooth === "20") { rx = 64; ry = 64; }
  else {
    const num = parseInt(smooth, 10);
    if (Number.isFinite(num) && num > 0) {
      const clamped = Math.max(8, Math.min(64, Math.round(num * 3.2)));
      rx = clamped;
      ry = clamped;
    }
  }

  let edgeStr = border === "black" ? "blank" : "mirror";
  let filterStr = `deshake=rx=${rx}:ry=${ry}:edge=${edgeStr}:blocksize=32:contrast=125:search=0`;
  if (border === "crop") {
    filterStr += ",crop=iw*0.92:ih*0.92,scale=iw:ih";
  }

  args.push("-vf", filterStr);
  applyVideoEncoderOptions(args, "libx264", settings, { crf: "20", preset: "medium" });
  args.push("-c:a", "copy", "-progress", "pipe:1", dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration: durationSec,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}


export function buildNormalizeCommand(inputFile, outputDir, settings = {}, durationSec = null, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const args = [getOverwriteArg(extraParams)];
  const src = inputFile || "C:\\Users\\User\\Videos\\input_sample.mp4";
  const baseName = src.split(/[/\\]/).pop()?.replace(/\.[^/.]+$/, "") || "output";

  const target = readSelectOpt(options, "norm-target", "spotify_youtube");
  const customLufs = readSelectOpt(options, "norm-custom-lufs", "-14");
  const tp = readSelectOpt(options, "norm-tp", "-1.0");
  const videoMode = readSelectOpt(options, "norm-video-mode", "copy");
  const acodec = readSelectOpt(options, "norm-acodec", "aac");

  // Pure-audio inputs have no video stream: `-c:v copy` fails and .mp4 is the
  // wrong container. Detect via probe (authoritative) with an extension
  // heuristic fallback, then emit audio-only output in a matching container.
  const probedAudioOnly = probeIsAudioOnly(src);
  const inputIsAudio = probedAudioOnly === true || (probedAudioOnly == null && isAudioPath(src));

  const acodecExt = acodec === "libmp3lame" ? "mp3" : acodec === "libopus" ? "opus" : acodec === "flac" ? "flac" : acodec === "pcm_s16le" ? "wav" : "m4a";

  let ext = "mp4";
  if (videoMode === "strip" || inputIsAudio) {
    ext = acodecExt;
  }

  const dst = resolveDestinationPath(`${baseName}_normalized.${ext}`, settings, src, options);

  args.push("-i", src);

  let afFilter = `loudnorm=I=-14:TP=${tp}:LRA=11`;
  if (target === "apple_podcast" || target === "-16") {
    afFilter = `loudnorm=I=-16:TP=${tp}:LRA=11`;
  } else if (target === "ebu_r128" || target === "-23") {
    afFilter = `loudnorm=I=-23:TP=${tp}:LRA=11`;
  } else if (target === "spotify_youtube" || target === "-14") {
    afFilter = `loudnorm=I=-14:TP=${tp}:LRA=11`;
  } else if (target === "custom") {
    const parsedLufs = parseFloat(customLufs);
    const safeLufs = Number.isFinite(parsedLufs) ? Math.max(-70, Math.min(-5, parsedLufs)) : -14;
    afFilter = `loudnorm=I=${safeLufs}:TP=${tp}:LRA=11`;
  } else if (target === "dynaudnorm") {
    afFilter = "dynaudnorm=f=150:g=15:p=0.95";
  } else if (target === "peak") {
    afFilter = "volume=0dB";
  } else {
    const parsedTarget = parseFloat(target);
    if (Number.isFinite(parsedTarget)) {
      const safeLufs = Math.max(-70, Math.min(-5, parsedTarget));
      afFilter = `loudnorm=I=${safeLufs}:TP=${tp}:LRA=11`;
    }
  }

  if (videoMode === "strip" || inputIsAudio) {
    args.push("-vn", "-af", afFilter, "-c:a", acodec);
  } else {
    if (videoMode === "reencode") {
      applyVideoEncoderOptions(args, "libx264", settings, { crf: "23", preset: "medium" });
    } else {
      args.push("-c:v", "copy");
    }
    args.push("-af", afFilter, "-c:a", acodec);
  }

  if (acodec === "aac" || acodec === "libmp3lame") {
    args.push("-b:a", "256k");
  }

  args.push("-progress", "pipe:1", dst);

  return {
    executable: "ffmpeg",
    args,
    destination: dst,
    duration: durationSec,
    fullString: `ffmpeg ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}

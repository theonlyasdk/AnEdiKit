// AnEdiKit - yt-dlp shared args + download command builders.
import { getLastYtDlpOutDir } from "../storage.js";
import { getSavedYtDlpFormat } from "../ytdlp_format.js";
import { readOpt, readSelectOpt, readBoolOpt } from "./path_helpers.js";

export function appendGlobalYtDlpArgs(args, settings = {}, targetUrl = "", options = null) {
  const hasFlag = (flag) => args.includes(flag);
  const customArgsPreview = settings.ytdlpCustomArgs ?? (options ? "" : document.getElementById("set-ytdlp-custom-args")?.value?.trim()) ?? "";

  const cookies = settings.ytdlpCookies || (options ? "none" : document.getElementById("set-ytdlp-cookies")?.value) || "none";
  if (cookies && cookies !== "none") {
    args.push("--cookies-from-browser", cookies);
  }

  const ratelimit = settings.ytdlpRateLimit || (options ? "none" : document.getElementById("set-ytdlp-ratelimit")?.value) || "none";
  if (ratelimit && ratelimit !== "none") {
    args.push("-r", ratelimit);
  }

  const sponsorblock = settings.ytdlpSponsorblock ?? (options ? false : document.getElementById("set-ytdlp-sponsorblock")?.checked);
  if (sponsorblock) {
    args.push("--sponsorblock-remove", "all");
  }

  const geoBypass = settings.ytdlpGeoBypass ?? (options ? true : document.getElementById("set-ytdlp-geo-bypass")?.checked) ?? true;
  if (geoBypass) {
    args.push("--geo-bypass");
  }

  // ytdlnis-inspired robustness defaults (avoid bot-check / fragile failures).
  // Only add when the user hasn't already overridden them via custom flags.
  if (!hasFlag("--retries") && !customArgsPreview.includes("--retries")) {
    args.push("--retries", "10");
  }
  if (!hasFlag("--fragment-retries") && !customArgsPreview.includes("--fragment-retries")) {
    args.push("--fragment-retries", "10");
  }
  if (!hasFlag("--socket-timeout") && !customArgsPreview.includes("--socket-timeout")) {
    args.push("--socket-timeout", "15");
  }
  if (!hasFlag("--compat-options") && !customArgsPreview.includes("manifest-filesize-approx")) {
    args.push("--compat-options", "manifest-filesize-approx");
  }
  if (!hasFlag("--extractor-args") && !customArgsPreview.includes("--extractor-args")) {
    const clients = /music\.youtube\.com/i.test(targetUrl || "") ? "android,ios" : "android,web";
    args.push("--extractor-args", `youtube:player_client=${clients}`);
  }
  if (!hasFlag("--no-mtime") && !hasFlag("--mtime") && !customArgsPreview.includes("--no-mtime")) {
    args.push("--no-mtime");
  }

  const customArgsStr = customArgsPreview;
  if (customArgsStr) {
    const matches = customArgsStr.match(/(?:[^\s"']+|"[^"]*"|'[^']*')+/g);
    if (matches) {
      matches.forEach((m) => {
        args.push(m.replace(/^['"]|['"]$/g, ""));
      });
    }
  }
}

export function normalizeYtDlpTemplate(fmt) {
  const fallback = "%(title)s [%(id)s].%(ext)s";
  let t = (fmt || "").trim() || fallback;
  t = t.replace(/(\.?\%\(ext\)s)+$/g, "");
  return `${t}.%(ext)s`;
}

export function sanitizePlaylistItems(raw) {
  if (!raw) return null;
  const s = raw.trim();
  if (!s || s.toLowerCase() === "all") return null;
  if (!/^[0-9,\-\:\s]+$/.test(s)) return null;
  const cleaned = s.replace(/\s+/g, "");
  if (!/[0-9]/.test(cleaned)) return null;
  return cleaned;
}

export function appendYtDlpFilenameSafety(args, outDir) {
  if (!args.includes("--restrict-filenames")) {
    args.push("--restrict-filenames");
  }
  if (!args.includes("--trim-filenames")) {
    const reserve = Math.max(0, (outDir || "").length);
    const limit = Math.max(64, 254 - reserve);
    args.push("--trim-filenames", String(Math.min(254, limit)));
  }
}

export function resolveYtDlpOutputDir(settings = {}, options = null) {
  if (settings.customOutputDir && settings.customOutputDir.trim()) {
    return settings.customOutputDir.trim();
  }
  if (!options) {
    const customOut = document.getElementById("ytdlp-output-dir")?.value?.trim();
    if (customOut) return customOut;
    const lastSaved = getLastYtDlpOutDir();
    if (lastSaved) return lastSaved;
  }
  return settings.outputDir || "C:\\Users\\User\\Downloads";
}

export function resolveYtDlpFilenameFormat(settings = {}, options = null) {
  if (options && typeof options["ytdlp-filename-format"] === "string" && options["ytdlp-filename-format"].trim()) {
    return options["ytdlp-filename-format"].trim();
  }
  if (!options) {
    const customFmt = document.getElementById("ytdlp-filename-format")?.value?.trim();
    if (customFmt) return customFmt;
  }
  return settings.ytdlpFilenameFormat || getSavedYtDlpFormat();
}

export function buildYtDlpVideoCommand(url, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const targetUrl = url || (!options ? document.getElementById("ytdlp-url-input")?.value?.trim() : "") || "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  const outDir = resolveYtDlpOutputDir(settings, options);
  const fmt = normalizeYtDlpTemplate(resolveYtDlpFilenameFormat(settings, options));
  const res = readSelectOpt(options, "dl-video-res", "best");
  const container = readSelectOpt(options, "dl-video-container", "mp4");
  const embedSubs = readBoolOpt(options, "dl-video-embed-subs", true);
  const embedThumb = readBoolOpt(options, "dl-video-embed-thumb", true);
  const embedMeta = readBoolOpt(options, "dl-video-embed-meta", true);

  const args = [];
  args.push("--no-playlist");

  if (res === "best") {
    args.push("-f", "bv*+ba/b");
    args.push("-S", `vcodec:h264,acodec:aac,ext:${container}`);
  } else {
    const h = parseInt(res, 10) || 1080;
    args.push("-f", `bv*[height<=${h}]+ba/b[height<=${h}]/b[height<=${h}]/b`);
    args.push("-S", `res:${h},vcodec:h264,acodec:aac,ext:${container}`);
  }

  args.push("--merge-output-format", container);

  if (embedSubs) {
    args.push("--embed-subs", "--write-subs", "--write-auto-subs");
    args.push("--sub-langs", "en.*-orig,en.*,.*-orig");
    args.push("--sub-format", "srt/best");
    args.push("--convert-subs", "srt");
  }
  if (embedThumb) {
    args.push("--embed-thumbnail", "--convert-thumbnails", "jpg");
  }
  if (embedMeta) {
    args.push("--embed-metadata", "--embed-chapters");
  }

  appendGlobalYtDlpArgs(args, settings, targetUrl, options);
  appendYtDlpFilenameSafety(args, outDir);

  args.push("-P", outDir);
  args.push("-o", fmt);
  args.push(targetUrl);

  return {
    executable: "yt-dlp",
    args,
    destination: outDir,
    fullString: `yt-dlp ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}

export function buildYtDlpAudioCommand(url, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const targetUrl = url || (!options ? document.getElementById("ytdlp-url-input")?.value?.trim() : "") || "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  const outDir = resolveYtDlpOutputDir(settings, options);
  const fmt = normalizeYtDlpTemplate(resolveYtDlpFilenameFormat(settings, options));
  const audioFmt = readSelectOpt(options, "dl-audio-fmt", "mp3");
  const quality = readSelectOpt(options, "dl-audio-quality", "0");
  const embedThumb = readBoolOpt(options, "dl-audio-embed-thumb", true);
  const embedMeta = readBoolOpt(options, "dl-audio-embed-meta", true);

  const args = ["-f", "ba/b", "-S", `acodec:${audioFmt},aext:${audioFmt}`, "--no-playlist", "-x", "--audio-format", audioFmt, "--audio-quality", quality];

  if (embedThumb) {
    args.push("--embed-thumbnail", "--convert-thumbnails", "jpg");
  }
  if (embedMeta) {
    args.push("--embed-metadata");
  }

  appendGlobalYtDlpArgs(args, settings, targetUrl, options);
  appendYtDlpFilenameSafety(args, outDir);

  args.push("-P", outDir);
  args.push("-o", fmt);
  args.push(targetUrl);

  return {
    executable: "yt-dlp",
    args,
    destination: outDir,
    fullString: `yt-dlp ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}

export function getPlaylistArchivePath(outDir, mode = "video") {
  const cleanDir = String(outDir || "").trim().replace(/[\\/]+$/, "");
  const sep = cleanDir.includes("\\") ? "\\" : "/";
  const safeMode = mode === "audio" ? "audio" : "video";
  return cleanDir ? `${cleanDir}${sep}.anedikit-archive-${safeMode}.txt` : `.anedikit-archive-${safeMode}.txt`;
}

export function buildYtDlpPlaylistCommand(url, outputDir, settings = {}, selectedIndices = null, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const targetUrl = url || (!options ? document.getElementById("ytdlp-url-input")?.value?.trim() : "") || "https://www.youtube.com/playlist?list=PL...";
  const outDir = resolveYtDlpOutputDir(settings, options);
  const fmt = normalizeYtDlpTemplate(resolveYtDlpFilenameFormat(settings, options));
  const mode = readSelectOpt(options, "dl-playlist-mode", "video");
  const items = readOpt(options, "dl-playlist-items", "all").trim() || "all";
  const autonumber = readBoolOpt(options, "dl-playlist-autonumber", true);
  const ignoreErrors = readBoolOpt(options, "dl-playlist-ignore-errors", true);
  const playlistFolder = readBoolOpt(options, "dl-playlist-folder", true);
  const skipDownloaded = readBoolOpt(options, "dl-playlist-skip-downloaded", true);

  const args = ["--yes-playlist", "--lazy-playlist", "-c"];

  if (ignoreErrors) {
    args.push("-i", "--no-abort-on-error");
  }

  if (skipDownloaded) {
    const archivePath =
      typeof extraParams?.archivePath === "string" && extraParams.archivePath.trim()
        ? extraParams.archivePath.trim()
        : getPlaylistArchivePath(outDir, mode);
    args.push("-w", "--download-archive", archivePath);
  }

  let validationError = null;
  if (selectedIndices && selectedIndices.length > 0) {
    const clean = selectedIndices
      .map((n) => parseInt(n, 10))
      .filter((n) => Number.isFinite(n) && n > 0)
      .join(",");
    if (clean) args.push("--playlist-items", clean);
  } else {
    const cleanItems = sanitizePlaylistItems(items);
    if (cleanItems) {
      args.push("--playlist-items", cleanItems);
    } else if (items && items.toLowerCase() !== "all") {
      const msg = `Invalid playlist range "${items}". Use e.g. 1-10, 15, 20-25 or "all".`;
      if (options || extraParams?.allowInvalidRange) {
        validationError = msg;
      } else {
        throw new Error(msg);
      }
    }
  }

  if (mode === "audio") {
    args.push("-f", "ba/b/best", "-x", "--audio-format", "mp3", "--audio-quality", "0", "--embed-thumbnail", "--convert-thumbnails", "jpg", "--embed-metadata");
  } else {
    args.push("-f", "bv*[height<=1080]+ba/b[height<=1080]/bv*+ba/b", "-S", "res:1080,vcodec:h264,acodec:aac,ext:mp4", "--merge-output-format", "mp4", "--embed-thumbnail", "--convert-thumbnails", "jpg", "--embed-metadata");
  }

  appendGlobalYtDlpArgs(args, settings, targetUrl, options);
  if (!args.includes("--retry-sleep")) {
    args.push("--retry-sleep", "http:exp=1:20", "--retry-sleep", "fragment:exp=1:20");
  }
  if (!args.includes("--sleep-interval") && !args.includes("--min-sleep-interval")) {
    args.push("--sleep-interval", "1", "--max-sleep-interval", "3");
  }
  appendYtDlpFilenameSafety(args, outDir);

  args.push("-P", outDir);

  const base = fmt.replace(/(\.?\%\(ext\)s)+$/g, "");
  const cleanBase = base.replace(/^%\(playlist_title\)s[\\/]/, "");
  const fileTemplate =
    autonumber && !cleanBase.includes("%(playlist_index)s")
      ? `%(playlist_index)s - ${cleanBase}`
      : cleanBase;

  if (playlistFolder && !cleanBase.includes("%(playlist_title)s")) {
    args.push("-o", `%(playlist_title)s/${fileTemplate}.%(ext)s`);
  } else {
    args.push("-o", `${fileTemplate}.%(ext)s`);
  }

  args.push(targetUrl);

  return {
    executable: "yt-dlp",
    args,
    destination: outDir,
    validationError,
    fullString: validationError ? "" : `yt-dlp ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}

export function buildYtDlpSubtitlesCommand(url, outputDir, settings = {}, extraParams = {}) {
  const options = extraParams?.options ?? null;
  const targetUrl = url || (!options ? document.getElementById("ytdlp-url-input")?.value?.trim() : "") || "https://www.youtube.com/watch?v=dQw4w9WgXcQ";
  const outDir = resolveYtDlpOutputDir(settings, options);
  const fmt = normalizeYtDlpTemplate(resolveYtDlpFilenameFormat(settings, options));
  const lang = readOpt(options, "dl-sub-lang", "en").trim() || "en";
  const subFmt = readSelectOpt(options, "dl-sub-fmt", "srt");
  const autoSubs = readBoolOpt(options, "dl-sub-auto", true);
  const downloadThumb = readBoolOpt(options, "dl-sub-thumb", true);
  const writeInfo = readBoolOpt(options, "dl-sub-info", false);

  const args = ["--skip-download", "-i"];

  const normLang = lang.toLowerCase() === "all" ? "all" : lang.replace(/\s+/g, "").replace(/,+/g, ",") || "en";
  args.push("--write-subs", "--sub-langs", normLang, "--sub-format", `${subFmt}/best`, "--convert-subs", subFmt);
  if (autoSubs) {
    args.push("--write-auto-subs");
  }
  if (downloadThumb) {
    args.push("--write-thumbnail", "--convert-thumbnails", "jpg");
  }
  if (writeInfo) {
    args.push("--write-info-json", "--write-description", "--no-clean-info-json");
  }

  appendGlobalYtDlpArgs(args, settings, targetUrl, options);
  appendYtDlpFilenameSafety(args, outDir);

  args.push("-P", outDir);
  args.push("-o", fmt);
  args.push(targetUrl);

  return {
    executable: "yt-dlp",
    args,
    destination: outDir,
    fullString: `yt-dlp ${args.map((a) => (a.includes(" ") ? `"${a}"` : a)).join(" ")}`,
  };
}

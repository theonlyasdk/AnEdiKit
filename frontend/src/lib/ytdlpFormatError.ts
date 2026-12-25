export interface FormatLogLine {
  line: string;
}

export interface FormatFinishLike {
  success: boolean;
  cancelled?: boolean;
}

export interface FormatUnavailableContext {
  isUnavailable: boolean;
  isSabrIssue: boolean;
  onlyImagesAvailable: boolean;
  isYoutube: boolean;
  hasForcedClient: boolean;
  failedVideoUrl: string;
  failedItemCount: number;
  denoStatus: "installed" | "missing" | "unknown";
  ytdlpOutdated: boolean;
  cookiesBrowser: string;
}

export interface RetryOverrideOptions {
  playerClient?: "default" | string;
  cookiesBrowser?: string;
  relaxFormat?: boolean;
  formatId?: string;
}

function stripOptionPair(
  args: string[],
  flag: string,
  predicate?: (val: string) => boolean,
): string[] {
  const out: string[] = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === flag && i + 1 < args.length) {
      const val = args[i + 1];
      if (!predicate || predicate(val)) {
        i += 1;
        continue;
      }
    }
    out.push(args[i]);
  }
  return out;
}

function insertBeforeUrl(args: string[], extra: string[]): string[] {
  if (extra.length === 0) return [...args];
  if (args.length === 0) return [...extra];
  const last = args[args.length - 1];
  const looksLikeUrlOrTarget =
    !last.startsWith("-") &&
    (/^https?:\/\//i.test(last) || args.length >= 2);
  if (looksLikeUrlOrTarget) {
    return [...args.slice(0, -1), ...extra, last];
  }
  return [...args, ...extra];
}

export function isFormatUnavailableError(
  logs: FormatLogLine[],
  finish: FormatFinishLike | null,
): boolean {
  if (!finish || finish.success || finish.cancelled) return false;
  return logs.some((entry) =>
    /requested format is not available/i.test(entry.line),
  );
}

export function extractFailedVideoUrl(
  logs: FormatLogLine[],
  fallbackUrl: string,
): string {
  for (const entry of logs) {
    const match = entry.line.match(
      /ERROR:\s*\[youtube\]\s*([a-zA-Z0-9_-]{6,})\s*:\s*Requested format is not available/i,
    );
    if (match?.[1]) {
      return `https://www.youtube.com/watch?v=${match[1]}`;
    }
  }
  return fallbackUrl;
}

export function analyzeFormatUnavailable({
  logs,
  finish,
  lastArgs,
  targetUrl,
  ytdlpCookies,
  denoVersion,
  ytdlpOutdated,
}: {
  logs: FormatLogLine[];
  finish: FormatFinishLike | null;
  lastArgs: string[];
  targetUrl: string;
  ytdlpCookies?: string;
  denoVersion?: string;
  ytdlpOutdated?: boolean;
}): FormatUnavailableContext {
  const isUnavailable = isFormatUnavailableError(logs, finish);
  const isSabrIssue = logs.some((e) =>
    /sabr-only streaming|some android client https formats have been skipped|only images are available/i.test(
      e.line,
    ),
  );
  const onlyImagesAvailable = logs.some((e) =>
    /only images are available for download/i.test(e.line),
  );
  const isYoutube =
    /youtube\.com|youtu\.be|music\.youtube\.com/i.test(targetUrl) ||
    logs.some((e) => /\[youtube/i.test(e.line));

  let hasForcedClient = false;
  for (let i = 0; i < lastArgs.length - 1; i++) {
    if (
      lastArgs[i] === "--extractor-args" &&
      /youtube:[^\s]*player_client=/i.test(lastArgs[i + 1])
    ) {
      hasForcedClient = true;
      break;
    }
  }

  const failedIds = new Set<string>();
  let genericFailures = 0;
  for (const entry of logs) {
    if (!/requested format is not available/i.test(entry.line)) continue;
    const m = entry.line.match(/\[[^\]]+\]\s*([^\s:]+)\s*:/);
    if (m?.[1]) {
      failedIds.add(m[1]);
    } else {
      genericFailures += 1;
    }
  }

  let denoStatus: "installed" | "missing" | "unknown" = "unknown";
  if (denoVersion !== undefined) {
    const norm = denoVersion.trim().toLowerCase();
    denoStatus =
      norm === "" || norm === "not found" || norm === "missing"
        ? "missing"
        : "installed";
  }

  return {
    isUnavailable,
    isSabrIssue,
    onlyImagesAvailable,
    isYoutube,
    hasForcedClient,
    failedVideoUrl: extractFailedVideoUrl(logs, targetUrl),
    failedItemCount: Math.max(failedIds.size, genericFailures),
    denoStatus,
    ytdlpOutdated: Boolean(ytdlpOutdated),
    cookiesBrowser: (ytdlpCookies && ytdlpCookies.trim()) || "none",
  };
}

export function buildRetryYtdlpArgs(
  baseArgs: string[],
  override: RetryOverrideOptions,
): string[] {
  let args = [...baseArgs];

  if (override.playerClient !== undefined) {
    args = stripOptionPair(args, "--extractor-args", (val) =>
      /youtube:[^\s]*player_client=/i.test(val),
    );
    if (override.playerClient !== "default") {
      args = insertBeforeUrl(args, [
        "--extractor-args",
        `youtube:player_client=${override.playerClient}`,
      ]);
    }
  }

  if (override.cookiesBrowser !== undefined) {
    args = stripOptionPair(args, "--cookies-from-browser");
    if (override.cookiesBrowser && override.cookiesBrowser !== "none") {
      args = insertBeforeUrl(args, [
        "--cookies-from-browser",
        override.cookiesBrowser,
      ]);
    }
  }

  if (override.formatId) {
    args = stripOptionPair(args, "-S");
    args = stripOptionPair(args, "--format-sort");
    args = stripOptionPair(args, "-f");
    args = stripOptionPair(args, "--format");
    args = insertBeforeUrl(args, ["-f", override.formatId]);
  } else if (override.relaxFormat) {
    const isAudioMode = args.includes("-x") || args.includes("--extract-audio");
    const relaxed = isAudioMode ? "ba/b/best" : "b/bv*+ba/best";
    args = stripOptionPair(args, "-S");
    args = stripOptionPair(args, "--format-sort");
    args = stripOptionPair(args, "-f");
    args = stripOptionPair(args, "--format");
    args = insertBeforeUrl(args, ["-f", relaxed]);
  }

  return args;
}

export function buildFormatListExtraArgs({
  baseArgs,
  clientMode,
  cookiesBrowser,
}: {
  baseArgs: string[];
  clientMode: "current" | "default" | "tv_safari";
  cookiesBrowser?: string;
}): string[] {
  const extra: string[] = [];

  if (clientMode === "current") {
    for (let i = 0; i < baseArgs.length - 1; i++) {
      if (baseArgs[i] === "--extractor-args") {
        extra.push("--extractor-args", baseArgs[i + 1]);
      }
    }
  } else if (clientMode === "tv_safari") {
    extra.push("--extractor-args", "youtube:player_client=tv,web_safari");
  }

  let effectiveCookie = cookiesBrowser;
  if (effectiveCookie === undefined) {
    const idx = baseArgs.indexOf("--cookies-from-browser");
    if (idx !== -1 && idx + 1 < baseArgs.length) {
      effectiveCookie = baseArgs[idx + 1];
    }
  }
  if (effectiveCookie && effectiveCookie !== "none") {
    extra.push("--cookies-from-browser", effectiveCookie);
  }

  return extra;
}

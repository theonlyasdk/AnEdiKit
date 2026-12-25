export type ToolId = "ffmpeg" | "ffprobe" | "ytdlp" | "deno";

export type ToolStatus =
  | "checking"
  | "missing"
  | "up_to_date"
  | "update_available"
  | "unknown_latest";

interface ToolReleaseConfig {
  id: ToolId;
  repo: string;
  releaseType: "published_date" | "tag" | "semver";
}

export const TOOL_RELEASE_CONFIGS: Record<ToolId, ToolReleaseConfig> = {
  ffmpeg: {
    id: "ffmpeg",
    repo: "BtbN/FFmpeg-Builds",
    releaseType: "published_date",
  },
  ffprobe: {
    id: "ffprobe",
    repo: "BtbN/FFmpeg-Builds",
    releaseType: "published_date",
  },
  ytdlp: {
    id: "ytdlp",
    repo: "yt-dlp/yt-dlp",
    releaseType: "tag",
  },
  deno: {
    id: "deno",
    repo: "denoland/deno",
    releaseType: "semver",
  },
};

const CACHE_KEY = "anedikit_tool_latest_versions_v1";
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

interface CachedReleases {
  timestamp: number;
  releases: Partial<Record<ToolId, string>>;
}

/**
 * Parses a version string (SemVer, CalVer, or YYYY-MM-DD) into numeric segments.
 * Returns null if the string cannot be parsed into numeric segments.
 */
export function parseVersionSegments(version: string): number[] | null {
  const cleaned = version.trim().replace(/^v/i, "");
  if (!cleaned) return null;
  // Strip any build metadata or pre-release suffix after '+' or space
  const core = cleaned.split(/[+\s]/)[0];
  const parts = core.split(/[.-]/);
  if (parts.length === 0) return null;

  const nums: number[] = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) return null;
    nums.push(Number(part));
  }
  return nums;
}

/**
 * Compares two version strings numerically.
 * Returns -1 if a < b, 0 if a === b, 1 if a > b, or null if non-numeric mismatch.
 */
export function compareVersions(a: string, b: string): number | null {
  const normA = a.trim().replace(/^v/i, "");
  const normB = b.trim().replace(/^v/i, "");
  if (normA === normB) return 0;

  const segA = parseVersionSegments(normA);
  const segB = parseVersionSegments(normB);
  if (!segA || !segB) return null;

  const len = Math.max(segA.length, segB.length);
  for (let i = 0; i < len; i++) {
    const va = segA[i] ?? 0;
    const vb = segB[i] ?? 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

export function isMissingVersion(version: string | undefined): boolean {
  return (
    !version ||
    version === "Not Found" ||
    version === "Unknown" ||
    version === "Checking..."
  );
}

export function getToolStatus(
  installed: string | undefined,
  latest: string | null | undefined,
  isCheckingLocal: boolean,
): ToolStatus {
  if (isCheckingLocal && !installed) return "checking";
  if (isMissingVersion(installed)) return "missing";
  if (!latest) return "unknown_latest";

  const cmp = compareVersions(installed!, latest);
  if (cmp !== null && cmp >= 0) return "up_to_date";
  return "update_available";
}

export function extractReleaseVersion(
  data: { tag_name?: string; published_at?: string },
  releaseType: "published_date" | "tag" | "semver",
): string | null {
  if (releaseType === "published_date") {
    return data.published_at ? data.published_at.substring(0, 10) : null;
  }
  if (releaseType === "semver") {
    const ver = (data.tag_name ?? "").replace(/^v/i, "").trim();
    return ver || null;
  }
  const tag = (data.tag_name ?? "").trim();
  return tag || null;
}

function readCachedReleases(): Partial<Record<ToolId, string>> | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedReleases;
    if (
      typeof parsed.timestamp !== "number" ||
      Date.now() - parsed.timestamp < 0 ||
      Date.now() - parsed.timestamp >= CACHE_TTL_MS ||
      !parsed.releases ||
      typeof parsed.releases !== "object"
    ) {
      return null;
    }
    return parsed.releases;
  } catch {
    return null;
  }
}

function writeCachedReleases(releases: Partial<Record<ToolId, string>>): void {
  try {
    if (Object.keys(releases).length === 0) return;
    const payload: CachedReleases = {
      timestamp: Date.now(),
      releases,
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota / availability errors
  }
}

export async function fetchLatestToolVersions(
  force = false,
): Promise<Partial<Record<ToolId, string>>> {
  if (!force) {
    const cached = readCachedReleases();
    if (cached) return cached;
  }

  // Deduplicate GitHub API requests by repository (ffmpeg & ffprobe share BtbN/FFmpeg-Builds)
  const uniqueRepos = Array.from(
    new Set(Object.values(TOOL_RELEASE_CONFIGS).map((c) => c.repo)),
  );

  const repoPayloads = new Map<
    string,
    { tag_name?: string; published_at?: string }
  >();

  await Promise.all(
    uniqueRepos.map(async (repo) => {
      try {
        const res = await fetch(
          `https://api.github.com/repos/${repo}/releases/latest`,
          {
            headers: { Accept: "application/vnd.github+json" },
          },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            tag_name?: string;
            published_at?: string;
          };
          repoPayloads.set(repo, data);
        }
      } catch {
        // Network / offline / rate-limit failure handled gracefully below
      }
    }),
  );

  const latest: Partial<Record<ToolId, string>> = {};
  for (const cfg of Object.values(TOOL_RELEASE_CONFIGS)) {
    const data = repoPayloads.get(cfg.repo);
    if (!data) continue;
    const ver = extractReleaseVersion(data, cfg.releaseType);
    if (ver) {
      latest[cfg.id] = ver;
    }
  }

  if (Object.keys(latest).length > 0) {
    writeCachedReleases(latest);
  }

  return latest;
}

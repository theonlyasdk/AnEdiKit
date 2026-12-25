export const PLAYLIST_RESUME_STORAGE_KEY = "anedikit_pending_playlist_resume";

export interface PendingPlaylistResume {
  targetUrl: string;
  args: string[];
  destination: string;
  downloadedCount: number;
  skippedCount: number;
  failedCount: number;
  totalExpected: number | null;
  currentPosition: number | null;
  currentItemTitle: string | null;
  updatedAt: number;
}

export function readPendingPlaylistResume(): PendingPlaylistResume | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(PLAYLIST_RESUME_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingPlaylistResume> | null;
    if (
      !parsed ||
      typeof parsed.targetUrl !== "string" ||
      !parsed.targetUrl.trim() ||
      !Array.isArray(parsed.args) ||
      parsed.args.length === 0
    ) {
      return null;
    }
    return {
      targetUrl: parsed.targetUrl,
      args: parsed.args.map((a) => String(a)),
      destination: typeof parsed.destination === "string" ? parsed.destination : "",
      downloadedCount: Number(parsed.downloadedCount) || 0,
      skippedCount: Number(parsed.skippedCount) || 0,
      failedCount: Number(parsed.failedCount) || 0,
      totalExpected:
        typeof parsed.totalExpected === "number" && parsed.totalExpected > 0
          ? parsed.totalExpected
          : null,
      currentPosition:
        typeof parsed.currentPosition === "number" && parsed.currentPosition > 0
          ? parsed.currentPosition
          : null,
      currentItemTitle:
        typeof parsed.currentItemTitle === "string" && parsed.currentItemTitle.trim()
          ? parsed.currentItemTitle
          : null,
      updatedAt: Number(parsed.updatedAt) || Date.now(),
    };
  } catch {
    return null;
  }
}

export function writePendingPlaylistResume(
  resume: PendingPlaylistResume,
): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(PLAYLIST_RESUME_STORAGE_KEY, JSON.stringify(resume));
  } catch {
    // ignore storage errors
  }
}

export function clearPendingPlaylistResume(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(PLAYLIST_RESUME_STORAGE_KEY);
  } catch {
    // ignore storage errors
  }
}

export function formatResumeSummary(resume: PendingPlaylistResume): string {
  const parts: string[] = [];
  if (resume.currentPosition !== null && resume.totalExpected !== null) {
    parts.push(`Stopped at item ${resume.currentPosition} of ${resume.totalExpected}`);
  } else if (resume.totalExpected !== null) {
    parts.push(`${resume.totalExpected} items in playlist`);
  }
  const counts: string[] = [];
  if (resume.downloadedCount > 0) counts.push(`${resume.downloadedCount} downloaded`);
  if (resume.skippedCount > 0) counts.push(`${resume.skippedCount} skipped`);
  if (resume.failedCount > 0) counts.push(`${resume.failedCount} failed`);
  if (counts.length > 0) {
    parts.push(counts.join(", "));
  }
  return parts.length > 0
    ? parts.join(" · ")
    : "Download was interrupted before finishing.";
}

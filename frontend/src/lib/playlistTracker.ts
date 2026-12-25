import type { PlaylistVideo } from "@/types/tauri";

export type PlaylistItemStatus =
  | "downloading"
  | "downloaded"
  | "skipped"
  | "failed";

export interface TrackedPlaylistItem {
  key: string;
  position: number | null;
  playlistIndex: number | null;
  id: string;
  title: string;
  url?: string;
  status: PlaylistItemStatus;
  reason?: string;
  outputPath?: string;
}

export interface PlaylistRunState {
  jobId: string;
  targetUrl: string;
  unfiltered: boolean;
  isRetryPass: boolean;
  runAttempt: number;
  autoRetryStatus: "idle" | "running" | "done";
  totalExpected: number | null;
  currentPosition: number | null;
  activeKey: string | null;
  downloadedCount: number;
  skippedCount: number;
  failedCount: number;
  finished: boolean;
  items: TrackedPlaylistItem[];
  indexByKey: Record<string, number>;
}

export function createPlaylistRunState(
  jobId: string,
  targetUrl: string,
  unfiltered = true,
): PlaylistRunState {
  return {
    jobId,
    targetUrl,
    unfiltered,
    isRetryPass: false,
    runAttempt: 0,
    autoRetryStatus: "idle",
    totalExpected: null,
    currentPosition: null,
    activeKey: null,
    downloadedCount: 0,
    skippedCount: 0,
    failedCount: 0,
    finished: false,
    items: [],
    indexByKey: {},
  };
}

export function preparePlaylistRetryRun(
  prev: PlaylistRunState,
  newJobId: string,
  isAutoRetry = false,
): PlaylistRunState {
  return {
    ...prev,
    jobId: newJobId,
    unfiltered: false,
    isRetryPass: true,
    runAttempt: prev.runAttempt + 1,
    autoRetryStatus: isAutoRetry ? "running" : prev.autoRetryStatus,
    currentPosition: null,
    activeKey: null,
    finished: false,
    items: [...prev.items],
    indexByKey: { ...prev.indexByKey },
  };
}

const PERMANENT_FAILURE_RE =
  /video unavailable|private video|has been removed|account associated with this video has been terminated|members-only|join this channel|copyright|this video is not available|premiered|live event will begin/i;

export function isPermanentFailureReason(reason?: string): boolean {
  if (!reason) return false;
  return PERMANENT_FAILURE_RE.test(reason);
}

export function hasRecoverableFailures(items: TrackedPlaylistItem[]): boolean {
  return items.some(
    (item) => item.status === "failed" && !isPermanentFailureReason(item.reason),
  );
}

function basenameStem(filePath: string): string {
  const slash = Math.max(filePath.lastIndexOf("/"), filePath.lastIndexOf("\\"));
  const name = slash >= 0 ? filePath.slice(slash + 1) : filePath;
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

function isPlaceholderTitle(title: string): boolean {
  return !title || /^Item \d+$/.test(title);
}

function applyCountDelta(
  prevStatus: PlaylistItemStatus | null,
  nextStatus: PlaylistItemStatus,
  state: PlaylistRunState,
) {
  if (prevStatus === nextStatus) return;
  if (prevStatus === "downloaded") state.downloadedCount = Math.max(0, state.downloadedCount - 1);
  if (prevStatus === "skipped") state.skippedCount = Math.max(0, state.skippedCount - 1);
  if (prevStatus === "failed") state.failedCount = Math.max(0, state.failedCount - 1);

  if (nextStatus === "downloaded") state.downloadedCount += 1;
  if (nextStatus === "skipped") state.skippedCount += 1;
  if (nextStatus === "failed") state.failedCount += 1;
}

function upsertItem(
  state: PlaylistRunState,
  item: TrackedPlaylistItem,
): TrackedPlaylistItem {
  const existingIdx = state.indexByKey[item.key];
  if (existingIdx !== undefined) {
    const prev = state.items[existingIdx];
    applyCountDelta(prev.status, item.status, state);
    state.items[existingIdx] = item;
    return item;
  }
  applyCountDelta(null, item.status, state);
  state.indexByKey[item.key] = state.items.length;
  state.items.push(item);
  return item;
}

function removeItemByKey(state: PlaylistRunState, key: string): TrackedPlaylistItem | null {
  const idx = state.indexByKey[key];
  if (idx === undefined) return null;
  const removed = state.items[idx];
  if (removed.status === "downloaded") state.downloadedCount = Math.max(0, state.downloadedCount - 1);
  if (removed.status === "skipped") state.skippedCount = Math.max(0, state.skippedCount - 1);
  if (removed.status === "failed") state.failedCount = Math.max(0, state.failedCount - 1);
  state.items.splice(idx, 1);
  state.indexByKey = {};
  for (let i = 0; i < state.items.length; i++) {
    state.indexByKey[state.items[i].key] = i;
  }
  return removed;
}

function findMatchingRetryTargetKey(
  state: PlaylistRunState,
  plIdx: number | null,
  vidId: string,
): string | null {
  if (!state.isRetryPass) return null;
  for (const item of state.items) {
    if (item.key === state.activeKey) continue;
    if (vidId && item.id && item.id === vidId) return item.key;
    if (plIdx !== null && item.playlistIndex !== null && item.playlistIndex === plIdx) {
      return item.key;
    }
  }
  return null;
}

function mergeTempActiveIntoTarget(
  state: PlaylistRunState,
  targetKey: string,
  patch: Partial<TrackedPlaylistItem>,
) {
  const tempKey = state.activeKey;
  let tempData: TrackedPlaylistItem | null = null;
  if (tempKey && tempKey !== targetKey && tempKey.startsWith(`r${state.runAttempt}:`)) {
    tempData = removeItemByKey(state, tempKey);
  }
  const targetIdx = state.indexByKey[targetKey];
  if (targetIdx === undefined) return;
  const target = state.items[targetIdx];
  upsertItem(state, {
    ...target,
    url: tempData?.url || target.url,
    id: patch.id || tempData?.id || target.id,
    playlistIndex: patch.playlistIndex ?? target.playlistIndex,
    title:
      patch.title && !isPlaceholderTitle(patch.title)
        ? patch.title
        : tempData?.title && !isPlaceholderTitle(tempData.title)
          ? tempData.title
          : target.title,
    status: patch.status ?? "downloading",
    reason: patch.status === "downloading" ? undefined : (patch.reason ?? target.reason),
  });
  state.activeKey = targetKey;
}

function cloneStateShallow(prev: PlaylistRunState): PlaylistRunState {
  return {
    ...prev,
    items: [...prev.items],
    indexByKey: { ...prev.indexByKey },
  };
}

function processLineMutating(
  state: PlaylistRunState,
  rawLine: string,
): { suppressLog: boolean } {
  const line = rawLine.trim();
  if (!line) return { suppressLog: false };

  // 1. Structured pre_process marker emitted by AnEdiKit
  if (line.startsWith("ANEDIKIT_ITEM:")) {
    const rest = line.slice("ANEDIKIT_ITEM:".length);
    const firstBar = rest.indexOf("|");
    const secondBar = firstBar >= 0 ? rest.indexOf("|", firstBar + 1) : -1;
    if (firstBar >= 0 && secondBar >= 0) {
      const idxRaw = rest.slice(0, firstBar).trim();
      const idRaw = rest.slice(firstBar + 1, secondBar).trim();
      const titleRaw = rest.slice(secondBar + 1).trim();
      const plIdx = /^\d+$/.test(idxRaw) ? parseInt(idxRaw, 10) : null;
      const vidId = idRaw && idRaw !== "NA" ? idRaw : "";
      const title = titleRaw && titleRaw !== "NA" ? titleRaw : "";

      const retryTarget = findMatchingRetryTargetKey(state, plIdx, vidId);
      if (retryTarget) {
        mergeTempActiveIntoTarget(state, retryTarget, {
          playlistIndex: plIdx,
          id: vidId,
          title,
          status: "downloading",
        });
        return { suppressLog: true };
      }

      if (state.activeKey && state.indexByKey[state.activeKey] !== undefined) {
        const idx = state.indexByKey[state.activeKey];
        const cur = state.items[idx];
        state.items[idx] = {
          ...cur,
          playlistIndex: plIdx ?? cur.playlistIndex,
          id: vidId || cur.id,
          title: title || cur.title,
        };
      } else {
        const key = vidId ? `id:${vidId}` : `pos:${plIdx ?? state.items.length + 1}`;
        upsertItem(state, {
          key,
          position: plIdx,
          playlistIndex: plIdx,
          id: vidId,
          title: title || vidId || "Media Item",
          status: "downloading",
        });
        state.activeKey = key;
      }
    }
    return { suppressLog: true };
  }

  // 2. Playlist count announcement: "[youtube:tab] Playlist X: Downloading N items of M"
  const tabMatch = line.match(/Downloading\s+(\d+)\s+items\s+of\s+\d+/i);
  if (tabMatch && !state.isRetryPass) {
    const tot = parseInt(tabMatch[1], 10);
    if (Number.isFinite(tot) && tot > 0 && state.totalExpected === null) {
      state.totalExpected = tot;
    }
    return { suppressLog: false };
  }

  // 3. Item start: "[download] Downloading item X of Y"
  const itemStartMatch = line.match(/Downloading item\s+(\d+)\s+of\s+(\d+)/i);
  if (itemStartMatch) {
    const curPos = parseInt(itemStartMatch[1], 10);
    const tot = parseInt(itemStartMatch[2], 10);
    state.currentPosition = curPos;
    if (!state.isRetryPass && Number.isFinite(tot) && tot > 0) {
      state.totalExpected = tot;
    }
    const key = state.isRetryPass
      ? `r${state.runAttempt}:pos:${curPos}`
      : `pos:${curPos}`;
    upsertItem(state, {
      key,
      position: curPos,
      playlistIndex: state.unfiltered ? curPos : null,
      id: "",
      title: `Item ${curPos}`,
      status: "downloading",
    });
    state.activeKey = key;
    return { suppressLog: false };
  }

  // 4. Archive skip: "[download] <id>: <title> has already been recorded in the archive"
  const archMatch = line.match(
    /^\[download\]\s+([^\s:]+):\s+(.+?)\s+has already been recorded in the archive$/i,
  );
  if (archMatch) {
    const vidId = archMatch[1].trim();
    const title = archMatch[2].trim();
    const retryTarget = findMatchingRetryTargetKey(state, null, vidId);
    if (retryTarget) {
      mergeTempActiveIntoTarget(state, retryTarget, {
        id: vidId,
        title,
        status: "skipped",
        reason: "Already downloaded (archive)",
      });
      return { suppressLog: false };
    }
    const key = `arch:${vidId}`;
    upsertItem(state, {
      key,
      position: null,
      playlistIndex: null,
      id: vidId,
      title: title || vidId,
      status: "skipped",
      reason: "Already downloaded (archive)",
    });
    return { suppressLog: false };
  }
  if (/has already been recorded in the archive/i.test(line)) {
    const idFallback =
      line.match(/^\[download\]\s+([^\s:]+)/)?.[1] ??
      `skip-${state.items.length + 1}`;
    const key = `arch:${idFallback}`;
    upsertItem(state, {
      key,
      position: null,
      playlistIndex: null,
      id: idFallback,
      title: idFallback,
      status: "skipped",
      reason: "Already downloaded (archive)",
    });
    return { suppressLog: false };
  }

  // 5. Existing file skip: "[download] <path> has already been downloaded"
  const diskSkipMatch = line.match(
    /^\[download\]\s+(.+?)\s+has already been downloaded$/i,
  );
  if (diskSkipMatch) {
    const filePath = diskSkipMatch[1].trim();
    if (state.activeKey && state.indexByKey[state.activeKey] !== undefined) {
      const idx = state.indexByKey[state.activeKey];
      const cur = state.items[idx];
      if (cur.status === "downloading") {
        upsertItem(state, {
          ...cur,
          title: isPlaceholderTitle(cur.title)
            ? basenameStem(filePath)
            : cur.title,
          status: "skipped",
          reason: "File already exists",
          outputPath: filePath,
        });
      }
    } else {
      const key = `disk:${filePath}`;
      upsertItem(state, {
        key,
        position: null,
        playlistIndex: null,
        id: "",
        title: basenameStem(filePath),
        status: "skipped",
        reason: "File already exists",
        outputPath: filePath,
      });
    }
    return { suppressLog: false };
  }

  // 6. Extracting URL / extractor ID enrichment for the active item
  if (state.activeKey && state.indexByKey[state.activeKey] !== undefined) {
    const idx = state.indexByKey[state.activeKey];
    const cur = state.items[idx];

    const urlMatch = line.match(/^\[[^\]]+\]\s+Extracting URL:\s+(\S+)/i);
    if (urlMatch) {
      state.items[idx] = { ...cur, url: urlMatch[1] };
      return { suppressLog: false };
    }

    if (!cur.id) {
      const idMatch = line.match(
        /^\[([^\]]+)\]\s+([a-zA-Z0-9_-]{5,}):\s+(?:Downloading|Extracting)/i,
      );
      if (idMatch && !idMatch[1].includes(":tab")) {
        const vidId = idMatch[2];
        const retryTarget = findMatchingRetryTargetKey(state, null, vidId);
        if (retryTarget) {
          mergeTempActiveIntoTarget(state, retryTarget, {
            id: vidId,
            status: "downloading",
          });
        } else {
          state.items[idx] = { ...cur, id: vidId };
        }
        return { suppressLog: false };
      }
    }

    const destMatch = line.match(/^\[download\]\s+Destination:\s+(.+)$/i);
    if (destMatch && isPlaceholderTitle(cur.title)) {
      state.items[idx] = {
        ...cur,
        title: basenameStem(destMatch[1].trim()),
      };
      return { suppressLog: false };
    }
  }

  // 7. Item finished: "filepath:<path>"
  if (line.startsWith("filepath:")) {
    const pathStr = line.slice("filepath:".length).trim();
    if (pathStr && pathStr !== "NA") {
      if (state.activeKey && state.indexByKey[state.activeKey] !== undefined) {
        const idx = state.indexByKey[state.activeKey];
        const cur = state.items[idx];
        if (cur.status === "downloading") {
          upsertItem(state, {
            ...cur,
            title: isPlaceholderTitle(cur.title)
              ? basenameStem(pathStr)
              : cur.title,
            status: "downloaded",
            reason: undefined,
            outputPath: pathStr,
          });
        }
      } else {
        const key = `fp:${pathStr}`;
        upsertItem(state, {
          key,
          position: null,
          playlistIndex: null,
          id: "",
          title: basenameStem(pathStr),
          status: "downloaded",
          outputPath: pathStr,
        });
      }
    }
    return { suppressLog: false };
  }

  // 8. Item or extraction error: "ERROR: [youtube] <id>: <reason>"
  if (line.startsWith("ERROR:")) {
    const rawMsg = line.slice("ERROR:".length).trim();
    const extMatch = rawMsg.match(/^\[[^\]]+\]\s+([^\s:]+):\s*(.+)$/);
    const errId = extMatch ? extMatch[1].trim() : "";
    const reason = extMatch ? extMatch[2].trim() : rawMsg;

    const retryTarget = errId ? findMatchingRetryTargetKey(state, null, errId) : null;
    if (retryTarget) {
      mergeTempActiveIntoTarget(state, retryTarget, {
        id: errId,
        status: "failed",
        reason,
      });
      return { suppressLog: false };
    }

    if (state.activeKey && state.indexByKey[state.activeKey] !== undefined) {
      const idx = state.indexByKey[state.activeKey];
      const cur = state.items[idx];
      if (cur.status === "downloading") {
        upsertItem(state, {
          ...cur,
          id: cur.id || errId,
          title:
            isPlaceholderTitle(cur.title) && errId
              ? `${cur.title} (${errId})`
              : cur.title,
          status: "failed",
          reason,
        });
        return { suppressLog: false };
      }
      if (cur.status === "failed" && (!errId || cur.id === errId)) {
        return { suppressLog: false };
      }
    }

    if (errId) {
      const key = `err:${errId}`;
      if (state.indexByKey[key] === undefined) {
        upsertItem(state, {
          key,
          position: null,
          playlistIndex: null,
          id: errId,
          title: errId,
          status: "failed",
          reason,
        });
      }
    }
    return { suppressLog: false };
  }

  return { suppressLog: false };
}

export function applyPlaylistLogLines(
  prev: PlaylistRunState,
  rawLines: string[],
): { state: PlaylistRunState; visibleLines: string[] } {
  if (rawLines.length === 0) {
    return { state: prev, visibleLines: [] };
  }
  const next = cloneStateShallow(prev);
  const visibleLines: string[] = [];
  for (const line of rawLines) {
    const { suppressLog } = processLineMutating(next, line);
    if (!suppressLog) {
      visibleLines.push(line);
    }
  }
  return { state: next, visibleLines };
}

export function finalizePlaylistRun(
  prev: PlaylistRunState,
  cancelled: boolean,
): PlaylistRunState {
  const next = cloneStateShallow(prev);
  next.finished = true;
  next.activeKey = null;
  if (next.autoRetryStatus === "running") {
    next.autoRetryStatus = "done";
  }
  if (!cancelled) {
    for (let i = 0; i < next.items.length; i++) {
      if (next.items[i].status === "downloading") {
        upsertItem(next, {
          ...next.items[i],
          status: "failed",
          reason: "Interrupted before completion",
        });
      }
    }
  }
  return next;
}

export interface FailedRetryPlan {
  indices: number[];
  fallbackUrls: string[];
  count: number;
}

export function getFailedRetryPlan(
  state: PlaylistRunState | null,
  fetchedItems: PlaylistVideo[] = [],
): FailedRetryPlan {
  if (!state) return { indices: [], fallbackUrls: [], count: 0 };
  const failed = state.items.filter((it) => it.status === "failed");
  if (failed.length === 0) return { indices: [], fallbackUrls: [], count: 0 };

  const idxById = new Map<string, number>();
  for (const v of fetchedItems) {
    if (v.id) idxById.set(v.id, v.index);
  }

  const indices: number[] = [];
  const seenIdx = new Set<number>();
  const fallbackUrls: string[] = [];
  const seenUrl = new Set<string>();

  for (const item of failed) {
    const resolvedIdx =
      item.playlistIndex ??
      (item.id ? idxById.get(item.id) : undefined) ??
      (state.unfiltered ? item.position : null);

    if (resolvedIdx !== null && resolvedIdx > 0) {
      if (!seenIdx.has(resolvedIdx)) {
        seenIdx.add(resolvedIdx);
        indices.push(resolvedIdx);
      }
    } else if (item.url) {
      if (!seenUrl.has(item.url)) {
        seenUrl.add(item.url);
        fallbackUrls.push(item.url);
      }
    } else if (/^[a-zA-Z0-9_-]{11}$/.test(item.id)) {
      const ytUrl = `https://www.youtube.com/watch?v=${item.id}`;
      if (!seenUrl.has(ytUrl)) {
        seenUrl.add(ytUrl);
        fallbackUrls.push(ytUrl);
      }
    }
  }

  indices.sort((a, b) => a - b);
  return {
    indices,
    fallbackUrls,
    count: failed.length,
  };
}

export function buildPlaylistRetryArgs(
  baseArgs: string[],
  indices: number[],
): string[] {
  const out: string[] = [];
  for (let i = 0; i < baseArgs.length; i++) {
    if (baseArgs[i] === "--playlist-items" && i + 1 < baseArgs.length) {
      i += 1;
      continue;
    }
    out.push(baseArgs[i]);
  }
  const idxStr = indices.join(",");
  if (!idxStr) return out;

  const targetIdx = out.length > 0 ? out.length - 1 : 0;
  return [
    ...out.slice(0, targetIdx),
    "--playlist-items",
    idxStr,
    ...out.slice(targetIdx),
  ];
}

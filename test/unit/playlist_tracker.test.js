import "./setup.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";

const tsPath = path.resolve("frontend/src/lib/playlistTracker.ts");
const tsSource = fs.readFileSync(tsPath, "utf8");
const { code } = esbuild.transformSync(tsSource, {
  loader: "ts",
  format: "esm",
});
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
);

const {
  createPlaylistRunState,
  preparePlaylistRetryRun,
  applyPlaylistLogLines,
  finalizePlaylistRun,
  getFailedRetryPlan,
  hasRecoverableFailures,
  isPermanentFailureReason,
  buildPlaylistRetryArgs,
} = mod;

describe("playlistTracker helper", () => {
  it("tracks downloaded, archived, disk-skipped, and failed items continuously without double counting", () => {
    let state = createPlaylistRunState(
      "job-1",
      "https://www.youtube.com/playlist?list=PLbig",
      true,
    );

    const batch1 = applyPlaylistLogLines(state, [
      "[youtube:tab] Playlist Big Mix: Downloading 4 items of 5",
      "[download] vid00000001: First Cached Track has already been recorded in the archive",
      "[download] Downloading item 2 of 4",
      "[youtube] Extracting URL: https://www.youtube.com/watch?v=vid00000002",
      "[youtube] vid00000002: Downloading webpage",
      "ANEDIKIT_ITEM:2|vid00000002|Second Track",
      "[download] Destination: D:\\Music\\Big Mix\\02 - Second Track [vid00000002].webm",
      "filepath:D:\\Music\\Big Mix\\02 - Second Track [vid00000002].mp3",
    ]);
    state = batch1.state;
    // ANEDIKIT_ITEM marker must be suppressed from visible logs
    assert.ok(batch1.visibleLines.every((l) => !l.startsWith("ANEDIKIT_ITEM:")));
    assert.equal(state.totalExpected, 4);
    assert.equal(state.skippedCount, 1);
    assert.equal(state.downloadedCount, 1);
    assert.equal(state.failedCount, 0);

    const batch2 = applyPlaylistLogLines(state, [
      "[download] Downloading item 3 of 4",
      "[youtube] Extracting URL: https://www.youtube.com/watch?v=vid00000003",
      "[youtube] vid00000003: Downloading webpage",
      "ERROR: [youtube] vid00000003: Video unavailable",
      "ERROR: [youtube] vid00000003: Secondary error line for same item",
      "[download] Downloading item 4 of 4",
      "ANEDIKIT_ITEM:4|vid00000004|Existing Disk Track",
      "[download] D:\\Music\\Big Mix\\04 - Existing Disk Track [vid00000004].mp3 has already been downloaded",
      "filepath:D:\\Music\\Big Mix\\04 - Existing Disk Track [vid00000004].mp3",
    ]);
    state = batch2.state;
    state = finalizePlaylistRun(state, false);

    assert.equal(state.finished, true);
    assert.equal(state.downloadedCount, 1);
    assert.equal(state.skippedCount, 2);
    assert.equal(state.failedCount, 1);
    assert.equal(state.items.length, 4);

    const failedItem = state.items.find((i) => i.status === "failed");
    assert.equal(failedItem.id, "vid00000003");
    assert.equal(failedItem.playlistIndex, 3);
    assert.equal(failedItem.reason, "Video unavailable");

    const retry = getFailedRetryPlan(state, []);
    assert.equal(retry.count, 1);
    assert.deepEqual(retry.indices, [3]);
    assert.deepEqual(retry.fallbackUrls, []);
  });

  it("resolves failed indices via fetchedItems when running a filtered subset", () => {
    let state = createPlaylistRunState(
      "job-2",
      "https://www.youtube.com/playlist?list=PLfiltered",
      false,
    );

    state = applyPlaylistLogLines(state, [
      "[download] Downloading item 1 of 2",
      "[youtube] abc12345678: Downloading webpage",
      "ERROR: [youtube] abc12345678: Requested format is not available",
      "[download] Downloading item 2 of 2",
      "ANEDIKIT_ITEM:15|def12345678|Working Track",
      "filepath:D:\\Out\\Working Track.mp4",
    ]).state;
    state = finalizePlaylistRun(state, false);

    const retry = getFailedRetryPlan(state, [
      { index: 12, id: "abc12345678", title: "Failed One", url: "https://www.youtube.com/watch?v=abc12345678" },
      { index: 15, id: "def12345678", title: "Working Track", url: "https://www.youtube.com/watch?v=def12345678" },
    ]);
    assert.equal(retry.count, 1);
    assert.deepEqual(retry.indices, [12]);
  });

  it("marks leftover downloading items as failed when run ends abruptly without cancel", () => {
    let state = createPlaylistRunState("job-3", "https://www.youtube.com/playlist?list=PLcut", true);
    state = applyPlaylistLogLines(state, [
      "[download] Downloading item 1 of 3",
      "ANEDIKIT_ITEM:1|xyz12345678|Interrupted Track",
    ]).state;

    const ended = finalizePlaylistRun(state, false);
    assert.equal(ended.failedCount, 1);
    assert.equal(ended.items[0].status, "failed");

    const cancelled = finalizePlaylistRun(state, true);
    assert.equal(cancelled.failedCount, 0);
  });

  it("merges retry runs in-place without duplicating items and distinguishes permanent vs recoverable errors", () => {
    let state = createPlaylistRunState(
      "job-init",
      "https://www.youtube.com/playlist?list=PLmix",
      true,
    );
    state = applyPlaylistLogLines(state, [
      "[download] Downloading item 1 of 3",
      "ANEDIKIT_ITEM:1|vid00000001|Track One",
      "filepath:D:\\Music\\01.mp3",
      "[download] Downloading item 2 of 3",
      "[youtube] vid00000002: Downloading webpage",
      "ERROR: [youtube] vid00000002: Requested format is not available",
      "[download] Downloading item 3 of 3",
      "[youtube] vid00000003: Downloading webpage",
      "ERROR: [youtube] vid00000003: Video unavailable",
    ]).state;
    state = finalizePlaylistRun(state, false);

    assert.equal(state.downloadedCount, 1);
    assert.equal(state.failedCount, 2);
    assert.equal(isPermanentFailureReason("Video unavailable"), true);
    assert.equal(isPermanentFailureReason("Requested format is not available"), false);
    assert.equal(hasRecoverableFailures(state.items), true);

    // Retry only item #2 (and check item #1 isn't clobbered when yt-dlp prints item 1 of 1)
    let retryState = preparePlaylistRetryRun(state, "job-retry", true);
    assert.equal(retryState.autoRetryStatus, "running");
    retryState = applyPlaylistLogLines(retryState, [
      "[download] Downloading item 1 of 1",
      "ANEDIKIT_ITEM:2|vid00000002|Track Two",
      "filepath:D:\\Music\\02.mp3",
    ]).state;
    retryState = finalizePlaylistRun(retryState, false);

    assert.equal(retryState.autoRetryStatus, "done");
    assert.equal(retryState.items.length, 3);
    assert.equal(retryState.downloadedCount, 2);
    assert.equal(retryState.failedCount, 1);
    assert.equal(retryState.items[0].title, "Track One");
    assert.equal(retryState.items[1].status, "downloaded");
    assert.equal(retryState.items[2].status, "failed");
    assert.equal(hasRecoverableFailures(retryState.items), false);

    const rebuilt = buildPlaylistRetryArgs(
      ["--yes-playlist", "--playlist-items", "1-10", "-o", "%(title)s.%(ext)s", "https://yt/pl"],
      [2, 5],
    );
    assert.deepEqual(rebuilt, [
      "--yes-playlist",
      "-o",
      "%(title)s.%(ext)s",
      "--playlist-items",
      "2,5",
      "https://yt/pl",
    ]);
  });
});

import "./setup.js";
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";

const tsPath = path.resolve("frontend/src/lib/playlistResume.ts");
const tsSource = fs.readFileSync(tsPath, "utf8");
const { code } = esbuild.transformSync(tsSource, {
  loader: "ts",
  format: "esm",
});
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
);

const {
  PLAYLIST_RESUME_STORAGE_KEY,
  readPendingPlaylistResume,
  writePendingPlaylistResume,
  clearPendingPlaylistResume,
  formatResumeSummary,
} = mod;

describe("playlistResume helper", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persists, reads, and clears pending playlist resume snapshots", () => {
    assert.equal(readPendingPlaylistResume(), null);

    const sample = {
      targetUrl: "https://www.youtube.com/playlist?list=PLresume",
      args: ["--yes-playlist", "-c", "https://www.youtube.com/playlist?list=PLresume"],
      destination: "D:\\Music",
      downloadedCount: 42,
      skippedCount: 5,
      failedCount: 1,
      totalExpected: 120,
      currentPosition: 48,
      currentItemTitle: "Track 48",
      updatedAt: 1700000000000,
    };

    writePendingPlaylistResume(sample);
    const loaded = readPendingPlaylistResume();
    assert.deepEqual(loaded, sample);

    clearPendingPlaylistResume();
    assert.equal(readPendingPlaylistResume(), null);
  });

  it("ignores corrupted or incomplete stored resume payloads", () => {
    localStorage.setItem(PLAYLIST_RESUME_STORAGE_KEY, "{bad json");
    assert.equal(readPendingPlaylistResume(), null);

    localStorage.setItem(
      PLAYLIST_RESUME_STORAGE_KEY,
      JSON.stringify({ targetUrl: "", args: [] }),
    );
    assert.equal(readPendingPlaylistResume(), null);
  });

  it("formats clear resume progress summaries", () => {
    assert.equal(
      formatResumeSummary({
        targetUrl: "https://yt/pl",
        args: ["--yes-playlist"],
        destination: "D:\\Music",
        downloadedCount: 18,
        skippedCount: 4,
        failedCount: 0,
        totalExpected: 100,
        currentPosition: 23,
        currentItemTitle: null,
        updatedAt: 0,
      }),
      "Stopped at item 23 of 100 · 18 downloaded, 4 skipped",
    );

    assert.equal(
      formatResumeSummary({
        targetUrl: "https://yt/pl",
        args: ["--yes-playlist"],
        destination: "D:\\Music",
        downloadedCount: 0,
        skippedCount: 0,
        failedCount: 0,
        totalExpected: null,
        currentPosition: null,
        currentItemTitle: null,
        updatedAt: 0,
      }),
      "Download was interrupted before finishing.",
    );
  });
});

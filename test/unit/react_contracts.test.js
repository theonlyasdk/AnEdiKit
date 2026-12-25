// Boundary & contract tests for React options/extraParams flowing into pure command builders.
import "./setup.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { buildCommandForTool } from "../../src/js/commands.js";

describe("React schema-to-builder contracts (options & path safety)", () => {
  it("respects overwrite:false (-n) and customOutputDir even with dots", () => {
    const res = buildCommandForTool(
      "convert",
      "C:\\Media\\clip.mp4",
      "D:\\Exports\\v1.2.out",
      { customOutputDir: "D:\\Exports\\v1.2.out", hwAccel: "cpu" },
      { options: { "cvt-container": "mp4" }, overwrite: false },
    );
    assert.equal(res.args[0], "-n");
    assert.equal(res.destination, "D:\\Exports\\v1.2.out\\clip_converted.mp4");
    assert.equal(res.args.at(-1), "D:\\Exports\\v1.2.out\\clip_converted.mp4");
  });

  it("maps mute_replace React schema values and %-scaled second track volume", () => {
    const stripRes = buildCommandForTool(
      "mute_replace",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      { options: { "mute-action": "mute" } },
    );
    assert.ok(stripRes.args.includes("-an"), "mute-action=mute must strip audio (-an)");

    const missingSecond = buildCommandForTool(
      "mute_replace",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      { options: { "mute-action": "replace", "second-audio-path": "" } },
    );
    assert.ok(missingSecond.validationError, "replace without secondary audio must fail validation");

    const mixRes = buildCommandForTool(
      "mute_replace",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      {
        options: {
          "mute-action": "mix",
          "second-audio-path": "D:\\Audio\\bgm.mp3",
          "second-audio-vol": 50,
        },
      },
    );
    assert.ok(mixRes.args.some((a) => a.includes("volume=0.5")), "slider 50% must scale to volume=0.5");
  });

  it("maps gif_frames schema aliases (gif, frames, snapshot)", () => {
    const gifRes = buildCommandForTool(
      "gif_frames",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      { options: { "gif-mode": "gif", "gif-fps": "15", "gif-width": "480" } },
    );
    assert.ok(gifRes.args.includes("-i") && gifRes.args.includes("C:\\Media\\clip.mp4"));
    assert.ok(gifRes.args.some((a) => a.includes("palettegen")));
    assert.equal(gifRes.destination, "D:\\Out\\clip_animated.gif");

    const framesRes = buildCommandForTool(
      "gif_frames",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      { options: { "gif-mode": "frames" } },
    );
    assert.ok(framesRes.destination?.includes("clip_frame_%04d.png"));
  });

  it("maps merge demuxer alias without falling back to re-encode", () => {
    const res = buildCommandForTool(
      "merge",
      "C:\\Media\\a.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      {
        mergeFiles: ["C:\\Media\\a.mp4", "C:\\Media\\b.mp4"],
        concatListPath: "C:\\Temp\\concat.txt",
        options: { "merge-engine": "demuxer", "merge-format": "mp4" },
      },
    );
    assert.ok(res.args.includes("-f") && res.args.includes("concat"));
    assert.ok(res.args.includes("-c") && res.args.includes("copy"));
    assert.equal(res.destination, "D:\\Out\\a_merged.mp4");
  });

  it("honors normalize LUFS (-23), stabilize numeric smooth, and crop modes", () => {
    const normRes = buildCommandForTool(
      "normalize",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      { options: { "norm-target": "-23", "norm-tp": "-2.0" } },
    );
    assert.ok(normRes.args.some((a) => a.includes("loudnorm=I=-23:TP=-2.0")));

    const stabRes = buildCommandForTool(
      "stabilize",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      { options: { "stab-smooth": "20" } },
    );
    assert.ok(stabRes.args.some((a) => a.includes("rx=64:ry=64")));

    const blurRes = buildCommandForTool(
      "aspect_crop",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out" },
      { options: { "crop-ratio": "9:16", "crop-mode": "blur_pad" } },
    );
    assert.ok(blurRes.args.some((a) => a.includes("boxblur")));
  });

  it("returns validationError for invalid yt-dlp playlist range in React mode", () => {
    const res = buildCommandForTool(
      "ytdlp_playlist",
      "",
      "D:\\Downloads",
      { customOutputDir: "D:\\Downloads" },
      {
        url: "https://www.youtube.com/playlist?list=PL123",
        options: { "dl-playlist-items": "bad;;range" },
      },
    );
    assert.ok(res.validationError, "invalid playlist range must surface validationError instead of throwing");
  });

  it("places playlist downloads in their own folder by default and flattens when dl-playlist-folder is false", () => {
    const url = "https://www.youtube.com/playlist?list=PL123";
    const defaultRes = buildCommandForTool(
      "ytdlp_playlist",
      "",
      "D:\\Downloads",
      { customOutputDir: "D:\\Downloads" },
      { url, options: {} },
    );
    assert.equal(
      defaultRes.args[defaultRes.args.indexOf("-o") + 1],
      "%(playlist_title)s/%(playlist_index)s - %(title)s [%(id)s].%(ext)s",
    );

    const flatRes = buildCommandForTool(
      "ytdlp_playlist",
      "",
      "D:\\Downloads",
      { customOutputDir: "D:\\Downloads" },
      { url, options: { "dl-playlist-folder": false, "dl-playlist-autonumber": true } },
    );
    assert.equal(
      flatRes.args[flatRes.args.indexOf("-o") + 1],
      "%(playlist_index)s - %(title)s [%(id)s].%(ext)s",
    );

    const customFmtFlat = buildCommandForTool(
      "ytdlp_playlist",
      "",
      "D:\\Downloads",
      {
        customOutputDir: "D:\\Downloads",
        ytdlpFilenameFormat: "%(playlist_title)s/%(title)s.%(ext)s",
      },
      { url, options: { "dl-playlist-folder": false, "dl-playlist-autonumber": false } },
    );
    assert.equal(
      customFmtFlat.args[customFmtFlat.args.indexOf("-o") + 1],
      "%(title)s.%(ext)s",
    );
  });

  it("enables continuous resilience, archive skipping, and opt-outs for big playlists", () => {
    const url = "https://www.youtube.com/playlist?list=PLbig";
    const defaultRes = buildCommandForTool(
      "ytdlp_playlist",
      "",
      "D:\\Music",
      { customOutputDir: "D:\\Music" },
      { url, options: { "dl-playlist-mode": "audio" } },
    );
    assert.ok(defaultRes.args.includes("--lazy-playlist"));
    assert.ok(defaultRes.args.includes("-c"));
    assert.ok(defaultRes.args.includes("-i"));
    assert.ok(defaultRes.args.includes("--no-abort-on-error"));
    assert.ok(defaultRes.args.includes("-w"));
    assert.ok(defaultRes.args.includes("--retry-sleep"));
    assert.ok(defaultRes.args.includes("--sleep-interval"));
    assert.equal(
      defaultRes.args[defaultRes.args.indexOf("--download-archive") + 1],
      "D:\\Music\\.anedikit-archive-audio.txt",
    );

    const noSkipRes = buildCommandForTool(
      "ytdlp_playlist",
      "",
      "D:\\Music",
      { customOutputDir: "D:\\Music" },
      {
        url,
        options: {
          "dl-playlist-skip-downloaded": false,
          "dl-playlist-ignore-errors": false,
        },
      },
    );
    assert.ok(!noSkipRes.args.includes("-w"));
    assert.ok(!noSkipRes.args.includes("--download-archive"));
    assert.ok(!noSkipRes.args.includes("-i"));
    assert.ok(!noSkipRes.args.includes("--no-abort-on-error"));
  });

  it("supports email compression preset and mediaInfo estimation without DOM globals", () => {
    const res = buildCommandForTool(
      "compress",
      "C:\\Media\\clip.mp4",
      "D:\\Out",
      { customOutputDir: "D:\\Out", hwAccel: "cpu" },
      {
        options: { "comp-preset": "email", "comp-vcodec": "libx264" },
        mediaInfo: { duration_seconds: 100, size_bytes: 50 * 1024 * 1024 },
      },
    );
    assert.equal(res.estimate?.targetMb, 10);
    assert.ok((res.estimate?.videoBitrateK ?? 0) > 100);
  });

  it("maps image AI task names and flat parameters accurately", () => {
    const res = buildCommandForTool(
      "bg_remover",
      "C:\\Pics\\shot.jpg",
      "D:\\Out",
      { imageOutputDir: "D:\\Out", hwAccel: "cpu" },
      { options: { "bg-model": "u2net", "bg-output-mode": "transparent", "ai-replace-source": false } },
    );
    assert.equal(res.executable, "image_ai");
    assert.equal(res.task, "bg_remover");
    assert.equal(res.params.input_path, "C:\\Pics\\shot.jpg");
    assert.equal(res.params.output_path, "D:\\Out\\shot_nobg.png");
  });
});

import "./setup.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";

const tsPath = path.resolve("frontend/src/lib/ytdlpFormatError.ts");
const tsSource = fs.readFileSync(tsPath, "utf8");
const { code } = esbuild.transformSync(tsSource, {
  loader: "ts",
  format: "esm",
});
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
);

const {
  isFormatUnavailableError,
  extractFailedVideoUrl,
  analyzeFormatUnavailable,
  buildRetryYtdlpArgs,
  buildFormatListExtraArgs,
} = mod;

describe("ytdlpFormatError helper", () => {
  const sampleSabrLogs = [
    {
      line: "WARNING: [youtube] IbJPqs3c1uo: Some android client https formats have been skipped as they are missing a URL. YouTube may have enabled the SABR-only streaming experiment for the current session.",
    },
    { line: "WARNING: Only images are available for download. use --list-formats to see them" },
    {
      line: "ERROR: [youtube] IbJPqs3c1uo: Requested format is not available. Use --list-formats for a list of available formats",
    },
    {
      line: "ERROR: [youtube] yYQQ9J7BnvQ: Requested format is not available. Use --list-formats for a list of available formats",
    },
  ];

  it("detects format-unavailable failures only on failed non-cancelled runs", () => {
    assert.equal(
      isFormatUnavailableError(sampleSabrLogs, { success: false, cancelled: false }),
      true,
    );
    assert.equal(
      isFormatUnavailableError(sampleSabrLogs, { success: true }),
      false,
    );
    assert.equal(
      isFormatUnavailableError(sampleSabrLogs, { success: false, cancelled: true }),
      false,
    );
    assert.equal(
      isFormatUnavailableError([{ line: "ERROR: network timeout" }], {
        success: false,
      }),
      false,
    );
  });

  it("extracts failed YouTube watch URL from playlist logs", () => {
    assert.equal(
      extractFailedVideoUrl(sampleSabrLogs, "https://www.youtube.com/playlist?list=PL123"),
      "https://www.youtube.com/watch?v=IbJPqs3c1uo",
    );
    assert.equal(
      extractFailedVideoUrl(
        [{ line: "ERROR: Requested format is not available" }],
        "https://vimeo.com/123",
      ),
      "https://vimeo.com/123",
    );
  });

  it("analyzes SABR, deno state, client override, and failure counts", () => {
    const ctx = analyzeFormatUnavailable({
      logs: sampleSabrLogs,
      finish: { success: false, cancelled: false },
      lastArgs: [
        "-f",
        "ba/b",
        "--extractor-args",
        "youtube:player_client=android,web",
        "https://www.youtube.com/playlist?list=PL123",
      ],
      targetUrl: "https://www.youtube.com/playlist?list=PL123",
      ytdlpCookies: "none",
      denoVersion: "Not Found",
      ytdlpOutdated: true,
    });

    assert.equal(ctx.isUnavailable, true);
    assert.equal(ctx.isSabrIssue, true);
    assert.equal(ctx.onlyImagesAvailable, true);
    assert.equal(ctx.isYoutube, true);
    assert.equal(ctx.hasForcedClient, true);
    assert.equal(ctx.denoStatus, "missing");
    assert.equal(ctx.ytdlpOutdated, true);
    assert.equal(ctx.failedItemCount, 2);
    assert.equal(ctx.failedVideoUrl, "https://www.youtube.com/watch?v=IbJPqs3c1uo");
  });

  it("rewrites retry args for default client, tv_safari, cookies, relaxed format, and explicit format ID", () => {
    const baseVideoArgs = [
      "--no-playlist",
      "-f",
      "bv*[height<=1080]+ba/b[height<=1080]/b",
      "-S",
      "res:1080,vcodec:h264,acodec:aac,ext:mp4",
      "--extractor-args",
      "youtube:player_client=android,web",
      "-P",
      "D:\\Downloads",
      "https://www.youtube.com/watch?v=abc",
    ];

    const defaultClient = buildRetryYtdlpArgs(baseVideoArgs, {
      playerClient: "default",
    });
    assert.equal(defaultClient.includes("--extractor-args"), false);
    assert.equal(defaultClient.at(-1), "https://www.youtube.com/watch?v=abc");

    const tvSafari = buildRetryYtdlpArgs(baseVideoArgs, {
      playerClient: "tv,web_safari",
      cookiesBrowser: "chrome",
    });
    assert.equal(
      tvSafari[tvSafari.indexOf("--extractor-args") + 1],
      "youtube:player_client=tv,web_safari",
    );
    assert.equal(
      tvSafari[tvSafari.indexOf("--cookies-from-browser") + 1],
      "chrome",
    );
    assert.equal(tvSafari.at(-1), "https://www.youtube.com/watch?v=abc");

    const relaxedVideo = buildRetryYtdlpArgs(baseVideoArgs, { relaxFormat: true });
    assert.equal(relaxedVideo.includes("-S"), false);
    assert.equal(relaxedVideo[relaxedVideo.indexOf("-f") + 1], "b/bv*+ba/best");

    const baseAudioArgs = [
      "-f",
      "ba/b",
      "-S",
      "acodec:mp3,aext:mp3",
      "-x",
      "--audio-format",
      "mp3",
      "https://www.youtube.com/watch?v=abc",
    ];
    const relaxedAudio = buildRetryYtdlpArgs(baseAudioArgs, { relaxFormat: true });
    assert.equal(relaxedAudio.includes("-S"), false);
    assert.equal(relaxedAudio[relaxedAudio.indexOf("-f") + 1], "ba/b/best");

    const specificFmt = buildRetryYtdlpArgs(baseVideoArgs, { formatId: "137+ba/137" });
    assert.equal(specificFmt.includes("-S"), false);
    assert.equal(specificFmt[specificFmt.indexOf("-f") + 1], "137+ba/137");
  });

  it("builds format-list extra args cleanly", () => {
    const base = [
      "--extractor-args",
      "youtube:player_client=android,web",
      "--cookies-from-browser",
      "edge",
      "https://www.youtube.com/watch?v=abc",
    ];
    assert.deepEqual(
      buildFormatListExtraArgs({ baseArgs: base, clientMode: "default" }),
      ["--cookies-from-browser", "edge"],
    );
    assert.deepEqual(
      buildFormatListExtraArgs({
        baseArgs: base,
        clientMode: "tv_safari",
        cookiesBrowser: "none",
      }),
      ["--extractor-args", "youtube:player_client=tv,web_safari"],
    );
  });
});

import "./setup.js";
import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import esbuild from "esbuild";

const entryPath = path.resolve("frontend/src/config/mediaPresetsHub.ts");
const frontendSrc = path.resolve("frontend/src");

const built = await esbuild.build({
  entryPoints: [entryPath],
  bundle: true,
  write: false,
  format: "esm",
  platform: "browser",
  plugins: [
    {
      name: "alias-at",
      setup(build) {
        build.onResolve({ filter: /^@\// }, (args) => {
          const rel = args.path.slice(2);
          const candidate = path.resolve(frontendSrc, rel);
          return {
            path: candidate.endsWith(".ts") || candidate.endsWith(".tsx")
              ? candidate
              : `${candidate}.ts`,
          };
        });
      },
    },
  ],
});

const mod = await import(
  `data:text/javascript;base64,${Buffer.from(built.outputFiles[0].text).toString("base64")}`
);

const {
  listHubPresets,
  filterHubPresets,
  exportCustomPresetBundle,
  importCustomPresetBundle,
} = mod;

describe("mediaPresetsHub", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("lists built-in presets and filters by category, toolId, and search query", () => {
    const all = listHubPresets();
    assert.ok(all.length >= 16, "should list all built-in presets");

    const audio = filterHubPresets(all, { category: "audio" });
    assert.ok(audio.length > 0);
    assert.ok(audio.every((p) => p.category === "audio"));

    const convertOnly = filterHubPresets(all, { toolId: "convert" });
    assert.ok(convertOnly.length >= 4);
    assert.ok(convertOnly.every((p) => p.toolId === "convert"));

    const hevcMatches = filterHubPresets(all, { query: "hevc" });
    assert.ok(hevcMatches.length >= 2);
    assert.ok(
      hevcMatches.some((p) => p.id === "hq-hevc" && p.toolId === "convert"),
    );
  });

  it("validates bundle format, version, and presets payload on import", () => {
    assert.throws(
      () => importCustomPresetBundle("not-json"),
      SyntaxError,
    );
    assert.throws(
      () =>
        importCustomPresetBundle(
          JSON.stringify({ format: "wrong", version: 1, presets: {} }),
        ),
      /Unsupported media preset bundle format/,
    );
    assert.throws(
      () =>
        importCustomPresetBundle(
          JSON.stringify({
            format: "anedikit-media-presets",
            version: 99,
            presets: {},
          }),
        ),
      /Unsupported media preset bundle format/,
    );
    assert.throws(
      () =>
        importCustomPresetBundle(
          JSON.stringify({
            format: "anedikit-media-presets",
            version: 1,
            presets: null,
          }),
        ),
      /missing a valid 'presets' object/,
    );
  });

  it("imports valid custom presets, skips malformed items, and exports bundle cleanly", () => {
    const payload = {
      format: "anedikit-media-presets",
      version: 1,
      exportedAt: "2026-12-25T00:00:00.000Z",
      presets: {
        convert: [
          {
            id: "my-fast-mp4",
            label: "My Fast MP4",
            values: { "cvt-container": "mp4", "cvt-preset": "fast" },
          },
          { id: 123, label: "Broken ID", values: {} },
          { id: "no-values", label: "Missing values" },
        ],
        empty_tool: [],
      },
    };

    const result = importCustomPresetBundle(JSON.stringify(payload));
    assert.equal(result.importedCount, 1);
    assert.deepEqual(result.toolsUpdated, ["convert"]);

    const customItems = filterHubPresets(listHubPresets(), {
      category: "custom",
    });
    assert.equal(customItems.length, 1);
    assert.equal(customItems[0].id, "my-fast-mp4");
    assert.equal(customItems[0].source, "custom");

    const exported = exportCustomPresetBundle();
    assert.equal(exported.format, "anedikit-media-presets");
    assert.equal(exported.version, 1);
    assert.equal(exported.presets.convert.length, 1);
    assert.equal(exported.presets.convert[0].label, "My Fast MP4");
  });
});

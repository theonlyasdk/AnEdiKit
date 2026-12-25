import "./setup.js";
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import esbuild from "esbuild";

const tsPath = path.resolve("frontend/src/lib/toolVersions.ts");
const tsSource = fs.readFileSync(tsPath, "utf8");
const { code } = esbuild.transformSync(tsSource, {
  loader: "ts",
  format: "esm",
});
const mod = await import(
  `data:text/javascript;base64,${Buffer.from(code).toString("base64")}`
);

const {
  compareVersions,
  getToolStatus,
  extractReleaseVersion,
  isMissingVersion,
} = mod;

describe("toolVersions helper", () => {
  it("compares SemVer numerically (handles multi-digit segments)", () => {
    assert.equal(compareVersions("2.9.8", "2.9.8"), 0);
    assert.equal(compareVersions("v2.9.8", "2.9.8"), 0);
    assert.equal(compareVersions("2.9.8", "2.9.10"), -1);
    assert.equal(compareVersions("2.9.10", "2.9.8"), 1);
    assert.equal(compareVersions("2.10.0", "2.9.8"), 1);
  });

  it("compares CalVer and YYYY-MM-DD dates accurately", () => {
    assert.equal(compareVersions("2026.11.23", "2026.11.23"), 0);
    assert.equal(compareVersions("2026.11.23", "2026.12.01"), -1);
    assert.equal(compareVersions("2026-12-05", "2026-12-05"), 0);
    assert.equal(compareVersions("2026-12-05", "2026-12-06"), -1);
    assert.equal(compareVersions("6.1", "2026-12-05"), -1);
  });

  it("classifies tool status as up_to_date, update_available, missing, or unknown_latest", () => {
    assert.equal(getToolStatus(undefined, "2.9.8", true), "checking");
    assert.equal(getToolStatus("Not Found", "2.9.8", false), "missing");
    assert.equal(getToolStatus("Unknown", "2.9.8", false), "missing");
    assert.equal(getToolStatus("2.9.8", "2.9.8", false), "up_to_date");
    assert.equal(getToolStatus("2.10.0", "2.9.8", false), "up_to_date");
    assert.equal(getToolStatus("2.9.8", "2.9.10", false), "update_available");
    assert.equal(getToolStatus("2026-12-05", "2026-12-05", false), "up_to_date");
    assert.equal(getToolStatus("2026-12-05", undefined, false), "unknown_latest");
    assert.equal(isMissingVersion("Not Found"), true);
    assert.equal(isMissingVersion("2.9.8"), false);
  });

  it("extracts release version strings from GitHub API payloads", () => {
    assert.equal(
      extractReleaseVersion(
        { published_at: "2026-12-05T01:23:45Z", tag_name: "latest" },
        "published_date",
      ),
      "2026-12-05",
    );
    assert.equal(
      extractReleaseVersion({ tag_name: "v2.9.8" }, "semver"),
      "2.9.8",
    );
    assert.equal(
      extractReleaseVersion({ tag_name: "2026.11.23" }, "tag"),
      "2026.11.23",
    );
  });
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { LAYOUT_PRESETS } from "../lib/presets/layout-presets.js";

// Phase 7d — the legacy BUILTIN_SECTIONS / BUILTIN_WIDGETS / BUILTIN_BLOG_POST_WIDGETS
// presets were deleted with the legacy discovery subsystem (no consumer: the v3
// admin UI is retired, the theme reads block-catalog.json). Only the v4
// LAYOUT_PRESETS remain.

test("LAYOUT_PRESETS includes blog, cv, hybrid", () => {
  const ids = LAYOUT_PRESETS.map((p) => p.id);
  assert.deepEqual(ids, ["blog", "cv", "hybrid"]);
});

test("LAYOUT_PRESETS each have layout + hero + sections + sidebar", () => {
  for (const p of LAYOUT_PRESETS) {
    assert.ok(["single-column", "two-column", "full-width-hero"].includes(p.layout));
    assert.ok(p.hero && typeof p.hero.enabled === "boolean");
    assert.ok(Array.isArray(p.sections));
    assert.ok(Array.isArray(p.sidebar));
  }
});

test("every recipe can be published, whatever plugins the site has", async () => {
  const { LAYOUT_PRESETS: presets, presetForCatalog } = await import("../lib/presets/layout-presets.js");
  const { BUILTIN_BLOCKS } = await import("../lib/presets/builtin-blocks.js");
  const { buildHomepageTree } = await import("../lib/storage/migrate-v3-to-v4.js");
  const { validateComposition } = await import("../lib/validators/composition.js");
  const open = { type: "object", additionalProperties: false, properties: { maxItems: { type: "integer" } } };
  const plugins = ["cv-experience", "cv-skills", "cv-education", "cv-interests", "cv-projects-work", "cv-projects-personal", "github-repos", "blogroll", "funkwhale"]
    .map((id) => ({ id, schema: open }));
  const used = new Set(presets.flatMap((p) => [...p.sections, ...p.sidebar]).map((b) => b.type));
  const known = new Set([...BUILTIN_BLOCKS, ...plugins].map((entry) => entry.id));
  assert.deepEqual([...used].filter((type) => !known.has(type)), [], "no recipe names a block that does not exist");

  for (const catalog of [BUILTIN_BLOCKS, [...BUILTIN_BLOCKS, ...plugins]]) {
    for (const preset of presets) {
      let n = 0;
      const tree = buildHomepageTree(presetForCatalog(preset, catalog), (prefix) => `${prefix}_${++n}`);
      const result = validateComposition({ schemaVersion: 4, kind: "homepage", tree }, catalog);
      assert.deepEqual(result.errors, [], preset.id);
    }
  }
});

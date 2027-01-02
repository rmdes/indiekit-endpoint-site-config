import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setImmediate as tick } from "node:timers/promises";

import SiteConfigEndpoint from "../index.js";
import { writeAtomic, removeStagingFiles } from "../lib/render/write-atomic.js";

const temporary = () => mkdtemp(path.join(tmpdir(), "site-config-"));

/** Just enough of a MongoDB database for the start */
function fakeDatabase(documents = {}) {
  return {
    collection: (name) => ({
      findOne: async ({ _id }) => documents[name]?.[_id] ?? null,
      find: () => ({ toArray: async () => [] }),
      insertOne: async (doc) => { (documents[name] ??= {})[doc._id] = doc; },
      replaceOne: async ({ _id }, doc) => { (documents[name] ??= {})[_id] = doc; },
      updateOne: async () => ({}),
    }),
  };
}

function fakeIndiekit(database = false) {
  return {
    config: { application: {}, publication: {} },
    publication: {},
    endpoints: new Set(),
    addEndpoint(endpoint) { this.endpoints.add(endpoint); },
    addCollection() {},
    database,
  };
}

const identity = { name: "Ada", avatar: "https://a.example/a.png", bio: "Hi" };
const stored = () => ({ siteConfig: { primary: { _id: "primary", identity } } });

test("without a database, files that exist are left alone", async () => {
  const contentDir = await temporary();
  const data = path.join(contentDir, "_data");
  await mkdir(data);
  const files = ["theme.css", "critical.css", "site-config.json", "homepage.json"];
  for (const file of files) await writeFile(path.join(data, file), "kept");

  const indiekit = fakeIndiekit(false);
  const endpoint = new SiteConfigEndpoint({ contentDir });
  await endpoint.init(indiekit);
  assert.ok(endpoint.routes);
  await endpoint.started;

  for (const file of files) {
    assert.equal(await readFile(path.join(data, file), "utf8"), "kept", file);
  }
});

test("a database that opens after the plugins is used (Indiekit beta.33)", async () => {
  const contentDir = await temporary();
  const indiekit = fakeIndiekit(false);
  const endpoint = new SiteConfigEndpoint({ contentDir });
  await endpoint.init(indiekit);
  await tick();
  indiekit.database = fakeDatabase(stored());
  assert.ok(endpoint.routes);
  await endpoint.started;

  const site = JSON.parse(await readFile(path.join(contentDir, "_data/site-config.json"), "utf8"));
  assert.equal(site.identity.name, "Ada");
});

test("blocks of plugins that load later are in the catalogue", async () => {
  const contentDir = await temporary();
  const indiekit = fakeIndiekit(fakeDatabase(stored()));
  const endpoint = new SiteConfigEndpoint({ contentDir });
  await endpoint.init(indiekit);
  await tick();
  const { BUILTIN_BLOCKS } = await import("../lib/presets/builtin-blocks.js");
  indiekit.addEndpoint({ name: "Later", blocks: [{ ...BUILTIN_BLOCKS[0], id: "later" }] });
  assert.ok(endpoint.routes);
  await endpoint.started;

  const catalog = JSON.parse(await readFile(path.join(contentDir, "_data/block-catalog.json"), "utf8"));
  assert.ok(catalog.blocks.some((block) => block.id === "later"));
});

test("a second start changes no file", async () => {
  const contentDir = await temporary();
  const data = path.join(contentDir, "_data");
  const database = fakeDatabase(stored());
  const start = async () => {
    const endpoint = new SiteConfigEndpoint({ contentDir });
    await endpoint.init(fakeIndiekit(database));
    assert.ok(endpoint.routes);
    assert.equal(endpoint.routes, endpoint.routes);
    await endpoint.started;
    const files = (await readdir(data, { recursive: true })).filter((f) => /\.(json|css)$/.test(f));
    return Promise.all(files.map(async (f) => [f, (await stat(path.join(data, f))).mtimeMs, await readFile(path.join(data, f), "utf8")]));
  };
  const first = await start();
  assert.ok(first.length >= 6);
  assert.deepEqual(await start(), first);
});

test("writeAtomic leaves no staging file when it fails", async () => {
  const directory = await temporary();
  await mkdir(path.join(directory, "taken"));
  await assert.rejects(writeAtomic(path.join(directory, "taken"), "x"));
  assert.deepEqual(await readdir(directory), ["taken"]);
});

test("removeStagingFiles removes only our own old staging files", async () => {
  const directory = await temporary();
  const old = new Date(Date.now() - 2 * 60 * 60 * 1000);
  for (const name of ["theme.css.00389e0091dd.tmp", "theme.css.ffffffffffff.tmp", "other.tmp", "theme.css"]) {
    await writeFile(path.join(directory, name), "");
    if (!name.includes("ffff")) await utimes(path.join(directory, name), old, old);
  }
  assert.equal(await removeStagingFiles(directory), 1);
  assert.deepEqual((await readdir(directory)).sort(), ["other.tmp", "theme.css", "theme.css.ffffffffffff.tmp"]);
});

test("saving the same settings again gives the same file", async () => {
  const { renderSiteJson } = await import("../lib/render/write-site-json.js");
  const { mergeWithDefaults } = await import("../lib/storage/get-site-config.js");
  const render = (updatedAt) => renderSiteJson({ ...mergeWithDefaults({ identity }), updatedAt });
  assert.equal(render("2027-01-01T00:00:00.000Z"), render("2027-01-02T00:00:00.000Z"));
});

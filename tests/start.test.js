import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, readdir, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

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

/** Start the plugin; `later` is what happens before the first check */
async function start(t, indiekit, contentDir, later = () => {}) {
  t.mock.timers.enable({ apis: ["setInterval"] });
  const endpoint = new SiteConfigEndpoint({ contentDir });
  await endpoint.init(indiekit);
  await later();
  const check = async () => {
    t.mock.timers.tick(5000);
    await endpoint._catalog;
    await endpoint._started;
  };
  await check();
  t.after(() => endpoint.destroy());
  return { endpoint, check };
}
const loaded = (indiekit) => { indiekit.publication.postTemplate = () => {}; };
const read = async (contentDir, file) => JSON.parse(await readFile(path.join(contentDir, "_data", file), "utf8"));

test("without a database, settings files are left alone; the blocks are known", async (t) => {
  const contentDir = await temporary();
  const data = path.join(contentDir, "_data");
  await mkdir(data);
  const files = ["theme.css", "critical.css", "site-config.json", "homepage.json"];
  for (const file of files) await writeFile(path.join(data, file), "kept");

  const indiekit = fakeIndiekit(false);
  const { check } = await start(t, indiekit, contentDir, () => loaded(indiekit));
  await check();

  for (const file of files) {
    assert.equal(await readFile(path.join(data, file), "utf8"), "kept", file);
  }
  assert.ok((await read(contentDir, "block-catalog.json")).blocks.length > 0);
});

test("waits for the other plugins and for the database, in any order", async (t) => {
  const contentDir = await temporary();
  const { BUILTIN_BLOCKS } = await import("../lib/presets/builtin-blocks.js");
  const indiekit = fakeIndiekit(fakeDatabase(stored()));
  const { check } = await start(t, indiekit, contentDir);
  await assert.rejects(read(contentDir, "site-config.json"), "not before every plugin is loaded");

  const { database } = indiekit;
  indiekit.database = false;
  indiekit.addEndpoint({ name: "Later", blocks: [{ ...BUILTIN_BLOCKS[0], id: "later" }] });
  loaded(indiekit);
  await check();
  await assert.rejects(read(contentDir, "site-config.json"), "not before the database is open");

  indiekit.database = database;
  await check();
  assert.equal((await read(contentDir, "site-config.json")).identity.name, "Ada");
  assert.ok((await read(contentDir, "block-catalog.json")).blocks.some((block) => block.id === "later"));
});

test("starts once, and destroy() ends the waiting", async (t) => {
  const contentDir = await temporary();
  const indiekit = fakeIndiekit(fakeDatabase(stored()));
  const { endpoint, check } = await start(t, indiekit, contentDir, () => loaded(indiekit));
  const first = endpoint._started;
  await check();
  assert.equal(endpoint._started, first);

  const other = new SiteConfigEndpoint({ contentDir });
  await other.init(indiekit);
  other.destroy();
  t.mock.timers.tick(5000);
  assert.equal(other._started, undefined);
});

test("a second start changes no file", async (t) => {
  const contentDir = await temporary();
  const data = path.join(contentDir, "_data");
  const database = fakeDatabase(stored());
  const files = async () => {
    const names = (await readdir(data, { recursive: true })).filter((f) => /\.(json|css)$/.test(f));
    return Promise.all(names.map(async (f) => [f, (await stat(path.join(data, f))).mtimeMs, await readFile(path.join(data, f), "utf8")]));
  };
  const once = async () => {
    const indiekit = fakeIndiekit(database);
    loaded(indiekit);
    const endpoint = new SiteConfigEndpoint({ contentDir });
    await endpoint.init(indiekit);
    t.mock.timers.tick(5000);
    await endpoint._started;
  };
  t.mock.timers.enable({ apis: ["setInterval"] });
  await once();
  const first = await files();
  assert.ok(first.length >= 6);
  await once();
  assert.deepEqual(await files(), first);
});

test("a saved page loses the old hero setting, in its draft and earlier versions too", async () => {
  const { removeShowSocialLinks } = await import("../lib/storage/migrate-hero-social.js");
  const hero = { block: "section", id: "h", type: "hero", config: { showSocial: true, showSocialLinks: true } };
  const tree = { block: "container", id: "r", children: [hero] };
  const updates = [];
  const db = { collection: () => ({
    find: () => ({ toArray: async () => [{ _id: "homepage", tree, history: [{ tree, label: "x" }] }, { _id: "page:x", tree: { children: [] } }] }),
    updateOne: async (query, change) => updates.push([query, change]),
  }) };
  assert.equal(await removeShowSocialLinks(db), 1);
  const clean = { ...tree, children: [{ ...hero, config: { showSocial: true } }] };
  assert.deepEqual(updates, [[{ _id: "homepage" }, { $set: { tree: clean, history: [{ tree: clean, label: "x" }] } }]]);
  assert.equal(hero.config.showSocialLinks, true, "the original is not changed in place");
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

/**
 * The one way this plugin writes a file the site build reads.
 * @module render/write-atomic
 */

import { mkdir, readdir, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import path from "node:path";

// Our own staging files only: `<name>.<12 hex digits>.tmp`
const STAGING_FILE = /\.[0-9a-f]{12}\.tmp$/;
const ONE_HOUR = 60 * 60 * 1000;

/**
 * Write a file in one step (staging file, then rename), so the build never
 * reads half of it. Nothing is written when the content is already there, and
 * no staging file stays behind when writing fails (a full disk, for example).
 *
 * @param {string} outputPath - Destination
 * @param {string} content - Full content
 * @returns {Promise<string>} The destination
 */
export async function writeAtomic(outputPath, content) {
  const current = await readFile(outputPath, "utf8").catch(() => undefined);
  if (current === content) return outputPath;

  await mkdir(path.dirname(outputPath), { recursive: true });
  const staging = `${outputPath}.${randomBytes(6).toString("hex")}.tmp`;
  try {
    await writeFile(staging, content, "utf8");
    await rename(staging, outputPath);
  } catch (error) {
    await unlink(staging).catch(() => {});
    throw error;
  }
  return outputPath;
}

/**
 * Remove staging files that earlier versions left behind. Recent ones are
 * kept: they may belong to a write that is still going on.
 *
 * @param {string} directory - Folder to clean (not its subfolders)
 * @returns {Promise<number>} How many were removed
 */
export async function removeStagingFiles(directory) {
  const names = await readdir(directory).catch(() => []);
  let removed = 0;
  for (const name of names.filter((name) => STAGING_FILE.test(name))) {
    const file = path.join(directory, name);
    try {
      if (Date.now() - (await stat(file)).mtimeMs < ONE_HOUR) continue;
      await unlink(file);
      removed += 1;
    } catch {
      // Gone already, or not ours to remove
    }
  }
  return removed;
}

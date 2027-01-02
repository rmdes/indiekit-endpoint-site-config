/**
 * One-time clean-up of `showSocialLinks` in saved hero blocks. The theme never
 * read it; `showSocial` is the setting that works. Safe to run at every start:
 * it only writes pages that still have the old one.
 *
 * @module storage/migrate-hero-social
 */

const OLD = "showSocialLinks";

/** @param {unknown} value @returns {unknown} A copy without the setting in any hero block */
function withoutOld(value) {
  if (Array.isArray(value)) return value.map((item) => withoutOld(item));
  if (!value || typeof value !== "object") return value;
  const copy = Object.fromEntries(Object.entries(value).map(([key, item]) => [key, withoutOld(item)]));
  if (copy.block === "section" && copy.type === "hero" && copy.config) delete copy.config[OLD];
  return copy;
}

/**
 * @param {object} db - Indiekit.database
 * @returns {Promise<number>} How many pages were changed
 */
export async function removeShowSocialLinks(db) {
  const compositions = db.collection("compositions");
  let changed = 0;
  for (const doc of await compositions.find({}).toArray()) {
    // Earlier versions too: restoring one makes it a draft again
    const fields = Object.fromEntries(
      ["tree", "draftTree", "history"]
        .filter((name) => JSON.stringify(doc[name] ?? null).includes(`"${OLD}"`))
        .map((name) => [name, withoutOld(doc[name])]),
    );
    if (Object.keys(fields).length === 0) continue;
    await compositions.updateOne({ _id: doc._id }, { $set: fields });
    changed += 1;
  }
  return changed;
}

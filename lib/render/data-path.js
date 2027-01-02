import path from "node:path";

/**
 * A file or folder the site is built from, in the configured content directory
 * @param {object} Indiekit - Indiekit instance
 * @param {...string} names - Path below `_data`
 * @returns {string}
 */
export const dataPath = (Indiekit, ...names) =>
  path.join(Indiekit.config?.application?.contentDir || "/app/data/content", "_data", ...names);

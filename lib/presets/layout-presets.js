/**
 * Layout presets — quick-start configurations for common homepage styles.
 * @module presets/layout-presets
 */

/**
 * A recipe without the blocks this site does not have: a page with an unknown
 * block cannot be published.
 * @param {object} preset - One of LAYOUT_PRESETS
 * @param {Array<{id: string}>} catalog - Blocks of this site
 * @returns {object}
 */
export function presetForCatalog(preset, catalog) {
  const ids = new Set(catalog.map((entry) => entry.id));
  const available = (blocks) => blocks.filter((block) => ids.has(block.type));
  return {
    ...preset,
    sections: available(preset.sections),
    sidebar: available(preset.sidebar),
    footer: available(preset.footer),
  };
}

export const LAYOUT_PRESETS = Object.freeze([
  {
    id: "blog",
    label: "Blog",
    description: "Recent posts front and center",
    icon: "newspaper",
    layout: "two-column",
    hero: { enabled: true, showSocial: true },
    sections: [
      { type: "hero", config: {} },
      { type: "recent-posts", config: { maxItems: 15 } },
    ],
    sidebar: [
      { type: "search", config: {} },
      { type: "author-card", config: {} },
      { type: "social-activity", config: {} },
      { type: "recent-posts", config: { maxItems: 5 } },
    ],
    footer: [],
  },
  {
    id: "cv",
    label: "CV / Portfolio",
    description: "Professional profile with experience and projects",
    icon: "briefcase",
    layout: "full-width-hero",
    hero: { enabled: true, showSocial: true },
    sections: [
      { type: "hero", config: {} },
      { type: "cv-experience", config: {} },
      { type: "cv-skills", config: {} },
      { type: "cv-projects-work", config: {} },
      { type: "cv-projects-personal", config: {} },
      { type: "cv-education", config: {} },
      { type: "cv-interests", config: {} },
    ],
    sidebar: [
      { type: "search", config: {} },
      { type: "social-activity", config: {} },
      { type: "github-repos", config: {} },
      { type: "blogroll", config: {} },
      { type: "recent-posts", config: {} },
      { type: "funkwhale", config: {} },
      { type: "author-card", config: {} },
    ],
    footer: [],
  },
  {
    id: "hybrid",
    label: "Hybrid",
    description: "Blog posts with CV highlights",
    icon: "layout",
    layout: "two-column",
    hero: { enabled: true, showSocial: true },
    sections: [
      { type: "hero", config: {} },
      { type: "cv-experience", config: { maxItems: 3 } },
      { type: "recent-posts", config: { maxItems: 10 } },
      { type: "cv-projects-personal", config: { maxItems: 3 } },
    ],
    sidebar: [
      { type: "search", config: {} },
      { type: "author-card", config: {} },
      { type: "social-activity", config: {} },
      { type: "github-repos", config: {} },
      { type: "blogroll", config: {} },
    ],
    footer: [],
  },
]);

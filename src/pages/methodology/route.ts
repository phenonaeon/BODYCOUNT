// Where the methodology page lives (D-023: plain multi-page links, no router).
//
// One source of truth for the page's path: vite.config.ts builds this file as
// a rollup input, and scenes link to it through mountJournalismControls'
// `methodologyHref`. The path is the same in dev and in the build, because a
// multi-page Vite build keeps each HTML input's path relative to the root.
//
// Pure module: no DOM, no Vite imports (node-tested in tools/ui/journalism.mts).

/** The page's HTML input, relative to the project root. */
export const METHODOLOGY_PAGE = 'src/pages/methodology/index.html';

/**
 * Absolute href of the methodology page for a deployment base.
 * Scenes pass `import.meta.env.BASE_URL`. The base must be absolute ("/" or
 * "/sub/"): a relative base would resolve against each scene's own folder.
 */
export function methodologyHref(base = '/'): string {
  if (!base.startsWith('/') || !base.endsWith('/')) {
    throw new Error(`methodologyHref: base must start and end with "/", got "${base}"`);
  }
  return `${base}${METHODOLOGY_PAGE}`;
}

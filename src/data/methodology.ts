// Methodology page content (M2 journalism surface, Q3), as structured data.
//
// Two kinds of block only:
//   - `quote`: text copied verbatim from a repo document. tools/ui/journalism.mts
//     checks that every quote is an exact substring of the file it cites, so
//     nothing here can drift from, or add to, what the project has written.
//   - `todo-user`: a placeholder for words only the author can supply. The page
//     renders them visibly, and renderMethodology refuses to render them when
//     asked for a publishable page.
// Section headings are structural labels, not claims.
//
// Quotes are scaffolding: several carry internal markup (column names in
// backticks) and the author may want to rewrite them for the public voice.
//
// Pure data module: no DOM, no Vite imports.

export const TODO_USER = 'TODO-USER';

export type MethodologyBlock =
  | { kind: 'quote'; text: string; source: string }
  | { kind: 'todo-user'; prompt: string };

export interface MethodologySection {
  id: string;
  heading: string;
  blocks: MethodologyBlock[];
}

const q = (source: string, text: string): MethodologyBlock => ({ kind: 'quote', text, source });
const todo = (prompt: string): MethodologyBlock => ({ kind: 'todo-user', prompt });

const SCHEMA = 'BODYCOUNT-schema.md';
const TAXONOMY = 'BODYCOUNT-taxonomy.md';
const README = 'README-First.md';
const DECISIONS = 'tasks/decisions.md';
const SPEC = 'BODYCOUNT-design-spec.md';

export const METHODOLOGY_SECTIONS: readonly MethodologySection[] = [
  {
    id: 'scope',
    heading: 'What is counted',
    blocks: [
      q(README, 'The taxonomy work for BODYCOUNT (`BODYCOUNT-taxonomy.md`) catalogues seventeen categories of what we are calling pseudomurder — deaths that result from decisions, structures, and systems rather than from named perpetrators.'),
      todo('Inclusion criteria: what makes an event eligible for the corpus, and what is excluded.'),
    ],
  },
  {
    id: 'counts',
    heading: 'How a count is recorded',
    blocks: [
      q(SCHEMA, '`low`, `mid`, `high` are integer counts of human deaths attributable to the event. They are total over `start..end`, not annualized.'),
      q(SCHEMA, 'For chronic causes where annualized rates are the primary figure (tobacco, air pollution, etc.), `mid` is `(annual rate × (end_year − start_year))`. Annualized rates also appear in the `notes` cell explicitly so the human reader can see the underlying figure.'),
      q(SCHEMA, 'For events with no defensible total, all three are `—`.'),
      q(DECISIONS, 'An event whose sources give no figure does **not** pulse: it **quivers**.'),
      q(DECISIONS, 'Its source card says "Count not established in the sources."'),
      todo('How low, mid and high are chosen when sources disagree, and how the mid is set (it is not always the midpoint).'),
      todo('How contested figures are handled and shown (the schema reserves a controversy_notes field for this).'),
      todo('Whether running totals may double-count where one event contains another (for example a global chronic cause and a local site of it), and how the page says so.'),
    ],
  },
  {
    id: 'placement',
    heading: 'Where a tombstone stands',
    blocks: [
      q(SCHEMA, 'A single coordinate. The tombstone is placed exactly there. Bhopal, Hawks Nest, Banqiao.'),
      q(SCHEMA, 'chronic events are placed at the location of the presiding entity most responsible. Corporate HQ, capital of the responsible state, site of the policy decision. The choice is editorial and load-bearing; every `pseudomurderer` row is reviewed before merging.'),
      q(DECISIONS, 'For **geographically-concentrated** pseudomurder — wars, polygon-bound famines, point-located industrial disasters — the primary stays at the harm site (`location_kind ∈ {polyline, polygon, discrete}`) and the responsible state-legislative actor goes in the `accomplices` column as a `state:` entry.'),
      q(DECISIONS, 'The bodies are where the bodies are.'),
      todo('Plain-language statement of the state-legislative primary rule (D-012) for distance-distributed harms.'),
    ],
  },
  {
    id: 'accomplices',
    heading: 'Accomplices',
    blocks: [
      q(SCHEMA, 'The visual language is "principal and conspirators," not "equal partners" — the relationship is hierarchical, but the conspirators are *visible* rather than buried in prose.'),
      q(DECISIONS, 'There is no UI mode in which a primary tombstone is shown without its accomplices; the relationship is non-disablable.'),
      todo('How an accomplice is chosen and what evidence is required to name a state, corporate or harm-site accomplice.'),
    ],
  },
  {
    id: 'sources',
    heading: 'Sources',
    blocks: [
      q(TAXONOMY, 'Research compiled from: World Peace Foundation famine database, Our World in Data, Wikipedia (multiple articles on individual events), ITV *Kingdom Uncovered* (2024), Human Rights Watch, FairSquare, The Guardian, academic sources (Amartya Sen, Adam Hochschild, Mike Davis, Utsa Patnaik, Anne Applebaum, Dan Erikson), BC provincial archives, Stanford Chinese Railroad Workers Project, International Campaign for Justice in Bhopal, Britannica, Slave Voyages Database, and journalistic sources documented per row in `sources` column.'),
      todo('Citation standard: what a source handle resolves to (BODYCOUNT-sources.md, Phase 2), access dates, archived copies, and permalinks per event.'),
    ],
  },
  {
    id: 'timeline',
    heading: 'Annual figures',
    blocks: [
      q(SCHEMA, 'A timeline row is *not* an event in itself — it is an annualized projection of a taxonomy event into a specific year.'),
      todo('How annual figures are derived from event totals, for readers.'),
    ],
  },
  {
    id: 'individual-life',
    heading: 'One identifiable life',
    blocks: [
      q(SPEC, 'A single named, sourced individual presented on their own terms and kept apart from the count. Only then does the count release. The user can zoom between the person and the pile.'),
      todo('Sourcing and consent standard for naming an individual, and how families or communities can ask for a change.'),
    ],
  },
  {
    id: 'corrections',
    heading: 'Corrections',
    blocks: [
      todo('Corrections policy: how to report an error, who reviews it, how quickly, and how corrections are published (the log below is generated from BODYCOUNT-corrections.md).'),
    ],
  },
  {
    id: 'accessibility',
    heading: 'Accessibility',
    blocks: [
      todo('Accessibility statement: conformance target (WCAG 2.2 AA), the text and number alternatives, known limitations, and a contact for reporting a barrier.'),
    ],
  },
  {
    id: 'about',
    heading: 'Who made this',
    blocks: [
      q(TAXONOMY, 'Compiled April 2026 for XRMAX thesis track / Sheridan MAGIE.'),
      todo('Author, affiliation, funding, conflicts of interest, and contact.'),
    ],
  },
];

/**
 * The content note shown at the start (Q3: short, factual, non-blocking).
 * Its wording is the author's to write; until then it is a visible placeholder.
 */
export const CONTENT_NOTE = `${TODO_USER}: short factual content note (Q3). One or two sentences.`;

export function hasTodoUser(text: string): boolean {
  return text.includes(TODO_USER);
}

/** Every placeholder still waiting for the author's words, for reports and ship checks. */
export function methodologyTodos(sections: readonly MethodologySection[] = METHODOLOGY_SECTIONS): { section: string; prompt: string }[] {
  return sections.flatMap((s) =>
    s.blocks.flatMap((b) => (b.kind === 'todo-user' ? [{ section: s.id, prompt: b.prompt }] : [])),
  );
}

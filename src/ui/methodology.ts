// Methodology page and corrections log (M2 journalism surface, Q3).
//
// Renders the structured sections in src/data/methodology.ts: verbatim
// repo-doc quotes and visible TODO-USER placeholders. With `publishable: true`
// it throws while any placeholder remains, so a page with missing author
// words cannot be shipped by accident.
//
// Accessibility: one <h1>, an <h2> per section, a table of contents as a
// labelled <nav> of in-page links (SC 2.4.5, 2.4.6, 1.3.1); the corrections log
// is a <table> with a caption and column headers (scope="col"), inside a
// focusable, labelled scroll region so a narrow screen scrolls the table, not
// the page (SC 1.4.10, 2.1.1). Plain DOM; corpus and doc text only through
// textContent / appendInline.
//
// Structure: article.bc-methodology > h1, nav, div.bc-methodology-body >
// section… (the body wrapper lets a page lay the ToC beside the sections).

import type { CorrectionEntry } from '../data/corrections.ts';
import { METHODOLOGY_SECTIONS, TODO_USER, methodologyTodos, type MethodologySection } from '../data/methodology.ts';
import type { EventRecord } from '../data/parse.ts';
import { inlinePlainText } from '../data/inline.ts';
import { appendInline, el, ensureUiStyles } from './dom.ts';

export interface MethodologyOptions {
  sections?: readonly MethodologySection[];
  /** The validated corrections log (src/data/loadCorrections.ts). */
  corrections?: readonly CorrectionEntry[];
  /** Corpus events, to show event names beside ids in the log. */
  events?: readonly EventRecord[];
  /** Refuse to render while TODO-USER placeholders remain. */
  publishable?: boolean;
  /** Show which repo document each quote came from (for review, not for the public page). */
  showProvenance?: boolean;
  title?: string;
}

export function renderMethodology(parent: HTMLElement, opts: MethodologyOptions = {}): HTMLElement {
  ensureUiStyles(parent.ownerDocument);
  const sections = opts.sections ?? METHODOLOGY_SECTIONS;
  const todos = methodologyTodos(sections);
  if (opts.publishable && todos.length > 0) {
    throw new Error(`methodology: ${todos.length.toString()} ${TODO_USER} placeholder(s) remain (${todos.map((t) => t.section).join(', ')})`);
  }

  const page = el('article', undefined, 'bc-methodology');
  page.appendChild(el('h1', opts.title ?? 'Methodology'));

  const nav = el('nav');
  nav.setAttribute('aria-label', 'On this page');
  const toc = el('ul');
  for (const s of sections) {
    const li = el('li');
    const a = el('a', s.heading);
    a.href = `#${s.id}`;
    li.appendChild(a);
    toc.appendChild(li);
  }
  if (opts.corrections) {
    const li = el('li');
    const a = el('a', 'Corrections log');
    a.href = '#corrections-log';
    li.appendChild(a);
    toc.appendChild(li);
  }
  nav.appendChild(toc);
  page.appendChild(nav);

  const body = el('div', undefined, 'bc-methodology-body');
  for (const s of sections) {
    const section = el('section');
    section.id = s.id;
    section.setAttribute('aria-labelledby', `${s.id}-h`);
    const h = el('h2', s.heading);
    h.id = `${s.id}-h`;
    section.appendChild(h);
    for (const b of s.blocks) {
      const p = el('p');
      if (b.kind === 'quote') {
        appendInline(p, b.text);
        p.dataset.source = b.source;
        if (opts.showProvenance) p.appendChild(el('small', ` [${b.source}]`));
      } else {
        p.className = 'bc-todo-user';
        p.textContent = `${TODO_USER}: ${b.prompt}`;
      }
      section.appendChild(p);
    }
    body.appendChild(section);
  }

  if (opts.corrections) body.appendChild(renderCorrectionsLog(opts.corrections, opts.events ?? []));
  page.appendChild(body);
  parent.appendChild(page);
  return page;
}

export function renderCorrectionsLog(entries: readonly CorrectionEntry[], events: readonly EventRecord[]): HTMLElement {
  const names = new Map(events.map((e) => [e.id, inlinePlainText(e.name)] as const));
  const section = el('section');
  section.id = 'corrections-log';
  section.setAttribute('aria-labelledby', 'corrections-log-h');
  const h = el('h2', 'Corrections log');
  h.id = 'corrections-log-h';
  section.appendChild(h);

  if (entries.length === 0) {
    section.appendChild(el('p', 'No corrections have been published.'));
    return section;
  }

  const table = el('table');
  const caption = el('caption', `${entries.length.toString()} correction${entries.length === 1 ? '' : 's'}, newest first`);
  caption.id = 'corrections-log-caption';
  table.appendChild(caption);
  const head = el('thead');
  const hr = el('tr');
  for (const col of ['Date', 'Event', 'Field', 'Was', 'Now', 'Reason', 'Sources']) {
    const th = el('th', col);
    th.scope = 'col';
    hr.appendChild(th);
  }
  head.appendChild(hr);
  table.appendChild(head);

  const body = el('tbody');
  for (const c of [...entries].reverse()) {
    const tr = el('tr');
    const event = c.eventId === null ? 'Site-wide' : names.get(c.eventId) ?? `${c.eventId} (no longer in the corpus)`;
    const cells = [c.date, event, c.field, c.before ?? '(empty)', c.after ?? '(empty)', c.reason, c.sources.join(', ') || '—'];
    for (const text of cells) tr.appendChild(el('td', text));
    body.appendChild(tr);
  }
  table.appendChild(body);
  // Seven columns cannot reflow into 320 px; the region scrolls instead and is
  // a tab stop so keyboard users can scroll it too.
  const scroller = el('div', undefined, 'bc-table-scroll');
  scroller.setAttribute('role', 'region');
  scroller.setAttribute('aria-labelledby', caption.id);
  scroller.tabIndex = 0;
  scroller.appendChild(table);
  section.appendChild(scroller);
  return section;
}

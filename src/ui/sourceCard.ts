// Source card (todo M1.4e gray-box, M2 journalism surface Q3). Every
// tombstone opens to its count, low–high range, years, category, location,
// accomplices (D-011: always listed), sources and notes. Text goes in through
// textContent only; corpus strings are never parsed as HTML.
//
// Accessibility (WCAG 2.2 AA):
//   - A non-modal dialog (role="dialog", aria-modal="false"), named by its
//     heading and described by the count. Non-modal on purpose: the card sits
//     beside the globe, and the viewer may keep navigating the globe or the
//     site index while reading. Nothing behind it is made inert and focus is
//     not trapped; Tab leaves the card in normal order (SC 2.1.2).
//   - On open, focus moves to the heading (tabindex=-1), so a screen reader
//     announces the dialog name and count (SC 2.4.3). Opening another event
//     while it is open moves focus to the new heading.
//   - Escape (while focus is inside) and the Close button both call onClose.
//     When the card hides with focus inside it, focus returns to the element
//     that had it before the card opened, if that element still exists.
//   - The range is shown low–high with an en dash and read aloud as "low
//     estimate X, high estimate Y" (sr-only twin), because screen readers voice
//     an en dash inconsistently (SC 1.3.1).
//   - Accomplices and sources are lists. The full text equivalent
//     (textEquivalent.ts) is available in a "Plain-text summary" disclosure.
//
// Styling is the caller's (the earth bench styles .source-card); dom.ts adds
// only focus rings, target sizes and sr-only text.

import { countFigures, visualCount, yearsText } from '../data/counts.ts';
import type { EventRecord } from '../data/parse.ts';
import {
  ACCOMPLICE_KIND_LABEL,
  CATEGORY_NAMES,
  groupAccomplices,
  locationSentence,
  textEquivalent,
} from '../data/textEquivalent.ts';
import { appendInline, dualText, el, ensureUiStyles, focusQuietly, uid } from './dom.ts';

export interface SourceCard {
  show: (event: EventRecord) => void;
  hide: () => void;
  readonly element: HTMLElement;
}

export function createSourceCard(parent: HTMLElement, onClose: () => void): SourceCard {
  ensureUiStyles(parent.ownerDocument);
  const card = el('aside', undefined, 'source-card');
  const titleId = uid('source-card-title');
  const countId = uid('source-card-count');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-modal', 'false');
  card.setAttribute('aria-labelledby', titleId);
  card.setAttribute('aria-describedby', countId);
  card.hidden = true;
  parent.appendChild(card);

  card.addEventListener('keydown', (ev) => {
    if (ev.key !== 'Escape') return;
    ev.preventDefault();
    ev.stopPropagation();
    onClose();
  });

  let returnFocus: HTMLElement | null = null;

  const render = (e: EventRecord): HTMLElement => {
    const figures = countFigures(e);
    const count = visualCount(figures);
    const years = yearsText(e);
    const category = CATEGORY_NAMES[e.category];

    const close = el('button', 'Close', 'source-card-close');
    close.type = 'button';
    close.addEventListener('click', onClose);

    const title = el('h2');
    title.id = titleId;
    title.tabIndex = -1;
    appendInline(title, e.name);

    const countLine = el('p', count.headline, 'source-card-count');
    countLine.id = countId;
    card.replaceChildren(close, title, countLine);

    if (count.range !== null && count.rangeSpoken !== null) {
      const range = el('p', undefined, 'source-card-range');
      dualText(range, `Range ${count.range} (low–high)`, `Range ${count.rangeSpoken}.`);
      card.appendChild(range);
    }

    const meta = el('p', undefined, 'source-card-meta');
    dualText(meta, `${years.visual} · ${category} · ${e.locationKind}`, `Years ${years.spoken}. Category: ${category}.`);
    card.append(meta, el('p', locationSentence(e), 'source-card-location'));

    card.appendChild(el('h3', `Accomplices (${e.accomplices.length.toString()})`));
    if (e.accomplices.length === 0) {
      card.appendChild(el('p', 'None recorded for this event.', 'source-card-accomplices'));
    } else {
      const list = el('ul', undefined, 'source-card-accomplices');
      for (const group of groupAccomplices(e.accomplices)) {
        for (const name of group.names) list.appendChild(el('li', `${ACCOMPLICE_KIND_LABEL[group.kind].short}: ${name}`));
      }
      card.appendChild(list);
    }

    card.appendChild(el('h3', `Sources (${e.sources.length.toString()})`));
    const sources = el('ul', undefined, 'source-card-sources');
    for (const s of e.sources) sources.appendChild(el('li', s));
    card.appendChild(sources);

    if (e.notes) {
      card.appendChild(el('h3', 'Notes'));
      const notes = el('p', undefined, 'source-card-notes');
      appendInline(notes, e.notes);
      card.appendChild(notes);
    }

    const details = el('details', undefined, 'source-card-text');
    details.appendChild(el('summary', 'Plain-text summary'));
    for (const s of textEquivalent(e).sections) details.appendChild(el('p', s.text));
    card.appendChild(details);

    return title;
  };

  return {
    element: card,
    hide: () => {
      if (card.hidden) return;
      const active = card.ownerDocument.activeElement;
      const hadFocus = active !== null && card.contains(active);
      card.hidden = true;
      if (hadFocus && returnFocus?.isConnected) focusQuietly(returnFocus);
      returnFocus = null;
    },
    show: (e) => {
      if (card.hidden) {
        const active = card.ownerDocument.activeElement;
        returnFocus =
          active instanceof HTMLElement && active !== card.ownerDocument.body && !card.contains(active) ? active : null;
      }
      const title = render(e);
      card.hidden = false;
      focusQuietly(title);
    },
  };
}

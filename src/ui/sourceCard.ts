// Gray-box source card (todo M1.4e, Q3 journalism surface). Built now so that
// citation is structural, not bolted on later: every tombstone opens to its
// count, range, years, perpetrators and sources. M2 brings it to standard
// (access dates, causal chain, permalinks, styling). Text goes in through
// textContent only; corpus strings are never parsed as HTML.

import type { EventRecord } from '../data/parse.ts';

const fmt = new Intl.NumberFormat('en-US');

function countLine(e: EventRecord): string {
  const central = e.mid ?? e.high ?? e.low;
  if (central === null) return 'Count not established in the sources.';
  const range = e.low !== null && e.high !== null && e.low !== e.high
    ? ` (range ${fmt.format(e.low)}–${fmt.format(e.high)})`
    : '';
  return `${fmt.format(central)} dead${range}`;
}

function yearsLine(e: EventRecord): string {
  if (e.endYear === null) return `${e.startYear.toString()}`;
  if (e.endYear === 'present') return `${e.startYear.toString()}–present`;
  return e.endYear === e.startYear ? `${e.startYear.toString()}` : `${e.startYear.toString()}–${e.endYear.toString()}`;
}

const ACCOMPLICE_LABEL = { state: 'State', corp: 'Corporate', harm: 'Harm site' } as const;

export interface SourceCard {
  show: (event: EventRecord) => void;
  hide: () => void;
  readonly element: HTMLElement;
}

export function createSourceCard(parent: HTMLElement, onClose: () => void): SourceCard {
  const el = document.createElement('aside');
  el.className = 'source-card';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-live', 'polite');
  el.hidden = true;
  parent.appendChild(el);

  const add = <K extends keyof HTMLElementTagNameMap>(tag: K, text: string, className?: string): HTMLElementTagNameMap[K] => {
    const node = document.createElement(tag);
    node.textContent = text;
    if (className) node.className = className;
    el.appendChild(node);
    return node;
  };

  return {
    element: el,
    hide: () => {
      el.hidden = true;
    },
    show: (e) => {
      el.replaceChildren();
      const close = add('button', 'Close', 'source-card-close');
      close.type = 'button';
      close.addEventListener('click', onClose);
      add('h2', e.name);
      add('p', countLine(e), 'source-card-count');
      add('p', `${yearsLine(e)} · ${e.category} · ${e.locationKind}`, 'source-card-meta');
      if (e.accomplices.length > 0) {
        add('h3', 'Accomplices');
        const list = document.createElement('ul');
        for (const a of e.accomplices) {
          const li = document.createElement('li');
          li.textContent = `${ACCOMPLICE_LABEL[a.kind]}: ${a.name}`;
          list.appendChild(li);
        }
        el.appendChild(list);
      }
      add('h3', 'Sources');
      add('p', e.sources.join(', '), 'source-card-sources');
      if (e.notes) add('p', e.notes, 'source-card-notes');
      el.hidden = false;
    },
  };
}

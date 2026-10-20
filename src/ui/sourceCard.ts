// Gray-box source card (todo M1.4; Q3 journalism surface). Built now so that
// citation is structural: every figure on screen traces to a taxonomy row, its
// range and its sources. Styling is deliberately plain until M2. All text goes
// in through textContent; corpus strings are never parsed as HTML.

import type { TombstoneCluster } from '../data/cluster';
import type { EventRecord, LocationKind } from '../data/parse';

const PLACEMENT: Record<LocationKind, string> = {
  discrete: 'harm site',
  polyline: 'harm route (anchor point)',
  polygon: 'harm region (anchor point)',
  pseudomurderer: 'most culpable decision-maker (D-012)',
};

const STYLE = `
.bc-card { position: fixed; top: 48px; right: 12px; width: min(380px, calc(100vw - 24px)); max-height: calc(100vh - 60px);
  overflow-y: auto; background: #1a1a1f; color: #e8e3d6; border: 1px solid #4a4a52; border-radius: 3px;
  font: 12px/1.45 ui-monospace, monospace; padding: 10px 12px; z-index: 20; }
.bc-card[hidden] { display: none; }
.bc-card h2 { font-size: 14px; margin: 0 0 2px; }
.bc-card h3 { font-size: 11px; margin: 0 0 8px; color: #9a968c; font-weight: normal; }
.bc-card .bc-event { border-top: 1px solid #333339; padding-top: 8px; margin-top: 8px; }
.bc-card dl { display: grid; grid-template-columns: max-content 1fr; gap: 2px 10px; margin: 6px 0 0; }
.bc-card dt { color: #9a968c; }
.bc-card dd { margin: 0; overflow-wrap: anywhere; }
.bc-card .bc-count { font-size: 13px; }
.bc-card button { position: absolute; top: 6px; right: 8px; background: none; border: 0; color: #9a968c; font: inherit; cursor: pointer; }
`;

const fmt = new Intl.NumberFormat('en-US');

/** "15,000–25,000 (central 20,000)"; missing figures are said, never filled. */
export function formatCount(e: Pick<EventRecord, 'low' | 'mid' | 'high'>): string {
  const { low, mid, high } = e;
  if (low === null && mid === null && high === null) return 'no estimate in corpus';
  const range = low !== null && high !== null ? `${fmt.format(low)}–${fmt.format(high)}` : null;
  if (mid !== null) return range ? `${range} (central ${fmt.format(mid)})` : `${fmt.format(mid)} (no range)`;
  return range ?? (low !== null ? `at least ${fmt.format(low)}` : `up to ${fmt.format(high ?? 0)}`);
}

export function formatYears(e: Pick<EventRecord, 'startYear' | 'endYear'>): string {
  if (e.endYear === null || e.endYear === e.startYear) return String(e.startYear);
  return `${String(e.startYear)}–${String(e.endYear)}`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, text?: string, className?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function eventBlock(e: EventRecord): HTMLElement {
  const block = el('section', undefined, 'bc-event');
  block.append(el('h2', e.name), el('h3', `${e.id} · ${e.category}`));
  const dl = el('dl');
  const row = (term: string, value: string, className?: string): void => {
    dl.append(el('dt', term), el('dd', value, className));
  };
  row('deaths', formatCount(e), 'bc-count');
  row('years', formatYears(e));
  row('placed at', `${PLACEMENT[e.locationKind]} · ${e.gps.lat.toFixed(4)}, ${e.gps.lon.toFixed(4)}`);
  for (const a of e.accomplices) row(a.kind, a.name);
  row('sources', e.sources.join(', '));
  if (e.notes) row('notes', e.notes);
  row('corpus', `BODYCOUNT-taxonomy.md:${String(e.sourceLine)}`);
  block.append(dl);
  return block;
}

export interface SourceCard {
  show: (cluster: TombstoneCluster) => void;
  hide: () => void;
  element: HTMLElement;
}

export function createSourceCard(parent: HTMLElement = document.body): SourceCard {
  if (!document.getElementById('bc-card-style')) {
    const style = el('style', STYLE);
    style.id = 'bc-card-style';
    document.head.append(style);
  }
  const card = el('aside', undefined, 'bc-card');
  card.hidden = true;
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Source card');
  parent.append(card);

  const hide = (): void => {
    card.hidden = true;
  };
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') hide();
  });

  const show = (cluster: TombstoneCluster): void => {
    card.replaceChildren();
    const close = el('button', '×');
    close.setAttribute('aria-label', 'Close');
    close.addEventListener('click', hide);
    card.append(close);
    if (cluster.events.length > 1) {
      card.append(
        el('h2', `${String(cluster.events.length)} events at this site`),
        el('h3', 'Counts are per event and are not summed: estimates overlap and use different methods.'),
      );
    }
    for (const e of cluster.events) card.append(eventBlock(e));
    card.hidden = false;
    card.scrollTop = 0;
  };

  return { show, hide, element: card };
}

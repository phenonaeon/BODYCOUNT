// "Show as number" / still-mode readout (M2). Renders numberMode.ts data:
// the current event's count and range, and the cumulative figures for the
// visited events, with uncounted events listed by name, never summed as zero.
//
// A labelled region; updates are not live-announced (the controls' status
// region announces mode changes, and the source card carries the count), so a
// screen reader is not interrupted on every visit. Plain DOM.

import type { CumulativeNumber, EventNumber } from '../data/numberMode.ts';
import { dualText, el, ensureUiStyles, uid } from './dom.ts';

export interface NumberView {
  readonly element: HTMLElement;
  show: (current: EventNumber | null, cumulative: CumulativeNumber | null) => void;
  hide: () => void;
}

export function createNumberView(parent: HTMLElement): NumberView {
  ensureUiStyles(parent.ownerDocument);
  const root = el('section', undefined, 'bc-number');
  const headingId = uid('bc-number-title');
  root.setAttribute('aria-labelledby', headingId);
  root.hidden = true;
  parent.appendChild(root);

  return {
    element: root,
    hide: () => {
      root.hidden = true;
    },
    show: (current, cumulative) => {
      const heading = el('h2', 'Count');
      heading.id = headingId;
      root.replaceChildren(heading);
      if (current) {
        root.appendChild(el('h3', `${current.name}, ${current.years}`));
        root.appendChild(el('p', current.headline, 'bc-number-headline'));
        if (current.range !== null && current.rangeSpoken !== null) {
          const range = el('p', undefined, 'bc-number-range');
          dualText(range, `Range ${current.range} (low–high)`, `Range ${current.rangeSpoken}.`);
          root.appendChild(range);
        }
      }
      if (cumulative) {
        root.appendChild(el('h3', 'Visited so far'));
        const list = el('ul', undefined, 'bc-number-cumulative');
        for (const item of cumulative.items) {
          const li = el('li');
          dualText(li, item.visual, item.spoken);
          list.appendChild(li);
        }
        root.appendChild(list);
      }
      root.hidden = false;
    },
  };
}

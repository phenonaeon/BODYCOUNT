// Site index: a keyboard and screen-reader route to every tombstone (M2,
// WCAG 2.2 SC 2.1.1 / 2.4.5). Picking a tombstone on the globe is pointer-only
// (a screen-space pick on the canvas), so every event is also a native button
// here, grouped by category in corpus order. Activating one calls onSelect
// with the event's index, exactly as a globe click would; the source card then
// takes focus and returns it to this button when it closes.
//
// A disclosure (button with aria-expanded) keeps the list out of the way until
// asked for. Plain DOM.

import { yearsText } from '../data/counts.ts';
import type { EventRecord } from '../data/parse.ts';
import { CATEGORY_NAMES } from '../data/textEquivalent.ts';
import { inlinePlainText } from '../data/inline.ts';
import { dualText, el, ensureUiStyles, uid } from './dom.ts';

export interface SiteIndex {
  readonly element: HTMLElement;
  /** Whether the list is shown. */
  readonly expanded: boolean;
  setExpanded: (open: boolean) => void;
  destroy: () => void;
}

export function createSiteIndex(
  parent: HTMLElement,
  events: readonly EventRecord[],
  onSelect: (eventIndex: number) => void,
): SiteIndex {
  ensureUiStyles(parent.ownerDocument);
  const nav = el('nav', undefined, 'bc-site-index');
  nav.setAttribute('aria-label', 'Sites');
  const listId = uid('bc-site-list');

  const toggle = el('button', `Sites (${events.length.toString()})`);
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', listId);

  const groups = el('ul');
  groups.id = listId;
  const byCategory = new Map<string, { name: string; items: HTMLLIElement[] }>();
  events.forEach((e, i) => {
    let group = byCategory.get(e.category);
    if (!group) {
      group = { name: CATEGORY_NAMES[e.category], items: [] };
      byCategory.set(e.category, group);
    }
    const li = el('li');
    const button = el('button');
    button.type = 'button';
    const years = yearsText(e);
    const name = inlinePlainText(e.name);
    dualText(button, `${name}, ${years.visual}`, `${name}, ${years.spoken}`);
    button.addEventListener('click', () => {
      onSelect(i);
    });
    li.appendChild(button);
    group.items.push(li);
  });
  for (const group of byCategory.values()) {
    const li = el('li');
    const headingId = uid('bc-site-cat');
    const h = el('h3', `${group.name} (${group.items.length.toString()})`);
    h.id = headingId;
    const list = el('ul');
    list.setAttribute('aria-labelledby', headingId);
    list.append(...group.items);
    li.append(h, list);
    groups.appendChild(li);
  }

  let expanded = false;
  const setExpanded = (open: boolean): void => {
    expanded = open;
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    groups.hidden = !open;
  };
  toggle.addEventListener('click', () => {
    setExpanded(!expanded);
  });
  setExpanded(false);

  nav.append(toggle, groups);
  parent.appendChild(nav);
  return {
    element: nav,
    get expanded() {
      return expanded;
    },
    setExpanded,
    destroy: () => nav.remove(),
  };
}

// Methodology + corrections page (M2 journalism surface, Q3; D-023).
//
// A standalone page, not a scene: no canvas, no WebGPU. It renders the
// structured methodology (src/data/methodology.ts) and the validated
// corrections log (BODYCOUNT-corrections.md) through renderMethodology.
// `publishable: false` keeps the author's TODO-USER placeholders visible; flip
// it to true once they are written and the page refuses to render any left.
//
// Landmarks: a skip link, <header> (banner), <main>; the ToC <nav> and the
// single <h1> come from renderMethodology.

import { loadCorrections } from '../../data/loadCorrections.ts';
import { loadEvents } from '../../data/load.ts';
import { TODO_USER, methodologyTodos } from '../../data/methodology.ts';
import { el } from '../../ui/dom.ts';
import { renderMethodology } from '../../ui/methodology.ts';

const main = document.getElementById('main');
if (!main) throw new Error('methodology page: missing #main');

const home = document.querySelector<HTMLAnchorElement>('.site-name');
if (home) home.href = import.meta.env.BASE_URL;

try {
  const events = loadEvents();
  const corrections = loadCorrections();
  const todos = methodologyTodos().length;
  if (todos > 0) {
    main.appendChild(el('p', `Draft: ${todos.toString()} passages marked ${TODO_USER} still need the author's words.`, 'draft-note'));
  }
  renderMethodology(main, { corrections, events, publishable: false });
} catch (err) {
  // A malformed corpus or corrections log throws before render; say so on the
  // page rather than leaving it blank.
  const msg = err instanceof Error ? err.message : String(err);
  const p = el('p', `This page could not be built from the source documents: ${msg}`, 'build-error');
  p.setAttribute('role', 'alert');
  main.appendChild(p);
  throw err;
}

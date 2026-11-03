// Small DOM helpers shared by the journalism / accessibility surfaces.
// Plain DOM, no framework. Corpus text only ever enters through textContent.

import { parseInline } from '../data/inline.ts';

const STYLE_ID = 'bc-ui-a11y';

// Only what accessibility needs, at zero specificity (:where) so scene and
// bench stylesheets win on everything visual:
//   - sr-only text (spoken twin of a visual range);
//   - a visible focus ring (WCAG 2.4.7, 2.4.13 guidance);
//   - 24×24 px minimum targets (2.5.8);
//   - default placement for the control bar and content note.
const CSS = `
:where(.bc-sr-only) { position: absolute !important; width: 1px; height: 1px; padding: 0; margin: -1px;
  overflow: hidden; clip: rect(0 0 0 0); clip-path: inset(50%); white-space: nowrap; border: 0; }
:where(.source-card, .bc-controls, .bc-content-note, .bc-methodology, .bc-number, .bc-site-index) :focus-visible {
  outline: 3px solid #e0473c; outline-offset: 2px; }
:where(.source-card, .bc-controls, .bc-content-note, .bc-number, .bc-site-index) button { min-width: 24px; min-height: 24px; }
/* Note stacked above the bar in one fixed column, so a bar that wraps on a narrow screen (SC 1.4.10) pushes the note up instead of covering it. */
:where(.bc-journalism) { position: fixed; left: 12px; bottom: 12px; z-index: 30; display: flex; flex-direction: column;
  align-items: flex-start; gap: 8px; max-width: calc(100vw - 24px); }
:where(.bc-controls) { display: flex; flex-wrap: wrap; gap: 8px;
  padding: 6px; background: #0b0b0e; color: #e9e2d0; font: 13px/1.4 ui-monospace, monospace; }
:where(.bc-controls) :is(button, a) { font: inherit; color: inherit; background: none; border: 1px solid #e9e2d0;
  padding: 4px 10px; cursor: pointer; }
:where(.bc-controls) a { display: inline-flex; align-items: center; min-height: 24px; box-sizing: border-box; text-decoration: underline; }
:where(.bc-controls) button[aria-pressed="true"] { background: #e9e2d0; color: #0b0b0e; }
:where(.bc-content-note) { max-width: min(420px, 100%);
  box-sizing: border-box; padding: 10px 12px; background: #e9e2d0; color: #141414; border: 2px solid #0b0b0e;
  font: 13px/1.45 ui-monospace, monospace; }
:where(.bc-content-note) p { margin: 0 0 8px; }
:where(.bc-todo-user) { outline: 2px dashed #e0473c; }
@media (prefers-reduced-motion: reduce) { :where(.source-card, .bc-controls, .bc-content-note, .bc-number) * {
  transition: none !important; animation: none !important; } }
`;

export function ensureUiStyles(doc: Document = document): void {
  if (doc.getElementById(STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = STYLE_ID;
  style.textContent = CSS;
  doc.head.appendChild(style);
}

let nextId = 0;
/** Unique id for aria-labelledby / aria-describedby pairs. */
export function uid(prefix: string): string {
  nextId++;
  return `${prefix}-${nextId.toString()}`;
}

export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text?: string,
  className?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className !== undefined) node.className = className;
  return node;
}

/**
 * Visual text hidden from assistive tech, plus a spoken twin only they read.
 * Used where the visual form is ambiguous aloud ("25,000–35,000").
 */
export function dualText(parent: HTMLElement, visual: string, spoken: string): void {
  const v = el('span', visual);
  v.setAttribute('aria-hidden', 'true');
  parent.append(v, el('span', spoken, 'bc-sr-only'));
}

/** Appends corpus text with its inline markup as real elements (never innerHTML). */
export function appendInline(parent: HTMLElement, text: string): void {
  for (const seg of parseInline(text)) {
    if (seg.kind === 'break') parent.appendChild(document.createElement('br'));
    else if (seg.kind === 'text') parent.appendChild(document.createTextNode(seg.text));
    else parent.appendChild(el(seg.kind, seg.text));
  }
}

/** Focus without scrolling the page or the canvas behind it. */
export function focusQuietly(node: HTMLElement): void {
  node.focus({ preventScroll: true });
}

// Inline markup in corpus cells (notes and names): **strong**, *em*, `code`
// and <br> (schema: "Use <br> for hard breaks within a cell"). Parsed into
// segments so the UI can build DOM nodes without innerHTML, and so plain text
// for screen readers carries no stray asterisks or backticks. Anything else,
// including an unmatched marker, stays literal text. Pure module.

export type InlineSegment =
  | { kind: 'text'; text: string }
  | { kind: 'strong'; text: string }
  | { kind: 'em'; text: string }
  | { kind: 'code'; text: string }
  | { kind: 'break' };

const TOKEN = /\*\*([^*]+?)\*\*|\*([^*\s][^*]*?)\*|`([^`]+)`|<br\s*\/?>/gi;

export function parseInline(s: string): InlineSegment[] {
  const out: InlineSegment[] = [];
  let last = 0;
  for (const m of s.matchAll(TOKEN)) {
    const at = m.index;
    if (at > last) out.push({ kind: 'text', text: s.slice(last, at) });
    if (m[1] !== undefined) out.push({ kind: 'strong', text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: 'em', text: m[2] });
    else if (m[3] !== undefined) out.push({ kind: 'code', text: m[3] });
    else out.push({ kind: 'break' });
    last = at + m[0].length;
  }
  if (last < s.length) out.push({ kind: 'text', text: s.slice(last) });
  return out;
}

/** Markup removed; a hard break becomes a space. Whitespace collapsed. */
export function inlinePlainText(s: string): string {
  return parseInline(s)
    .map((seg) => (seg.kind === 'break' ? ' ' : seg.text))
    .join('')
    .replace(/\s+/g, ' ')
    .trim();
}

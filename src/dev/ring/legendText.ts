// The ring legend as text (M2 accessibility, WCAG 1.1.1 and 1.3.1): every
// line the bench's legend panel shows, as displayed and as read aloud. The log
// bar is drawn from the same figures and hidden from assistive tech, so
// nothing on it is visual-only: the scale caption gives its range and ticks,
// and each row gives its event's segment as a running total.
// Spoken twins replace what a screen reader reads badly: "<", "=", "·" and
// unit abbreviations ("34 km" is read as letters by some readers).
// Pure: no DOM, no Vite imports.

import { inlinePlainText } from '../../data/inline.ts';
import { formatCount, type Legend } from '../../scenes/ring/legend.ts';

/** One line, as displayed and as read aloud. */
export interface Said {
  readonly visual: string;
  readonly spoken: string;
}

export interface LegendText {
  /** "N deaths in the ring: x% of one full ring, y km head to toe". */
  readonly headline: Said;
  /** What one drawn figure stands for at this zoom. */
  readonly unit: Said;
  /** The log bar's caption: its range, ticks and how segments read. */
  readonly scale: Said;
  /** One per event in the ring, in ring order. `name` is plain text (inline markup dropped). */
  readonly rows: readonly { readonly name: string; readonly line: Said }[];
  /** Visited events with no established count (D-020): named, never summed. */
  readonly unknown: readonly Said[];
}

const plural = (n: number, one: string, many: string): string =>
  `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;

/** formatArc's "34 km" / "850 m", with the unit spelled out. Decimals ("0.5 m") are spelled out too. */
export function spokenArc(arcText: string): string {
  const m = /^(\d[\d,]*(?:\.\d+)?) (km|m)$/.exec(arcText);
  if (!m) return arcText;
  const unit = m[2] === 'km' ? 'kilometre' : 'metre';
  return `${m[1]!} ${unit}${m[1] === '1' ? '' : 's'}`;
}

/** formatFill's text, with "<" spelled out. */
export function spokenFill(fillText: string): string {
  return fillText.startsWith('<') ? `less than ${fillText.slice(1)}` : fillText;
}

/** `drawn`: false when the bodies are not drawn (show as number). */
export function legendText(legend: Legend, drawn = true): LegendText {
  const n = legend.unknown.length;
  const unknownTail = n > 0 ? `; ${plural(n, 'visited event', 'visited events')} with no established count, not in the ring` : '';
  const headline: Said = {
    visual: legend.headline,
    spoken: `${legend.totalText} deaths in the ring: ${spokenFill(legend.fillText)}, ${spokenArc(legend.arcText)} head to toe${unknownTail}.`,
  };

  const each = legend.unit <= 1 ? 'one death' : `${formatCount(legend.unit)} deaths`;
  const unit: Said = drawn
    ? {
        visual: `${legend.unitText} at this zoom · ${plural(legend.figures, 'figure', 'figures')} in the ring`,
        spoken: `At this zoom each figure stands for ${each}: ${plural(legend.figures, 'figure', 'figures')} in the ring.`,
      }
    : { visual: 'Figures not drawn: showing as number', spoken: 'Figures not drawn: showing as number.' };

  const top = formatCount(legend.scaleMax);
  const segments = legend.rows.length > 0 ? ' Each event is a segment from the running total before it to the total after it.' : '';
  const scale: Said = {
    visual: `Log scale, 1 to ${top} deaths, a tick per power of ten.${segments}`,
    spoken: `Log scale from 1 to ${top} deaths, a tick per power of ten.${segments}`,
  };

  const rows = legend.rows.map((r) => {
    const name = inlinePlainText(r.name);
    const running = formatCount(r.cumulative);
    return {
      name,
      line: {
        visual: `${name}: ${r.countText} (${r.arcText}), running total ${running}`,
        spoken: `${name}: ${r.countText} deaths, ${spokenArc(r.arcText)} of the ring; running total ${running}.`,
      },
    };
  });

  const unknown = legend.unknown.map((u) => {
    const line = `${inlinePlainText(u.name)}: ${u.text}`;
    return { visual: line, spoken: line };
  });

  return { headline, unit, scale, rows, unknown };
}

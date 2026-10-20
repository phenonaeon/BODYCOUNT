// node --test (npm test). Formatting only; the card itself needs a DOM.

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { formatCount, formatYears } from './sourceCard.ts';

test('counts: missing figures are stated, never invented', () => {
  assert.equal(formatCount({ low: 15000, mid: 20000, high: 25000 }), '15,000–25,000 (central 20,000)');
  assert.equal(formatCount({ low: null, mid: 500, high: null }), '500 (no range)');
  assert.equal(formatCount({ low: 100, mid: null, high: 300 }), '100–300');
  assert.equal(formatCount({ low: 100, mid: null, high: null }), 'at least 100');
  assert.equal(formatCount({ low: null, mid: null, high: 300 }), 'up to 300');
  assert.equal(formatCount({ low: null, mid: null, high: null }), 'no estimate in corpus');
});

test('years', () => {
  assert.equal(formatYears({ startYear: 1984, endYear: 'present' }), '1984–present');
  assert.equal(formatYears({ startYear: 1932, endYear: 1933 }), '1932–1933');
  assert.equal(formatYears({ startYear: 1984, endYear: 1984 }), '1984');
  assert.equal(formatYears({ startYear: 1984, endYear: null }), '1984');
});

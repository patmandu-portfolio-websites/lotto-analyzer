import test from 'node:test';
import assert from 'node:assert/strict';
import { attachOfficialPowerballs, compareDrawLine, validateComparisonLines, validateSavedComparisons } from '../src/draw-comparison.js';

test('compares Lotto main numbers and bonus without treating bonus as a main match', () => {
  const draw = { main: [1, 2, 3, 4, 5, 6], bonus: 7, powerball: 8 };
  assert.deepEqual(compareDrawLine('main', [1, 3, 7, 8, 9, 10], draw), { matched: [1, 3], bonusMatched: true });
  assert.deepEqual(compareDrawLine('bonus', [7], draw), { unavailable: false, matched: true });
  assert.deepEqual(compareDrawLine('powerball', [8], draw), { unavailable: false, matched: true });
  assert.deepEqual(compareDrawLine('powerball', [8], { ...draw, powerball: null }), { unavailable: true, matched: false });
  assert.deepEqual(compareDrawLine('powerball', [8], { ...draw, powerball: 14 }), { unavailable: false, matched: false });
});

test('compares Keno as a set and Strike in order', () => {
  assert.deepEqual(compareDrawLine('keno', [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], { numbers: [2, 4, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28] }), { matched: [2, 4] });
  assert.deepEqual(compareDrawLine('strike', [1, 2, 3, 4], { numbers: [1, 3, 2, 4] }), { positions: [true, false, false, true], prefix: 1 });
  assert.deepEqual(compareDrawLine('strike', [4, 2, 3, 1], { numbers: [1, 2, 3, 4] }), { positions: [false, true, true, false], prefix: 0 });
});

test('compares Bullseye positions and circular distance while retaining zeroes', () => {
  assert.deepEqual(compareDrawLine('bullseye', '000001', { number: '999999' }), { positions: [false, false, false, false, false, false], distance: 2 });
  assert.deepEqual(compareDrawLine('bullseye', '001020', { number: '001020' }), { positions: [true, true, true, true, true, true], distance: 0 });
  assert.deepEqual(compareDrawLine('bullseye', '101020', { number: '001020' }), { positions: [false, true, true, true, true, true], distance: 100000 });
});

test('uses current official Powerball only for the matching Lotto draw', () => {
  const official = {
    lotto: { drawDate: '2026-01-03', drawNumber: 100, lottoWinningNumbers: { numbers: ['01', '02', '03', '04', '05', '06'], bonusBalls: '07' } },
    strike: { strikeWinningNumbers: ['04', '02', '01', '03'] },
    powerBall: { powerballWinningNumber: '14' },
  };
  const draw = { date: '2026-01-03', main: [1, 2, 3, 4, 5, 6], bonus: 7, powerball: null };
  assert.equal(attachOfficialPowerballs([draw], [official])[0].powerball, 14);
  assert.equal(attachOfficialPowerballs([{ ...draw, bonus: 8 }], [official])[0].powerball, null);
  assert.equal(attachOfficialPowerballs([{ ...draw, date: '2026-01-07' }], [official])[0].powerball, null);
  assert.equal(draw.powerball, null);
});

test('validates and copies saved sets without losing Bullseye leading zeroes', () => {
  const lines = Array.from({ length: 10 }, (_, i) => `00000${i}`);
  const entry = { savedAt: '2026-01-01T00:00:00.000Z', seed: 42, trainingThrough: null, lines };
  const validated = validateSavedComparisons('bullseye', [entry]);
  assert.equal(validated[0].lines[0], '000000');
  lines[0] = '999999';
  assert.equal(validated[0].lines[0], '000000');
  assert.throws(() => validateSavedComparisons('bullseye', [{ ...entry, lines: ['000001'] }]), /10 lines/);
  assert.throws(() => validateSavedComparisons('bullseye', [{ ...entry, lines: Array(10).fill('12345') }]), /six digits/);
  assert.throws(() => validateSavedComparisons('bullseye', [{ ...entry, seed: -1 }]), /metadata/);
  assert.throws(() => validateSavedComparisons('bullseye', [{ ...entry, trainingThrough: '2026-02-30' }]), /metadata/);
  assert.throws(() => validateComparisonLines('main', Array(10).fill([1, 1, 2, 3, 4, 5])), /Invalid/);
  assert.throws(() => validateComparisonLines('powerball', Array(10).fill([14])), /Invalid/);
  assert.throws(() => validateComparisonLines('keno', Array(10).fill([1, 2, 3, 4, 5, 6, 7, 8, 9, 81])), /Invalid/);
});

test('saved five- and ten-number Keno sets both remain valid and compare as sets', () => {
  const five = Array.from({ length: 10 }, (_, index) => [1, 2, 3, 4, index + 10]);
  const ten = Array.from({ length: 10 }, (_, index) => [1, 2, 3, 4, 5, 6, 7, 8, 9, index + 10]);
  const metadata = { savedAt: '2026-01-01T00:00:00.000Z', seed: 42, trainingThrough: null };
  const sets = validateSavedComparisons('keno', [{ ...metadata, lines: five }, { ...metadata, lines: ten }]);
  assert.equal(sets[0].lines[0].length, 5);
  assert.equal(sets[1].lines[0].length, 10);
  assert.deepEqual(compareDrawLine('keno', sets[0].lines[0], { numbers: [1, 3, 10] }), { matched: [1, 3, 10] });
  assert.throws(() => validateComparisonLines('keno', [...five.slice(0, 9), ten[0]]), /Invalid/);
  assert.throws(() => validateComparisonLines('keno', Array(10).fill([1, 2, 3, 4, 4])), /Invalid/);
  assert.throws(() => validateComparisonLines('keno', Array(10).fill([1, 2, 3, 4, 81])), /Invalid/);
});

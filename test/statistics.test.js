import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { analyze, choose, CONSECUTIVE_PROBABILITY, holmAdjust, monteCarloP, ODD_PROBABILITIES, sampleDraw, seededRandom, simulate, TESTS } from '../src/statistics.js';
import { parseCSV, toCSV, validateDraws } from '../src/data.js';

const row = (date, main = [1, 2, 3, 4, 5, 6], bonus = 7, powerball = 1) => ({ date, main, bonus, powerball });
const rows = [
  row('2025-01-01'),
  row('2025-01-04', [2, 4, 6, 8, 10, 12], 1, 2),
  row('2025-01-08', [1, 3, 5, 7, 9, 11], 2, null),
  row('2025-01-11', [1, 2, 20, 30, 39, 40], 3, 1),
];

test('theoretical model probabilities are normalized and match exact combinatorics', () => {
  assert.equal(choose(40, 6), 3838380);
  assert.ok(Math.abs(ODD_PROBABILITIES.reduce((a, b) => a + b, 0) - 1) < 1e-12);
  assert.ok(Math.abs(ODD_PROBABILITIES[2] - ODD_PROBABILITIES[4]) < 1e-12);
  // Enumerate a smaller analogous model to independently verify the no-adjacency identity.
  let noAdjacent = 0;
  for (let a = 1; a <= 8; a++) for (let b = a + 1; b <= 8; b++) for (let c = b + 1; c <= 8; c++) if (b - a > 1 && c - b > 1) noAdjacent++;
  assert.equal(noAdjacent, choose(8 - 3 + 1, 3));
  assert.ok(CONSECUTIVE_PROBABILITY > 0.57 && CONSECUTIVE_PROBABILITY < 0.58);
});

test('sampler is deterministic, distinct within main + bonus, in range, and approximately uniform', () => {
  const random = seededRandom(42);
  const again = seededRandom(42);
  const counts = Array(40).fill(0);
  const bonusCounts = Array(40).fill(0);
  const powerCounts = Array(10).fill(0);
  for (let i = 0; i < 20000; i++) {
    const draw = sampleDraw(random);
    assert.deepEqual(draw, sampleDraw(again));
    assert.equal(new Set([...draw.main, draw.bonus]).size, 7);
    assert.deepEqual(draw.main, [...draw.main].sort((a, b) => a - b));
    draw.main.forEach(n => { assert.ok(n >= 1 && n <= 40); counts[n - 1]++; });
    bonusCounts[draw.bonus - 1]++;
    assert.ok(draw.powerball >= 1 && draw.powerball <= 10);
    powerCounts[draw.powerball - 1]++;
  }
  counts.forEach(count => assert.ok(count > 2700 && count < 3300));
  bonusCounts.forEach(count => assert.ok(count > 380 && count < 620));
  powerCounts.forEach(count => assert.ok(count > 1800 && count < 2200));
});

test('descriptive metrics separate streams and correctly count censored and completed gaps', () => {
  const result = analyze(rows);
  assert.equal(result.streams.main[0].count, 3);
  assert.equal(result.streams.main[0].currentGap, 0);
  assert.equal(result.streams.main[0].meanGap, 0.5);
  assert.equal(result.streams.main[5].currentGap, 2);
  assert.equal(result.streams.main[12].meanGap, null);
  assert.equal(result.values['main-gap'], 4); // A never-seen ball has an entire-window absence.
  assert.equal(result.streams.bonus[0].count, 1);
  assert.equal(result.streams.powerball[0].count, 2);
  assert.equal(result.streams.powerball[0].meanGap, 1); // The missing Powerball record is excluded.
  assert.equal(result.powerballCount, 3);
  assert.equal(result.consecutive, 2);
  assert.deepEqual(result.odds, [1, 0, 1, 1, 0, 0, 1]);
  assert.equal(result.values['main-pair'], 2);
  assert.equal(result.streams.main.reduce((sum, n) => sum + n.count, 0), 24);
  assert.equal(result.streams.bonus.reduce((sum, n) => sum + n.count, 0), 4);
  assert.equal(result.streams.powerball.reduce((sum, n) => sum + n.count, 0), 3);
});

test('PRNG wraps state to 32 bits even after millions of calls in long simulated histories', () => {
  const calls = 6_000_000;
  const seed = 4294967295;
  const random = seededRandom(seed);
  let actual;
  for (let i = 0; i < calls; i++) actual = random();
  // Compute the final additive state directly with exact integer arithmetic.
  const finalState = Number((BigInt(seed) + BigInt(calls) * 0x6D2B79F5n) & 0xFFFFFFFFn);
  let t = Math.imul(finalState ^ (finalState >>> 15), finalState | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  assert.equal(actual, ((t ^ (t >>> 14)) >>> 0) / 4294967296);
});

test('Monte Carlo p-values include ties and plus-one correction; Holm is monotonic', () => {
  assert.equal(monteCarloP(5, [1, 5, 6]), 0.75);
  assert.equal(monteCarloP(10, [1, 5, 6]), 0.25);
  assert.deepEqual(holmAdjust([0.01, 0.04, 0.03]), [0.03, 0.06, 0.06]);
  assert.deepEqual(holmAdjust([0.9, 1, 0.5]), [1, 1, 1]);
});

test('full simulations are reproducible, preserve input, respect missingness and correct across every stream', () => {
  const snapshot = JSON.stringify(rows);
  const progress = [];
  const result = simulate(rows, 200, 2026, value => progress.push(value));
  assert.deepEqual(result, simulate(rows, 200, 2026));
  assert.notDeepEqual(result, simulate(rows, 200, 2027));
  assert.equal(JSON.stringify(rows), snapshot);
  assert.equal(result.tests.length, TESTS.length);
  assert.deepEqual(result.tests.map(t => t.adjustedP), holmAdjust(result.tests.map(t => t.p)));
  assert.equal(progress.at(-1), 1);
  for (const test of result.tests) {
    assert.equal(test.samples.length, 200);
    assert.ok(test.p >= 1 / 201 && test.p <= 1);
    assert.ok(test.adjustedP >= test.p && test.adjustedP <= 1);
  }
  assert.equal(result.envelopes.main.length, 40);
  assert.equal(result.envelopes.bonus.length, 40);
  assert.equal(result.envelopes.powerball.length, 10);
  result.envelopes.powerball.forEach(interval => assert.ok(interval.high <= 3));
  const noPowerball = simulate(rows.map(r => ({ ...r, powerball: null })), 10, 0);
  assert.equal(noPowerball.tests.length, 8);
  assert.ok(noPowerball.tests.every(t => t.stream !== 'powerball'));
});

test('strongly biased histories are flagged by the prescribed family, not just pointwise bars', () => {
  const biased = Array.from({ length: 100 }, (_, i) => row(`2025-01-01`, [1, 2, 3, 4, 5, 6], 7, i % 10 + 1));
  const result = simulate(biased, 2000, 123);
  for (const id of ['main-frequency', 'main-pair', 'bonus-frequency']) {
    assert.ok(result.tests.find(t => t.id === id).adjustedP < 0.05, `${id} must be flagged`);
  }
});

test('empty data and invalid simulation parameters are explicitly rejected', () => {
  assert.throws(() => analyze([]), /At least one/);
  for (const iterations of [0, -1, 2.5, NaN]) assert.throws(() => simulate(rows, iterations, 1), /Invalid/);
  for (const seed of [-1, 1.5, NaN, 4294967296]) assert.throws(() => simulate(rows, 1, seed), /Invalid/);
});

test('CSV round-trip sorts records and does not pool streams', () => {
  const csv = toCSV([...rows].reverse());
  const result = parseCSV('\uFEFF' + csv + '\n');
  assert.deepEqual(result.draws, rows);
  assert.deepEqual(result.audit.missingDates, []);
  assert.equal(result.audit.missingPowerball, 1);
  assert.equal(result.audit.duplicates, 0);
});

test('invalid inputs reject the entire dataset, including duplicate dates and impossible dates', () => {
  for (const bad of [
    [...rows, rows[0]],
    [row('2025-02-30')],
    [row('2025-01-01', [1, 1, 2, 3, 4, 5])],
    [row('2025-01-01', [0, 1, 2, 3, 4, 5])],
    [row('2025-01-01', [1, 2, 3, 4, 5, 41])],
    [row('2025-01-01', [1, 2, 3, 4, 5, 6], 1)],
    [row('2025-01-01', [1, 2, 3, 4, 5, 6], 7, 11)],
    [row('2001-01-06')],
    [row('1980-01-05', [1, 2, 3, 4, 5, 6], 7, null)],
    [row('2026-01-03')],
    [row('2099-01-01')],
    [], [null],
  ]) assert.throws(() => validateDraws(bad));
  assert.throws(() => parseCSV('date,main\n2025-01-01,1'), /header/);
  assert.throws(() => parseCSV(toCSV(rows) + '\n2025-01-15,1'), /expected 9/);
  assert.throws(() => parseCSV(toCSV(rows).replace(',7,1', ',,1')), /bonus/);
});

test('rule-era guard permits other-era main and bonus records only when Powerball is blank', () => {
  assert.throws(() => validateDraws([row('2026-01-03')]), /2008–2025/);
  assert.throws(() => validateDraws([row('2007-12-29')]), /2008–2025/);
  assert.equal(validateDraws([row('2026-01-03', [1, 2, 3, 4, 5, 6], 7, null)]).draws.length, 1);
  assert.equal(validateDraws([row('1987-08-01', [1, 2, 3, 4, 5, 6], 7, null)]).draws.length, 1);
});

test('schedule audit reports missing and off-schedule records without inventing results', () => {
  const result = validateDraws([rows[0], rows[2], row('2025-01-09')]);
  assert.deepEqual(result.audit.missingDates, ['2025-01-04']);
  assert.deepEqual(result.audit.unexpectedDates, ['2025-01-09']);
  assert.equal(result.draws.length, 3);
});

test('bundled archive is complete within its stated bounds and matches its recorded hash', async () => {
  const { createHash } = await import('node:crypto');
  const data = JSON.parse(await readFile(new URL('../public/history.json', import.meta.url), 'utf8'));
  const { draws, audit } = validateDraws(data.draws);
  assert.equal(draws.length, 718);
  assert.equal(draws[0].date, '2020-01-01');
  assert.equal(draws.at(-1).date, '2026-11-14');
  assert.deepEqual(audit.missingDates, []);
  assert.deepEqual(audit.unexpectedDates, []);
  assert.equal(audit.missingPowerball, 91);
  assert.equal(audit.excludedPowerball, 91);
  const currentYear = draws.filter(draw => draw.date.startsWith('2026'));
  assert.equal(currentYear.length, 91);
  assert.equal(currentYear[0].date, '2026-01-03');
  assert.ok(currentYear.every(draw => draw.powerball === null));
  assert.deepEqual(currentYear.at(-1), { date: '2026-11-14', main: [1, 3, 14, 17, 20, 26], bonus: 32, powerball: null });
  assert.equal(draws.filter(draw => draw.powerball !== null).length, 627);
  assert.ok(data.metadata.sources.some(source => source.url === 'https://www.lotto.net/new-zealand-lotto/results/2026' && source.records === 91 && !source.streams.includes('powerball')));
  assert.equal(createHash('sha256').update(JSON.stringify(draws)).digest('hex'), data.metadata.recordsSha256);
  assert.equal(data.metadata.sources.reduce((n, source) => n + source.records, 0), draws.length);
});

test('2026-only analysis omits Powerball tests and a mixed history preserves Powerball coverage', async () => {
  const { draws } = JSON.parse(await readFile(new URL('../public/history.json', import.meta.url), 'utf8'));
  const currentYear = draws.filter(draw => draw.date.startsWith('2026'));
  const result = simulate(currentYear, 100, 20261116);
  assert.equal(result.tests.length, 8);
  assert.ok(result.tests.every(test => test.stream !== 'powerball'));
  const combined = analyze(draws);
  const previous = analyze(draws.filter(draw => draw.powerball !== null));
  assert.equal(combined.powerballCount, 627);
  assert.deepEqual(combined.streams.powerball, previous.streams.powerball);
  assert.equal(combined.values['powerball-frequency'], previous.values['powerball-frequency']);
  const { audit } = validateDraws(currentYear);
  assert.equal(audit.missingPowerball - audit.excludedPowerball, 0);
  assert.deepEqual(audit.missingDates, []);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { generateSelections, SELECTION_LINE_COUNT, SELECTION_RULE } from '../src/selections.js';
import { analyze } from '../src/statistics.js';

const counts = Array.from({ length: 40 }, (_, i) => i + 1);

test('selection sets contain exactly 10 distinct sorted six-number lines in range', () => {
  const result = generateSelections(counts, 20261116);
  assert.equal(result.lineCount, 10);
  assert.equal(result.rule, SELECTION_RULE);
  assert.equal(SELECTION_LINE_COUNT, 10);
  for (const lines of [result.frequencyLines, result.randomLines]) {
    assert.equal(lines.length, 10);
    assert.equal(new Set(lines.map(line => line.join(','))).size, 10);
    lines.forEach(line => {
      assert.equal(line.length, 6);
      assert.equal(new Set(line).size, 6);
      assert.deepEqual(line, [...line].sort((a, b) => a - b));
      assert.ok(line.every(number => Number.isInteger(number) && number >= 1 && number <= 40));
    });
  }
  assert.deepEqual(result.weights, counts.map(count => count + 1));
});

test('selections are seeded, do not mutate counts, and random references do not use frequencies', () => {
  const before = [...counts];
  const result = generateSelections(counts, 42);
  assert.deepEqual(result, generateSelections(counts, 42));
  assert.notDeepEqual(result.frequencyLines, generateSelections(counts, 43).frequencyLines);
  const changedHistory = generateSelections([...counts].reverse(), 42);
  assert.notDeepEqual(result.frequencyLines, changedHistory.frequencyLines);
  assert.deepEqual(result.randomLines, changedHistory.randomLines);
  assert.deepEqual(counts, before);
});

test('weighting actually favors historically frequent numbers, unlike the random reference', () => {
  const weightedCounts = Array.from({ length: 40 }, (_, i) => i < 20 ? 100 : 0);
  let frequencyPicks = 0;
  let randomPicks = 0;
  for (let seed = 0; seed < 100; seed++) {
    const result = generateSelections(weightedCounts, seed);
    frequencyPicks += result.frequencyLines.flat().filter(n => n <= 20).length;
    randomPicks += result.randomLines.flat().filter(n => n <= 20).length;
  }
  assert.ok(frequencyPicks > 5700, `Expected over 95% from favored half, got ${frequencyPicks}/6000`);
  assert.ok(randomPicks > 2700 && randomPicks < 3300, `Uniform reference should be near half, got ${randomPicks}/6000`);
});

test('only main counts affect the illustration; tiny histories can still produce 10 distinct lines', () => {
  const draw = { date: '2026-01-03', main: [1, 2, 3, 4, 5, 6], bonus: 7, powerball: null };
  const mainCounts = draws => analyze(draws).streams.main.map(number => number.count);
  const first = generateSelections(mainCounts([draw]), 0);
  const changedExtras = generateSelections(mainCounts([{ ...draw, bonus: 40, powerball: 10 }]), 0);
  assert.deepEqual(first, changedExtras);
  assert.equal(first.frequencyLines.length, 10);
});

test('selection inputs fail explicitly rather than returning misleading lines', () => {
  for (const bad of [[], null, Array(40).fill(0), Array(39).fill(1), counts.map((n, i) => i === 1 ? -1 : n), counts.map((n, i) => i === 1 ? 1.2 : n)]) {
    assert.throws(() => generateSelections(bad, 0), /40 non-negative/);
  }
  for (const seed of [-1, 4294967296, 1.5, NaN, '42']) assert.throws(() => generateSelections(counts, seed), /unsigned/);
  assert.throws(() => generateSelections(counts, 0, 'unknown'), /Unknown/);
});

for (const [stream, pool] of [['bonus', 40], ['powerball', 10]]) {
  test(`${stream} illustrations use their own pool, weights and reproducible single-ball sampling`, () => {
    const counts = Array.from({ length: pool }, (_, i) => i + 1);
    const before = [...counts];
    const result = generateSelections(counts, 42, stream);
    assert.equal(result.stream, stream);
    assert.deepEqual(result, generateSelections(counts, 42, stream));
    assert.deepEqual(result.weights, counts.map(count => count + 1));
    assert.deepEqual(counts, before);
    assert.notDeepEqual(result.frequencyLines, generateSelections(counts, 43, stream).frequencyLines);
    assert.deepEqual(result.randomLines, generateSelections([...counts].reverse(), 42, stream).randomLines);
    for (const lines of [result.frequencyLines, result.randomLines]) {
      assert.equal(lines.length, 10);
      assert.ok(lines.every(line => line.length === 1 && Number.isInteger(line[0]) && line[0] >= 1 && line[0] <= pool));
    }
    assert.match(result.rule, /repeats are allowed/);
    assert.throws(() => generateSelections(Array(pool).fill(0), 42, stream), /at least one/);
    assert.throws(() => generateSelections(Array(pool + 1).fill(1), 42, stream), /counts/);
    const skewed = Array.from({ length: pool }, (_, i) => i === 0 ? 100000 : 0);
    const repeats = generateSelections(skewed, 42, stream);
    assert.deepEqual(repeats.frequencyLines, Array.from({ length: 10 }, () => [1]));
  });
}

test('bonus and Powerball illustration frequencies do not use main or other-stream counts', () => {
  const draws = [
    { date: '2025-01-01', main: [1, 2, 3, 4, 5, 6], bonus: 7, powerball: 1 },
    { date: '2025-01-04', main: [1, 2, 3, 4, 5, 6], bonus: 8, powerball: null },
  ];
  const countsFor = (records, stream) => analyze(records).streams[stream].map(number => number.count);
  const bonus = generateSelections(countsFor(draws, 'bonus'), 42, 'bonus');
  const changedMainPowerball = draws.map(draw => ({ ...draw, main: [10, 11, 12, 13, 14, 15], powerball: 9 }));
  assert.deepEqual(bonus, generateSelections(countsFor(changedMainPowerball, 'bonus'), 42, 'bonus'));
  const powerball = generateSelections(countsFor(draws, 'powerball'), 42, 'powerball');
  const changedMainBonus = draws.map(draw => ({ ...draw, main: [10, 11, 12, 13, 14, 15], bonus: 40 }));
  assert.deepEqual(powerball, generateSelections(countsFor(changedMainBonus, 'powerball'), 42, 'powerball'));
  assert.equal(powerball.weights[0], 2);
  assert.equal(powerball.weights.slice(1).reduce((a, b) => a + b, 0), 9);
});

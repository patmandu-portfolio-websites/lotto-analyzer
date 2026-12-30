import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeKeno, fetchKenoUpdates, kenoMatchProbabilities, mergeKenoHistory, missingKenoDraws, parseOfficialKeno, validateKenoHistory } from '../src/keno.js';
import { generateSelections } from '../src/selections.js';

const official = (drawNumber, time = '10:01') => ({
  drawNumber, drawDate: '2026-01-03', drawTime: time,
  winningNumbers: Array.from({ length: 20 }, (_, i) => String(i + 1).padStart(2, '0')),
});
const first = parseOfficialKeno(official(100));
const second = parseOfficialKeno(official(101, '15:01'));
const third = parseOfficialKeno(official(102, '18:01'));

test('validates Keno results while allowing multiple draws on the same date', () => {
  assert.deepEqual(validateKenoHistory([third, first, second]), [first, second, third]);
  assert.throws(() => parseOfficialKeno({ ...official(100), winningNumbers: Array(20).fill('01') }), /20 distinct/);
  assert.throws(() => parseOfficialKeno({ ...official(100), winningNumbers: [...official(100).winningNumbers.slice(0, 19), '81'] }), /20 distinct/);
  assert.throws(() => parseOfficialKeno({ ...official(100), drawDate: '2026-02-30' }), /invalid or future date/);
  assert.throws(() => parseOfficialKeno({ ...official(100), drawTime: '25:01' }), /draw time/);
  assert.throws(() => validateKenoHistory([first, first]), /duplicated/);
  assert.throws(() => validateKenoHistory([first, { ...second, time: '09:01' }]), /chronological/);
});

test('merges without altering records, reports missing draw numbers, and rejects conflicts', () => {
  const saved = [first];
  const result = mergeKenoHistory(saved, [third]);
  assert.equal(missingKenoDraws(result), 1);
  assert.equal(missingKenoDraws(mergeKenoHistory(result, [second])), 0);
  assert.deepEqual(saved, [first]);
  assert.throws(() => mergeKenoHistory(saved, [{ ...first, numbers: [...first.numbers.slice(0, 19), 80] }]), /changed/);
  const analysis = analyzeKeno(result);
  assert.equal(analysis[0].count, 2);
  assert.equal(analysis[20].count, 0);
  assert.equal(analysis[20].currentGap, 2);
});

test('imports recent and incremental Keno draws and rejects incomplete or unexpected responses', async () => {
  const byId = new Map([[100, official(100)], [101, official(101, '15:01')], [102, official(102, '18:01')]]);
  const calls = [];
  const fetcher = async path => {
    calls.push(path);
    const id = Number(path.split('/').at(-1)) || 102;
    return { ok: byId.has(id), status: 404, json: async () => byId.get(id) };
  };
  assert.deepEqual(await fetchKenoUpdates([first], fetcher), [first, second, third]);
  assert.deepEqual(calls, ['/api/keno-results', '/api/keno-results/101', '/api/keno-results/100']);
  await assert.rejects(() => fetchKenoUpdates([first], async path => path.endsWith('101')
    ? { ok: false, status: 404 }
    : fetcher(path)), /HTTP 404/);
  await assert.rejects(() => fetchKenoUpdates([first], async () => ({ ok: true, json: async () => official(102, '18:01') })), /unexpected draw number/);
});

test('limits each Keno import to 40 recent draws and exposes any resulting gap', async () => {
  const saved = [{ ...first, date: '2026-01-02' }];
  const calls = [];
  const fetcher = async path => {
    calls.push(path);
    const id = Number(path.split('/').at(-1)) || 200;
    return { ok: true, json: async () => official(id, `10:${String(id - 161).padStart(2, '0')}`) };
  };
  const result = await fetchKenoUpdates(saved, fetcher);
  assert.equal(calls.length, 40);
  assert.equal(result.length, 41);
  assert.equal(missingKenoDraws(result), 60);
});

test('Keno generator works without history and produces reproducible distinct lines', () => {
  const counts = Array(80).fill(0);
  const result = generateSelections(counts, 42, 'keno');
  assert.deepEqual(result, generateSelections(counts, 42, 'keno'));
  assert.notDeepEqual(result.frequencyLines, generateSelections(counts, 43, 'keno').frequencyLines);
  for (const lines of [result.frequencyLines, result.randomLines]) {
    assert.equal(lines.length, 10);
    assert.equal(new Set(lines.map(line => line.join(','))).size, 10);
    for (const line of lines) {
      assert.equal(line.length, 10);
      assert.equal(new Set(line).size, 10);
      assert.ok(line.every(number => number >= 1 && number <= 80));
      assert.deepEqual(line, [...line].sort((a, b) => a - b));
    }
  }
  const weighted = generateSelections(counts.map((_, i) => i < 10 ? 10000 : 0), 42, 'keno');
  assert.notDeepEqual(weighted.frequencyLines, result.frequencyLines);
  assert.deepEqual(weighted.randomLines, result.randomLines);
});

test('five-number Keno lines are reproducible, unique, and preserve ten-number output', () => {
  const counts = Array(80).fill(0);
  const result = generateSelections(counts, 42, 'keno', { picks: 5 });
  assert.deepEqual(result, generateSelections(counts, 42, 'keno', { picks: 5 }));
  assert.match(result.rule, /sample 5 distinct/);
  for (const lines of [result.frequencyLines, result.randomLines]) {
    assert.equal(lines.length, 10);
    assert.equal(new Set(lines.map(line => line.join(','))).size, 10);
    for (const line of lines) {
      assert.equal(line.length, 5);
      assert.equal(new Set(line).size, 5);
      assert.ok(line.every(number => number >= 1 && number <= 80));
      assert.deepEqual(line, [...line].sort((a, b) => a - b));
    }
  }
  const weighted = generateSelections(counts.map((_, i) => i < 10 ? 10000 : 0), 42, 'keno', { picks: 5 });
  assert.notDeepEqual(weighted.frequencyLines, result.frequencyLines);
  assert.deepEqual(weighted.randomLines, result.randomLines);
  assert.deepEqual(generateSelections(counts, 42, 'keno').frequencyLines[0], [6, 16, 17, 26, 31, 34, 43, 56, 74, 75]);
  assert.deepEqual(generateSelections(counts, 42, 'keno', { picks: 10 }), generateSelections(counts, 42, 'keno'));
  assert.throws(() => generateSelections(counts, 42, 'keno', { picks: 6 }), /5 or 10/);
});

test('Keno probabilities cover every exact match count with the correct all-match chance', () => {
  for (const [picks, numerator, denominator] of [[5, 15504, 24040016], [10, 184756, 1646492110120]]) {
    const probabilities = kenoMatchProbabilities(picks);
    assert.deepEqual(probabilities.map(item => item.matches), Array.from({ length: picks + 1 }, (_, index) => index));
    assert.ok(Math.abs(probabilities.reduce((sum, item) => sum + item.probability, 0) - 1) < 1e-12);
    assert.ok(Math.abs(probabilities[picks].probability - numerator / denominator) < 1e-15);
  }
  assert.throws(() => kenoMatchProbabilities(6), /5 or 10/);
});

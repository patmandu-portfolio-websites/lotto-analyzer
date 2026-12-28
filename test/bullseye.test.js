import test from 'node:test';
import assert from 'node:assert/strict';
import { analyzeBullseye, fetchBullseyeUpdates, generateBullseyeSelections, mergeBullseyeHistory, missingBullseyeDraws, parseOfficialBullseye, validateBullseyeHistory } from '../src/bullseye.js';
import { resultsProxy } from '../server/results-proxy.js';

const official = (drawNumber, date, number) => ({
  drawNumber, drawDate: date, drawTime: '18:02', bullseyeWinningNumbers: { numbers: number },
});
const first = parseOfficialBullseye(official(100, '2026-01-01', '001122'));
const second = parseOfficialBullseye(official(101, '2026-01-02', '901020'));
const third = parseOfficialBullseye(official(102, '2026-01-03', '000000'));

test('preserves leading zeroes, repeated digits and ordered six-digit Bullseye results', () => {
  assert.deepEqual(validateBullseyeHistory([third, first, second]), [first, second, third]);
  assert.equal(first.number, '001122');
  assert.equal(parseOfficialBullseye(official(103, '2026-01-04', '999999')).number, '999999');
  for (const number of ['12345', '1234567', '12345a', 123456, null]) {
    assert.throws(() => parseOfficialBullseye(official(100, '2026-01-01', number)), /six digits/);
  }
  assert.throws(() => validateBullseyeHistory([first, first]), /duplicated/);
  assert.throws(() => validateBullseyeHistory([first, { ...second, date: first.date, time: '17:00' }]), /chronological/);
});

test('merges verified results without changing saved data and reports missing draws', () => {
  const saved = [first];
  const merged = mergeBullseyeHistory(saved, [third]);
  assert.equal(missingBullseyeDraws(merged), 1);
  assert.equal(missingBullseyeDraws(mergeBullseyeHistory(merged, [second])), 0);
  assert.deepEqual(saved, [first]);
  assert.throws(() => mergeBullseyeHistory(saved, [{ ...first, number: '101122' }]), /changed/);
  const analysis = analyzeBullseye([first, second, third]);
  assert.equal(analysis[0][0].count, 2);
  assert.equal(analysis[0][9].currentGap, 1);
  assert.equal(analysis[5][2].count, 1);
  assert.equal(analysis[5][2].currentGap, 2);
});

test('imports consecutive Bullseye updates and rejects incomplete or mismatched responses', async () => {
  const byId = new Map([
    [100, official(100, '2026-01-01', '001122')],
    [101, official(101, '2026-01-02', '901020')],
    [102, official(102, '2026-01-03', '000000')],
  ]);
  const calls = [];
  const fetcher = async path => {
    calls.push(path);
    const id = Number(path.split('/').at(-1)) || 102;
    return { ok: byId.has(id), status: 404, json: async () => byId.get(id) };
  };
  assert.deepEqual(await fetchBullseyeUpdates([first], fetcher), [first, second, third]);
  assert.deepEqual(calls, ['/api/bullseye-results', '/api/bullseye-results/101', '/api/bullseye-results/100']);
  await assert.rejects(() => fetchBullseyeUpdates([first], async path => path.endsWith('101')
    ? { ok: false, status: 404 } : fetcher(path)), /HTTP 404/);
  await assert.rejects(() => fetchBullseyeUpdates([first], async () => ({ ok: true, json: async () => byId.get(102) })), /unexpected draw number/);
});

test('generates reproducible unique six-digit lines with position-specific weights', () => {
  const empty = Array.from({ length: 6 }, () => Array(10).fill(0));
  const result = generateBullseyeSelections(empty, 42);
  assert.deepEqual(result, generateBullseyeSelections(empty, 42));
  assert.notDeepEqual(result.frequencyLines, generateBullseyeSelections(empty, 43).frequencyLines);
  for (const lines of [result.frequencyLines, result.randomLines]) {
    assert.equal(lines.length, 10);
    assert.equal(new Set(lines).size, 10);
    assert.ok(lines.every(number => /^\d{6}$/.test(number)));
  }
  const skewed = empty.map((row, position) => row.map((_, digit) => position === 0 && digit === 0 ? 10000 : 0));
  const weighted = generateBullseyeSelections(skewed, 42);
  assert.ok(weighted.frequencyLines.every(number => number.startsWith('0')));
  assert.deepEqual(weighted.randomLines, result.randomLines);
  assert.throws(() => generateBullseyeSelections([], 42), /six sets/);
  assert.throws(() => generateBullseyeSelections(empty, -1), /unsigned/);
});

test('proxy only forwards valid Bullseye result requests', async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async url => {
    calls.push(url);
    return { ok: true, status: 200, text: async () => '{"drawNumber":102}' };
  };
  const response = () => ({
    writeHead(status) { this.status = status; },
    end(body) { this.body = body; },
  });
  try {
    const valid = response();
    await resultsProxy({ url: '/api/bullseye-results/102', method: 'GET' }, valid, () => assert.fail('Unexpected fallthrough'));
    assert.equal(valid.status, 200);
    assert.deepEqual(calls, ['https://pathway.mylotto.co.nz/api/results/v1/results/bullseye/102']);
    for (const request of [{ url: '/api/bullseye-results/0', method: 'GET' }, { url: '/api/bullseye-results?x=1', method: 'GET' }, { url: '/api/bullseye-results', method: 'POST' }]) {
      const res = response();
      await resultsProxy(request, res, () => {});
      assert.equal(res.status, 400);
    }
    assert.equal(calls.length, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

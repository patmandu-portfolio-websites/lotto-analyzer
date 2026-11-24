import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDraws } from '../src/data.js';
import { fetchOfficialUpdates, latestLoadedLottoDraw, mergeOfficialResults, parseOfficialResult } from '../src/official-results.js';
import { validateStrikeHistory } from '../src/strike.js';

const result = (date, drawNumber, powerball = '08') => ({
  lotto: { drawDate: date, drawNumber, lottoWinningNumbers: { numbers: ['01', '02', '03', '04', '05', '06'], bonusBalls: '07' } },
  strike: { strikeWinningNumbers: ['04', '02', '01', '03'] },
  powerBall: { powerballWinningNumber: powerball },
});
const first = result('2026-01-03', 100);
const second = result('2026-01-07', 101, '10');
const third = result('2026-01-10', 102, '02');
const dataset = () => ({
  ...validateDraws([{ date: '2026-01-03', main: [1, 2, 3, 4, 5, 6], bonus: 7, powerball: null }]),
  metadata: {},
});
const strikeDataset = () => ({ draws: validateStrikeHistory([{ date: '2026-01-03', drawNumber: 100, numbers: [4, 2, 1, 3] }]), metadata: {} });

test('merges official Lotto, bonus and ordered Strike while keeping current Powerball separate', () => {
  const merged = mergeOfficialResults(dataset(), strikeDataset(), [third, second, first]);
  assert.equal(merged.newLotto, 2);
  assert.equal(merged.newStrike, 2);
  assert.equal(merged.filledPowerballs, 0);
  assert.deepEqual(merged.validated.draws.map(draw => draw.powerball), [null, null, null]);
  assert.deepEqual(parseOfficialResult({ ...third, powerBall: { powerballWinningNumber: '13' } }).currentPowerball, { date: '2026-01-10', drawNumber: 102, number: 13 });
  assert.deepEqual(merged.strikeDraws.at(-1).numbers, [4, 2, 1, 3]);
  const again = mergeOfficialResults(merged.validated, { draws: merged.strikeDraws }, [third, second, first]);
  assert.equal(again.newLotto + again.newStrike + again.filledPowerballs, 0);
});

test('latest loaded draw uses only its matching official Powerball', () => {
  const merged = mergeOfficialResults(dataset(), strikeDataset(), [third, second, first]);
  const latest = latestLoadedLottoDraw(merged.validated.draws, [first, second, third]);
  assert.equal(latest.draw.date, '2026-01-10');
  assert.equal(latest.drawNumber, 102);
  assert.equal(latest.powerball, 2);
  assert.equal(latestLoadedLottoDraw(merged.validated.draws, [first]).powerball, null);
  const changed = { ...latest.draw, bonus: 8 };
  assert.equal(latestLoadedLottoDraw([changed], [third]).powerball, null);
  const historical = { date: '2025-01-01', main: [1, 2, 3, 4, 5, 6], bonus: 7, powerball: 9 };
  assert.equal(latestLoadedLottoDraw([historical], []).powerball, 9);
});

test('rejects malformed, conflicting and incomplete results without modifying loaded data', () => {
  const lotto = dataset();
  const strike = strikeDataset();
  const before = structuredClone({ lotto, strike });
  assert.throws(() => parseOfficialResult({ ...first, powerBall: {} }), /invalid ball number/);
  assert.throws(() => parseOfficialResult({ ...first, powerBall: { powerballWinningNumber: '15' } }), /outside the verified current/);
  assert.throws(() => parseOfficialResult({ ...first, strike: { strikeWinningNumbers: ['40', '02', '01', '03'] } }), /do not match/);
  assert.throws(() => mergeOfficialResults(lotto, strike, [{ ...first, lotto: { ...first.lotto, lottoWinningNumbers: { ...first.lotto.lottoWinningNumbers, bonusBalls: '08' } } }]), /conflicts/);
  assert.throws(() => mergeOfficialResults(lotto, strike, [first, { ...first, powerBall: { powerballWinningNumber: '13' } }]), /Powerball results conflict/);
  assert.throws(() => mergeOfficialResults(lotto, strike, [third]), /missing scheduled draw dates/);
  assert.deepEqual({ lotto, strike }, before);
});

test('fetches all intervening official results and fails explicitly on missing history', async () => {
  const calls = [];
  const byPath = { '/api/lotto-results': third, '/api/lotto-results/101': second, '/api/lotto-results/100': first };
  const fetcher = async path => {
    calls.push(path);
    return { ok: Boolean(byPath[path]), status: 404, json: async () => byPath[path] };
  };
  const results = await fetchOfficialUpdates(dataset(), strikeDataset(), [], fetcher);
  assert.equal(results.length, 3);
  assert.deepEqual(calls, Object.keys(byPath));
  calls.length = 0;
  const merged = mergeOfficialResults(dataset(), strikeDataset(), results);
  const repeat = await fetchOfficialUpdates(merged.validated, { draws: merged.strikeDraws }, results, fetcher);
  assert.equal(repeat.length, 1);
  assert.deepEqual(calls, ['/api/lotto-results']);
  await assert.rejects(() => fetchOfficialUpdates(dataset(), strikeDataset(), [], async () => ({ ok: false, status: 404 })), /HTTP 404/);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { allocateCents, formatMoney, LOTTO_MAIN_COMBINATIONS, lottoJackpotProbability, parseMoney, validateSyndicates } from '../src/syndicate.js';

test('Lotto jackpot estimates account for distinct lines and independent draws', () => {
  const total = LOTTO_MAIN_COMBINATIONS;
  assert.equal(lottoJackpotProbability(1, 1, 1), 1 / total);
  assert.equal(lottoJackpotProbability(10, 1, 1), 10 / total);
  const weekly = lottoJackpotProbability(1, 2, 1);
  assert.ok(Math.abs(weekly - (2 / total - 1 / total ** 2)) < 1e-20);
  const yearly = lottoJackpotProbability(1, 2, 52);
  assert.ok(Math.abs(1 / yearly - 36907.99519456538) < 1e-6);
  assert.ok(yearly < 52 * weekly);
  assert.equal(lottoJackpotProbability(total, 2, 52), 1);
});

test('Lotto jackpot estimates reject invalid lines, schedules and periods', () => {
  for (const lines of [0, -1, 1.5, NaN, LOTTO_MAIN_COMBINATIONS + 1]) {
    assert.throws(() => lottoJackpotProbability(lines, 2, 52), /distinct lines/);
  }
  for (const draws of [0, 3, 1.5]) assert.throws(() => lottoJackpotProbability(1, draws, 52), /draws per week/);
  for (const weeks of [0, -1, 1.5, Number.MAX_SAFE_INTEGER]) assert.throws(() => lottoJackpotProbability(1, 2, weeks), /period/i);
});

test('money amounts are parsed exactly and invalid or unsafe amounts are rejected', () => {
  assert.equal(parseMoney(' 12.3 '), 1230);
  assert.equal(parseMoney('0.01'), 1);
  assert.equal(formatMoney(parseMoney('90071992547409.91')), '$90,071,992,547,409.91');
  for (const value of ['', '-1', '1.001', '1e2', 'NaN', '90071992547409.92']) {
    assert.throws(() => parseMoney(value));
  }
});

test('equal and contribution-weighted allocations preserve every cent', () => {
  assert.deepEqual(allocateCents(100, [1, 1, 1]), [34, 33, 33]);
  assert.deepEqual(allocateCents(101, [1, 2, 0]), [34, 67, 0]);
  assert.deepEqual(allocateCents(1, [1, 2, 3]), [0, 0, 1]);
  assert.deepEqual(allocateCents(Number.MAX_SAFE_INTEGER, [Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER]), [4503599627370496, 4503599627370495]);
  assert.throws(() => allocateCents(10, [0, 0]), /more than/);
  assert.throws(() => allocateCents(-1, [1, 1]), /Invalid/);
});

test('syndicates validate and copy shared sets independently of saved originals', () => {
  const lines = Array.from({ length: 10 }, (_, index) => [1, 2, 3, 4, 10 + index]);
  const group = {
    id: 'group-1', name: ' Friends ', split: 'contributions',
    members: [{ name: 'A', contribution: 100 }, { name: 'B', contribution: 200 }],
    sets: [{ game: 'keno', savedAt: '2026-01-01T00:00:00Z', seed: 42, trainingThrough: null, lines }],
  };
  const validated = validateSyndicates([group]);
  lines[0][0] = 80;
  assert.equal(validated[0].name, 'Friends');
  assert.equal(validated[0].sets[0].lines[0][0], 1);
  assert.throws(() => validateSyndicates([{ ...group, members: [{ name: 'A', contribution: 1 }, { name: 'a', contribution: 2 }] }]), /distinct/);
  assert.throws(() => validateSyndicates([{ ...group, sets: [{ ...group.sets[0], game: 'unknown' }] }]), /game/);
  assert.throws(() => validateSyndicates([{ ...group, members: [{ name: 'A', contribution: -1 }, { name: 'B', contribution: 1 }] }]), /member/);
  assert.throws(() => validateSyndicates([group, group]), /syndicate/);
});

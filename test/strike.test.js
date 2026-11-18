import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { analyzeStrike, generateStrikeSelections, STRIKE_ODDS, validateStrikeHistory } from '../src/strike.js';

const draws = [
  { date: '2026-01-03', drawNumber: 1, numbers: [4, 12, 21, 33] },
  { date: '2026-01-07', drawNumber: 2, numbers: [12, 4, 33, 21] },
  { date: '2026-01-10', drawNumber: 3, numbers: [4, 12, 21, 33] },
];

test('validates ordered Strike results and rejects invalid, duplicate, or incomplete history', () => {
  assert.deepEqual(validateStrikeHistory(draws), draws);
  assert.throws(() => validateStrikeHistory([...draws, { ...draws[2], drawNumber: 4 }]), /duplicate draw date/);
  assert.throws(() => validateStrikeHistory([...draws, { ...draws[2], date: '2026-01-14', drawNumber: 2 }]), /duplicate draw number/);
  assert.throws(() => validateStrikeHistory(draws.map((draw, index) => ({ ...draw, drawNumber: draw.drawNumber + (index === 2 ? 1 : 0) }))), /not consecutive/);
  assert.throws(() => validateStrikeHistory([{ ...draws[0], numbers: [1, 1, 2, 3] }]), /four distinct ordered numbers/);
  assert.throws(() => validateStrikeHistory([{ ...draws[0], numbers: [1, 2, 3, 41] }]), /four distinct ordered numbers/);
  assert.throws(() => validateStrikeHistory([draws[0], draws[2]]), /missing scheduled draw dates/);
});

test('counts appearances per number and per draw position without sorting Strike results', () => {
  const result = analyzeStrike(draws);
  assert.equal(result.numbers.reduce((sum, number) => sum + number.count, 0), draws.length * 4);
  assert.deepEqual(result.positionCounts.map(counts => counts.findIndex(count => count === Math.max(...counts)) + 1), [4, 12, 21, 33]);
  assert.equal(result.numbers[3].currentGap, 0);
  assert.equal(result.numbers[11].meanGap, 0);
  assert.equal(STRIKE_ODDS, 2193360);
});

test('generates reproducible, ordered, distinct Strike illustrations and uniform references', () => {
  const analysis = analyzeStrike(draws);
  const result = generateStrikeSelections(analysis.positionCounts, 42);
  assert.deepEqual(result, generateStrikeSelections(analysis.positionCounts, 42));
  assert.notDeepEqual(result.frequencyLines, generateStrikeSelections(analysis.positionCounts, 43).frequencyLines);
  assert.notDeepEqual(result.frequencyLines, generateStrikeSelections([...analysis.positionCounts].reverse(), 42).frequencyLines);
  assert.equal(result.lineCount, 10);
  for (const lines of [result.frequencyLines, result.randomLines]) {
    assert.equal(new Set(lines.map(line => line.join(','))).size, 10);
    for (const line of lines) {
      assert.equal(line.length, 4);
      assert.equal(new Set(line).size, 4);
      assert.ok(line.every(number => Number.isInteger(number) && number >= 1 && number <= 40));
    }
  }
  assert.match(result.rule, /each position is weighted/);
});

test('rejects invalid Strike selection counts and seeds', () => {
  const counts = analyzeStrike(draws).positionCounts;
  assert.throws(() => generateStrikeSelections([], 0), /four position-specific/);
  assert.throws(() => generateStrikeSelections(counts.map(row => row.slice(1)), 0), /four position-specific/);
  assert.throws(() => generateStrikeSelections(counts, -1), /unsigned/);
  assert.throws(() => generateStrikeSelections(counts, 4294967296), /unsigned/);
});

test('bundled official Strike archive validates and matches its recorded integrity hash', async () => {
  const archive = JSON.parse(await readFile(new URL('../public/strike-history.json', import.meta.url), 'utf8'));
  const validated = validateStrikeHistory(archive.draws);
  const digest = createHash('sha256').update(JSON.stringify(validated)).digest('hex');
  assert.equal(archive.metadata.publisher, 'Lotto NZ');
  assert.equal(archive.metadata.recordsSha256, digest);
  assert.equal(validated.length, archive.metadata.sources[0].retrievedRecords);
  assert.ok(archive.metadata.sources[0].api.includes('/api/results/v1/results/lotto/'));
});

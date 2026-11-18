import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { validateStrikeHistory } from '../src/strike.js';

const api = 'https://pathway.mylotto.co.nz/api/results/v1/results/lotto';
const metadataPath = new URL('../public/strike-history.json', import.meta.url);
const response = await fetch(api);
if (!response.ok) throw new Error(`${api}: HTTP ${response.status}`);
const latest = await response.json();
if (!Number.isSafeInteger(latest.lotto?.drawNumber) || latest.lotto.drawNumber < 1) {
  throw new Error('The official results endpoint returned no valid latest Lotto draw number.');
}

const retrieved = [];
for (let drawNumber = latest.lotto.drawNumber; drawNumber > 0; drawNumber--) {
  const url = `${api}/${drawNumber}`;
  const resultResponse = await fetch(url);
  if (resultResponse.status === 404) break;
  if (!resultResponse.ok) throw new Error(`${url}: HTTP ${resultResponse.status}`);
  const result = await resultResponse.json();
  const lotto = result.lotto;
  const strikeNumbers = result.strike?.strikeWinningNumbers?.map(Number);
  const mainNumbers = lotto?.lottoWinningNumbers?.numbers?.map(Number);
  if (lotto?.drawNumber !== drawNumber || !/^\d{4}-\d{2}-\d{2}$/.test(lotto.drawDate)
    || !Array.isArray(mainNumbers) || mainNumbers.length !== 6
    || !Array.isArray(strikeNumbers) || strikeNumbers.length !== 4
    || strikeNumbers.some(number => !mainNumbers.includes(number))) {
    throw new Error(`The official result for draw ${drawNumber} is incomplete or inconsistent.`);
  }
  retrieved.push({ date: lotto.drawDate, drawNumber, numbers: strikeNumbers });
  await new Promise(resolve => setTimeout(resolve, 50));
}
if (!retrieved.length) throw new Error('No official Strike results were available.');

let existing = [];
try {
  const previous = JSON.parse(await readFile(metadataPath, 'utf8'));
  existing = validateStrikeHistory(previous.draws);
} catch (error) {
  if (error.code !== 'ENOENT') throw new Error(`Existing Strike history is invalid: ${error.message}`);
}

const merged = new Map(existing.map(draw => [draw.drawNumber, draw]));
for (const draw of retrieved) {
  const previous = merged.get(draw.drawNumber);
  if (previous && (previous.date !== draw.date || previous.numbers.join(',') !== draw.numbers.join(','))) {
    throw new Error(`Official result changed for draw ${draw.drawNumber}; review the source before refreshing.`);
  }
  merged.set(draw.drawNumber, draw);
}
const draws = validateStrikeHistory([...merged.values()]);
const recordsSha256 = createHash('sha256').update(JSON.stringify(draws)).digest('hex');
const metadata = {
  title: 'NZ Lotto Strike official results archive',
  publisher: 'Lotto NZ',
  retrievedAt: new Date().toISOString(),
  verification: 'Retrieved from the official Lotto NZ results API. Results are structurally validated and Strike numbers are checked against the corresponding official Lotto main numbers.',
  sources: [{ url: 'https://mylotto.co.nz/lotto-results', api: `${api}/{drawNumber}`, retrievedRecords: retrieved.length }],
  recordsSha256,
};
await writeFile(metadataPath, JSON.stringify({ metadata, draws }, null, 2) + '\n');
console.log(`Saved ${draws.length} official Strike results (${draws[0].date}–${draws.at(-1).date}). SHA-256: ${recordsSha256}`);

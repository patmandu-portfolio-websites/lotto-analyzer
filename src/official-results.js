import { isPowerballModeled, validateDraws } from './data.js';
import { validateStrikeHistory } from './strike.js';

export const OFFICIAL_RESULTS_STORAGE_KEY = 'lotto-lab-official-results-v1';
const ENDPOINT = `${import.meta.env?.BASE_URL ?? '/'}api/lotto-results`;

function number(value) {
  if (typeof value !== 'string' || !/^\d{1,2}$/.test(value)) throw new Error('Official result contains an invalid ball number.');
  return Number(value);
}

export function parseOfficialResult(result) {
  const lotto = result?.lotto;
  const drawNumber = lotto?.drawNumber;
  if (!Number.isSafeInteger(drawNumber) || drawNumber < 1 || !Array.isArray(lotto?.lottoWinningNumbers?.numbers)
    || !Array.isArray(result?.strike?.strikeWinningNumbers)) throw new Error('Official result is incomplete.');
  const date = lotto.drawDate;
  const main = lotto.lottoWinningNumbers.numbers.map(number);
  const bonus = number(lotto.lottoWinningNumbers.bonusBalls);
  const powerball = number(result?.powerBall?.powerballWinningNumber);
  const numbers = result.strike.strikeWinningNumbers.map(number);
  if (date > '2026-12-31') throw new Error(`Powerball rules for ${date} have not been verified. No results were imported.`);
  if (powerball < 1 || powerball > 14) throw new Error(`Official Powerball ${powerball} on ${date} is outside the verified current 1–14 range.`);
  const modeled = isPowerballModeled(date);
  const draw = validateDraws([{ date, main, bonus, powerball: modeled ? powerball : null }]).draws[0];
  const strike = validateStrikeHistory([{ date, drawNumber, numbers }])[0];
  if (numbers.some(value => !main.includes(value))) throw new Error(`Strike numbers do not match the Lotto draw on ${date}.`);
  return { draw, strike, currentPowerball: modeled ? null : { date, drawNumber, number: powerball } };
}

export function latestLoadedLottoDraw(draws, officialResults) {
  const draw = draws.at(-1);
  if (!draw) throw new Error('At least one Lotto draw is required.');
  const match = officialResults.find(result => {
    const official = parseOfficialResult(result).draw;
    return official.date === draw.date && official.bonus === draw.bonus && official.main.join(',') === draw.main.join(',');
  });
  const official = match ? parseOfficialResult(match) : null;
  return {
    draw,
    drawNumber: official?.strike.drawNumber ?? null,
    powerball: official?.currentPowerball?.number ?? draw.powerball,
  };
}

export function mergeOfficialResults(dataset, strikeDataset, results) {
  if (!dataset || !strikeDataset) throw new Error('Both Lotto and Strike history must be loaded before updating.');
  if (!Array.isArray(results) || !results.length) throw new Error('No official results were supplied.');
  const lotto = new Map(dataset.draws.map(draw => [draw.date, draw]));
  const strike = new Map(strikeDataset.draws.map(draw => [draw.date, draw]));
  const currentPowerballs = new Map();
  let newLotto = 0;
  let newStrike = 0;
  let filledPowerballs = 0;
  for (const result of results) {
    const { draw, strike: officialStrike, currentPowerball } = parseOfficialResult(result);
    if (currentPowerball) {
      if (currentPowerballs.has(draw.date) && currentPowerballs.get(draw.date) !== currentPowerball.number) {
        throw new Error(`Official Powerball results conflict for ${draw.date}; no results were imported.`);
      }
      currentPowerballs.set(draw.date, currentPowerball.number);
    }
    const previous = lotto.get(draw.date);
    if (previous && (previous.main.join(',') !== draw.main.join(',') || previous.bonus !== draw.bonus
      || (previous.powerball !== null && previous.powerball !== draw.powerball))) {
      throw new Error(`Official Lotto result conflicts with the loaded record for ${draw.date}; no results were imported.`);
    }
    const previousStrike = strike.get(draw.date);
    if (previousStrike && (previousStrike.drawNumber !== officialStrike.drawNumber || previousStrike.numbers.join(',') !== officialStrike.numbers.join(','))) {
      throw new Error(`Official Strike result conflicts with the loaded record for ${draw.date}; no results were imported.`);
    }
    if (!previous) newLotto++;
    else if (previous.powerball === null && draw.powerball !== null) filledPowerballs++;
    if (!previousStrike) newStrike++;
    lotto.set(draw.date, draw);
    strike.set(draw.date, officialStrike);
  }
  const validated = validateDraws([...lotto.values()]);
  const strikeDraws = validateStrikeHistory([...strike.values()]);
  const addedMissingDates = validated.audit.missingDates.filter(date => !dataset.audit.missingDates.includes(date));
  if (addedMissingDates.length) throw new Error(`Update would leave missing Lotto draws: ${addedMissingDates.join(', ')}. No results were imported.`);
  return { validated, strikeDraws, newLotto, newStrike, filledPowerballs };
}

async function getResult(path, fetcher) {
  let response;
  try { response = await fetcher(path, { headers: { Accept: 'application/json' } }); }
  catch { throw new Error('Could not reach the results service. Check your connection and server configuration.'); }
  if (!response.ok) throw new Error(`Official results service returned HTTP ${response.status}. No results were imported.`);
  return response.json();
}

export async function fetchOfficialUpdates(dataset, strikeDataset, savedResults = [], fetcher = fetch) {
  if (!dataset || !strikeDataset) throw new Error('Both Lotto and Strike history must be loaded before updating.');
  const dates = [dataset.draws.at(-1).date, strikeDataset.draws.at(-1).date];
  const savedDates = new Set(savedResults.map(result => parseOfficialResult(result).draw.date));
  const missing2026 = dataset.draws.find(draw => draw.date >= '2026-01-01' && !savedDates.has(draw.date));
  if (missing2026) dates.push(missing2026.date);
  const cutoff = dates.sort()[0];
  const latest = await getResult(ENDPOINT, fetcher);
  let previous = parseOfficialResult(latest);
  const results = [latest];
  for (let count = 1; previous.draw.date > cutoff; count++) {
    if (count >= 160 || previous.strike.drawNumber <= 1) throw new Error('The official archive does not cover the required update period. No results were imported.');
    const next = await getResult(`${ENDPOINT}/${previous.strike.drawNumber - 1}`, fetcher);
    const parsed = parseOfficialResult(next);
    if (parsed.strike.drawNumber !== previous.strike.drawNumber - 1 || parsed.draw.date >= previous.draw.date) {
      throw new Error('Official results are not in consecutive draw order. No results were imported.');
    }
    results.push(next);
    previous = parsed;
  }
  return results;
}

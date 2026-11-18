import { seededRandom } from './statistics.js';

export const STRIKE_LINE_COUNT = 10;
export const STRIKE_POOL_SIZE = 40;
export const STRIKE_PICK_COUNT = 4;
export const STRIKE_ODDS = 40 * 39 * 38 * 37;

const isValidDate = date => typeof date === 'string'
  && /^\d{4}-\d{2}-\d{2}$/.test(date)
  && Number.isFinite(Date.parse(date))
  && new Date(date).toISOString().slice(0, 10) === date;

export function validateStrikeHistory(input) {
  if (!Array.isArray(input) || !input.length) throw new Error('Strike history must contain at least one result.');
  const errors = [];
  const dates = new Set();
  const drawNumbers = new Set();
  const draws = [];
  input.forEach((record, index) => {
    const row = index + 1;
    if (!record || typeof record !== 'object') {
      errors.push(`Row ${row}: expected a Strike result record.`);
      return;
    }
    const { date, drawNumber, numbers } = record;
    if (!isValidDate(date)) errors.push(`Row ${row}: use a valid ISO date (YYYY-MM-DD).`);
    else {
      if (date > new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Auckland' })) errors.push(`Row ${row}: draw date is in the future.`);
      if (dates.has(date)) errors.push(`Row ${row}: duplicate draw date ${date}.`);
      dates.add(date);
      const day = new Date(`${date}T00:00:00Z`).getUTCDay();
      if (day !== 3 && day !== 6) errors.push(`Row ${row}: ${date} is not a scheduled Wednesday or Saturday draw.`);
    }
    if (!Number.isSafeInteger(drawNumber) || drawNumber < 1) errors.push(`Row ${row}: draw number must be a positive integer.`);
    else {
      if (drawNumbers.has(drawNumber)) errors.push(`Row ${row}: duplicate draw number ${drawNumber}.`);
      drawNumbers.add(drawNumber);
    }
    if (!Array.isArray(numbers) || numbers.length !== STRIKE_PICK_COUNT
      || !numbers.every(number => Number.isInteger(number) && number >= 1 && number <= STRIKE_POOL_SIZE)
      || new Set(numbers).size !== STRIKE_PICK_COUNT) {
      errors.push(`Row ${row}: Strike must contain four distinct ordered numbers from 1 to 40.`);
    }
    if (isValidDate(date) && Number.isSafeInteger(drawNumber) && Array.isArray(numbers)
      && numbers.length === STRIKE_PICK_COUNT && numbers.every(number => Number.isInteger(number) && number >= 1 && number <= STRIKE_POOL_SIZE)
      && new Set(numbers).size === STRIKE_PICK_COUNT) {
      draws.push({ date, drawNumber, numbers: [...numbers] });
    }
  });
  if (errors.length) throw new Error(errors.slice(0, 12).join('\n') + (errors.length > 12 ? `\n…and ${errors.length - 12} more errors.` : ''));
  draws.sort((a, b) => a.date.localeCompare(b.date));
  const missingDates = [];
  const datesInRange = new Set(draws.map(draw => draw.date));
  for (let day = new Date(`${draws[0].date}T00:00:00Z`); day.toISOString().slice(0, 10) <= draws.at(-1).date; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    if ((day.getUTCDay() === 3 || day.getUTCDay() === 6) && !datesInRange.has(date)) missingDates.push(date);
  }
  if (missingDates.length) throw new Error(`Strike history is missing scheduled draw dates: ${missingDates.slice(0, 12).join(', ')}${missingDates.length > 12 ? `, and ${missingDates.length - 12} more` : ''}.`);
  for (let index = 1; index < draws.length; index++) {
    if (draws[index].drawNumber !== draws[index - 1].drawNumber + 1) {
      throw new Error(`Strike draw numbers are not consecutive between ${draws[index - 1].date} and ${draws[index].date}.`);
    }
  }
  return draws;
}

export function analyzeStrike(draws) {
  if (!Array.isArray(draws) || !draws.length) throw new Error('At least one Strike result is required.');
  const positionCounts = Array.from({ length: STRIKE_PICK_COUNT }, () => Array(STRIKE_POOL_SIZE).fill(0));
  const positions = Array.from({ length: STRIKE_POOL_SIZE }, () => []);
  draws.forEach((draw, drawIndex) => {
    draw.numbers.forEach((number, position) => {
      positionCounts[position][number - 1]++;
      positions[number - 1].push(drawIndex);
    });
  });
  const numbers = positions.map((appearances, index) => {
    const gaps = appearances.slice(1).map((position, i) => position - appearances[i] - 1);
    return {
      number: index + 1,
      count: appearances.length,
      currentGap: appearances.length ? draws.length - appearances.at(-1) - 1 : draws.length,
      meanGap: gaps.length ? gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length : null,
    };
  });
  return { numbers, positionCounts };
}

function sampleLines(positionCounts, random, weighted) {
  const lines = [];
  const seen = new Set();
  for (let attempt = 0; lines.length < STRIKE_LINE_COUNT && attempt < 10000; attempt++) {
    const line = [];
    for (let position = 0; position < STRIKE_PICK_COUNT; position++) {
      const candidates = Array.from({ length: STRIKE_POOL_SIZE }, (_, index) => index + 1)
        .filter(number => !line.includes(number));
      const weights = candidates.map(number => weighted ? positionCounts[position][number - 1] + 1 : 1);
      let target = random() * weights.reduce((sum, weight) => sum + weight, 0);
      let index = 0;
      while (index < candidates.length - 1 && target >= weights[index]) target -= weights[index++];
      line.push(candidates[index]);
    }
    const key = line.join(',');
    if (!seen.has(key)) {
      seen.add(key);
      lines.push(line);
    }
  }
  if (lines.length !== STRIKE_LINE_COUNT) throw new Error('Could not generate 10 distinct Strike lines. Try another selection seed.');
  return lines;
}

export function generateStrikeSelections(positionCounts, seed) {
  if (!Array.isArray(positionCounts) || positionCounts.length !== STRIKE_PICK_COUNT
    || !positionCounts.every(counts => Array.isArray(counts) && counts.length === STRIKE_POOL_SIZE
      && counts.every(count => Number.isSafeInteger(count) && count >= 0)
      && counts.reduce((sum, count) => sum + count, 0) > 0)) {
    throw new Error('Strike selections require four position-specific sets of 40 non-negative counts with at least one appearance per position.');
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error('Selection seed must be an unsigned 32-bit integer.');
  return {
    seed,
    lineCount: STRIKE_LINE_COUNT,
    odds: STRIKE_ODDS,
    rule: 'Strike frequency illustration v1: sequential sampling without replacement; each position is weighted by its historical count + 1. Duplicate lines are rejected.',
    frequencyLines: sampleLines(positionCounts, seededRandom(seed), true),
    randomLines: sampleLines(positionCounts, seededRandom((seed ^ 0x9E3779B9) >>> 0), false),
    caution: 'Experimental ordered illustrations only, not predictions. No holdout evaluation or evidence of improved odds.',
  };
}

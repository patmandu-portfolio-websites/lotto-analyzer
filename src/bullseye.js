import { createDailyResultsService, missingDrawNumbers } from './daily-results.js';
import { seededRandom } from './statistics.js';

export const BULLSEYE_STORAGE_KEY = 'lotto-lab-bullseye-results-v1';
export const missingBullseyeDraws = missingDrawNumbers;

const service = createDailyResultsService({
  game: 'Bullseye',
  normalizeValue: ({ number }) => {
    if (typeof number !== 'string' || !/^\d{6}$/.test(number)) throw new Error('Bullseye results must contain exactly six digits, including any leading zeroes.');
    return { number };
  },
  parseResult: result => ({
    date: result?.drawDate, time: result?.drawTime, drawNumber: result?.drawNumber,
    number: result?.bullseyeWinningNumbers?.numbers,
  }),
});

export const validateBullseyeHistory = service.validateHistory;
export const parseOfficialBullseye = service.parseOfficial;
export const mergeBullseyeHistory = service.mergeHistory;
export const fetchBullseyeUpdates = service.fetchUpdates;

export function analyzeBullseye(draws) {
  const counts = Array.from({ length: 6 }, () => Array(10).fill(0));
  const last = Array.from({ length: 6 }, () => Array(10).fill(-1));
  draws.forEach((draw, index) => {
    [...draw.number].forEach((value, position) => {
      const digit = Number(value);
      counts[position][digit]++;
      last[position][digit] = index;
    });
  });
  return counts.map((row, position) => row.map((count, digit) => ({
    digit, count, currentGap: draws.length - last[position][digit] - 1,
  })));
}

export function generateBullseyeSelections(counts, seed) {
  if (!Array.isArray(counts) || counts.length !== 6 || !counts.every(row => Array.isArray(row) && row.length === 10
    && row.every(count => Number.isSafeInteger(count) && count >= 0))) {
    throw new Error('Bullseye selections require six sets of ten non-negative digit counts.');
  }
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error('Selection seed must be an unsigned 32-bit integer.');

  function sample(random, weighted) {
    const lines = new Set();
    for (let attempt = 0; lines.size < 10 && attempt < 10000; attempt++) {
      const line = counts.map(row => {
        const weights = row.map(count => weighted ? count + 1 : 1);
        let target = random() * weights.reduce((sum, weight) => sum + weight, 0);
        let digit = 0;
        while (digit < 9 && target >= weights[digit]) target -= weights[digit++];
        return digit;
      }).join('');
      lines.add(line);
    }
    if (lines.size !== 10) throw new Error('Could not generate 10 distinct Bullseye lines. Try another selection seed.');
    return [...lines];
  }

  return {
    seed,
    lineCount: 10,
    rule: 'Bullseye frequency illustration v1: sample each digit independently using its position-specific count + 1; duplicate lines are rejected.',
    frequencyLines: sample(seededRandom(seed), true),
    randomLines: sample(seededRandom((seed ^ 0x9E3779B9) >>> 0), false),
    caution: 'Experimental illustrations only, not predictions or evidence of improved odds.',
  };
}

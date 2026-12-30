import { createDailyResultsService, DAILY_RESULTS_BATCH_SIZE, missingDrawNumbers } from './daily-results.js';
import { choose } from './statistics.js';

export const KENO_STORAGE_KEY = 'lotto-lab-keno-results-v1';
export const KENO_BATCH_SIZE = DAILY_RESULTS_BATCH_SIZE;
export const missingKenoDraws = missingDrawNumbers;

const service = createDailyResultsService({
  game: 'Keno',
  normalizeValue: ({ numbers }) => {
    if (!Array.isArray(numbers) || numbers.length !== 20 || numbers.some(n => !Number.isInteger(n) || n < 1 || n > 80) || new Set(numbers).size !== 20) {
      throw new Error('Keno results must contain 20 distinct numbers from 1 to 80.');
    }
    return { numbers: [...numbers].sort((a, b) => a - b) };
  },
  parseResult: result => {
    if (!Array.isArray(result?.winningNumbers) || !result.winningNumbers.every(value => typeof value === 'string' && /^\d{1,2}$/.test(value))) {
      throw new Error('Official Keno result contains invalid numbers.');
    }
    return { date: result.drawDate, time: result.drawTime, drawNumber: result.drawNumber, numbers: result.winningNumbers.map(Number) };
  },
});

export const validateKenoHistory = service.validateHistory;
export const parseOfficialKeno = service.parseOfficial;
export const mergeKenoHistory = service.mergeHistory;
export const fetchKenoUpdates = service.fetchUpdates;

export function kenoMatchProbabilities(picks) {
  if (picks !== 5 && picks !== 10) throw new Error('Keno probabilities support 5 or 10 numbers per line.');
  const total = choose(80, picks);
  return Array.from({ length: picks + 1 }, (_, matches) => ({
    matches,
    probability: choose(20, matches) * choose(60, picks - matches) / total,
  }));
}

export function analyzeKeno(draws) {
  const counts = Array(80).fill(0);
  const last = Array(80).fill(-1);
  draws.forEach((draw, index) => draw.numbers.forEach(number => { counts[number - 1]++; last[number - 1] = index; }));
  return counts.map((count, index) => ({ number: index + 1, count, currentGap: draws.length - last[index] - 1 }));
}

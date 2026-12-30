import { parseOfficialResult } from './official-results.js';

export const COMPARISON_STORAGE_PREFIX = 'lotto-lab-saved-lines-v1-';

const lineRules = {
  main: { length: 6, max: 40 },
  bonus: { length: 1, max: 40 },
  powerball: { length: 1, max: 10 },
  strike: { length: 4, max: 40 },
  keno: { length: 10, max: 80 },
};

export function validateComparisonLines(game, lines) {
  if (!Array.isArray(lines) || lines.length !== 10) throw new Error('A saved set must contain 10 lines.');
  if (game === 'bullseye') {
    if (!lines.every(line => typeof line === 'string' && /^\d{6}$/.test(line))) throw new Error('Bullseye lines must contain six digits.');
    return lines.slice();
  }
  const rule = lineRules[game];
  if (!rule) throw new Error('Unknown comparison game.');
  const length = game === 'keno' ? lines[0]?.length : rule.length;
  if ((game === 'keno' && length !== 5 && length !== 10) || !lines.every(line => Array.isArray(line) && line.length === length
    && line.every(value => Number.isInteger(value) && value >= 1 && value <= rule.max)
    && new Set(line).size === line.length)) {
    throw new Error(`Invalid ${game} comparison lines.`);
  }
  return lines.map(line => [...line]);
}

export function validateSavedComparisons(game, input) {
  if (!Array.isArray(input)) throw new Error('Saved line sets must be a list.');
  return input.map(entry => {
    if (!entry || typeof entry.savedAt !== 'string' || !Number.isFinite(Date.parse(entry.savedAt))
      || !Number.isInteger(entry.seed) || entry.seed < 0 || entry.seed > 4294967295
      || (entry.trainingThrough !== null && (typeof entry.trainingThrough !== 'string'
        || !/^\d{4}-\d{2}-\d{2}$/.test(entry.trainingThrough) || !Number.isFinite(Date.parse(entry.trainingThrough))
        || new Date(entry.trainingThrough).toISOString().slice(0, 10) !== entry.trainingThrough))) {
      throw new Error('Saved line set metadata is invalid.');
    }
    return { savedAt: entry.savedAt, seed: entry.seed, trainingThrough: entry.trainingThrough, lines: validateComparisonLines(game, entry.lines) };
  });
}

export function attachOfficialPowerballs(draws, officialResults) {
  const official = new Map(officialResults.map(result => {
    const parsed = parseOfficialResult(result);
    return [parsed.draw.date, parsed];
  }));
  return draws.map(draw => {
    const match = official.get(draw.date);
    const sameDraw = match && match.draw.bonus === draw.bonus && match.draw.main.join(',') === draw.main.join(',');
    return { ...draw, powerball: sameDraw ? (match.currentPowerball?.number ?? draw.powerball) : draw.powerball };
  });
}

export function compareDrawLine(game, line, draw) {
  if (game === 'main') {
    return { matched: line.filter(number => draw.main.includes(number)), bonusMatched: line.includes(draw.bonus) };
  }
  if (game === 'bonus' || game === 'powerball') {
    const result = draw[game];
    return { unavailable: result === null || result === undefined, matched: result != null && line[0] === result };
  }
  if (game === 'keno') return { matched: line.filter(number => draw.numbers.includes(number)) };
  if (game === 'strike') {
    const positions = line.map((number, index) => number === draw.numbers[index]);
    let prefix = 0;
    while (prefix < positions.length && positions[prefix]) prefix++;
    return { positions, prefix };
  }
  if (game === 'bullseye') {
    const positions = [...line].map((digit, index) => digit === draw.number[index]);
    const difference = Math.abs(Number(line) - Number(draw.number));
    return { positions, distance: Math.min(difference, 1000000 - difference) };
  }
  throw new Error('Unknown comparison game.');
}

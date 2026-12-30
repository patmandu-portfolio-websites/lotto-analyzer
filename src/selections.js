import { seededRandom } from './statistics.js';

export const SELECTION_RULE = 'Frequency illustration v1: sequential sampling without replacement, weight = main-number count in the selected window + 1. Duplicate lines are rejected.';
export const SELECTION_LINE_COUNT = 10;
const STREAMS = {
  main: { pool: 40, picks: 6, uniqueLines: true, seedOffset: 0 },
  bonus: { pool: 40, picks: 1, uniqueLines: false, seedOffset: 0x85EBCA6B },
  powerball: { pool: 10, picks: 1, uniqueLines: false, seedOffset: 0xC2B2AE35 },
  keno: { pool: 80, picks: 10, uniqueLines: true, seedOffset: 0x27D4EB2F },
};

function sampleLines(weights, random, { picks, uniqueLines }) {
  const lines = [];
  const seen = new Set();
  for (let attempt = 0; lines.length < SELECTION_LINE_COUNT && attempt < 10000; attempt++) {
    const pool = weights.map((weight, i) => ({ number: i + 1, weight }));
    const line = [];
    for (let pick = 0; pick < picks; pick++) {
      let target = random() * pool.reduce((sum, item) => sum + item.weight, 0);
      let index = 0;
      while (index < pool.length - 1 && target >= pool[index].weight) target -= pool[index++].weight;
      line.push(pool.splice(index, 1)[0].number);
    }
    line.sort((a, b) => a - b);
    const key = line.join(',');
    if (!uniqueLines || !seen.has(key)) { seen.add(key); lines.push(line); }
  }
  if (lines.length !== SELECTION_LINE_COUNT) throw new Error('Could not generate 10 distinct lines. Try another selection seed.');
  return lines;
}

export function generateSelections(counts, seed, stream = 'main', { picks } = {}) {
  if (!Object.hasOwn(STREAMS, stream)) throw new Error('Unknown selection ball stream.');
  if (picks !== undefined && (stream !== 'keno' || (picks !== 5 && picks !== 10))) throw new Error('Keno selections support 5 or 10 numbers per line.');
  const settings = picks === 5 ? { ...STREAMS[stream], picks } : STREAMS[stream];
  if (!Array.isArray(counts) || counts.length !== settings.pool || !counts.every(n => Number.isSafeInteger(n) && n >= 0) || (stream !== 'keno' && counts.reduce((a, b) => a + b, 0) === 0)) throw new Error(`Selections require ${settings.pool} non-negative ${stream}-number counts${stream === 'keno' ? '' : ' and at least one appearance'}.`);
  if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error('Selection seed must be an unsigned 32-bit integer.');
  const weights = counts.map(count => count + 1);
  const streamSeed = (seed ^ settings.seedOffset) >>> 0;
  return {
    rule: stream === 'main' ? SELECTION_RULE : stream === 'keno' ? `Keno frequency illustration v1: sample ${settings.picks} distinct numbers from 1–80 without replacement, weighted by historical count + 1. Duplicate lines are rejected.` : `Frequency illustration v1 (${stream}): one ball sampled per illustration, weight = ${stream}-ball count in the selected window + 1. Sampling is independent across illustrations; repeats are allowed.`,
    stream, seed, lineCount: SELECTION_LINE_COUNT,
    weights,
    frequencyLines: sampleLines(weights, seededRandom(streamSeed), settings),
    randomLines: sampleLines(Array(settings.pool).fill(1), seededRandom((streamSeed ^ 0x9E3779B9) >>> 0), settings),
    caution: 'Experimental illustrations only, not predictions. No holdout evaluation or evidence of improved odds. Random reference has the same number of lines, but is not a performance test.',
  };
}

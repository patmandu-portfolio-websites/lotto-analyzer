export const TEST_VERSION = 'NZL-v1';
export const TESTS = [
  { id: 'main-frequency', stream: 'main', label: 'Number frequency spread', detail: 'Sum of squared deviations / expected count across all 40 numbers.' },
  { id: 'main-gap', stream: 'main', label: 'Longest absence', detail: 'Largest observed run of draws without any one number; includes window boundaries.' },
  { id: 'main-pair', stream: 'main', label: 'Most frequent pair', detail: 'Maximum co-occurrence count across all 780 pairs (not a cherry-picked pair).' },
  { id: 'main-odd', stream: 'main', label: 'Odd / even distribution', detail: 'Discrepancy across all seven odd-count categories against the hypergeometric model.' },
  { id: 'main-sum', stream: 'main', label: 'Average draw total', detail: 'Absolute distance of the average six-number total from its fair-model expectation of 123.' },
  { id: 'main-consecutive', stream: 'main', label: 'Consecutive-number draws', detail: 'Absolute deviation from the expected count of draws with at least one adjacent pair.' },
  { id: 'bonus-frequency', stream: 'bonus', label: 'Bonus frequency spread', detail: 'Frequency discrepancy across 40 bonus balls; bonus is drawn from the remaining 34 balls.' },
  { id: 'bonus-gap', stream: 'bonus', label: 'Longest bonus absence', detail: 'Longest observed absence across the 40 bonus balls, including boundaries.' },
  { id: 'powerball-frequency', stream: 'powerball', label: 'Powerball frequency spread', detail: 'Frequency discrepancy across 10 Powerballs; uses only records with Powerball present.' },
  { id: 'powerball-gap', stream: 'powerball', label: 'Longest Powerball absence', detail: 'Longest absence across 10 Powerballs in the observed Powerball sequence, including boundaries.' },
];

export function choose(n, k) {
  let result = 1;
  for (let i = 1; i <= k; i++) result = result * (n - i + 1) / i;
  return result;
}

export const ODD_PROBABILITIES = Array.from({ length: 7 }, (_, k) => choose(20, k) * choose(20, 6 - k) / choose(40, 6));
export const CONSECUTIVE_PROBABILITY = 1 - choose(35, 6) / choose(40, 6);

export function seededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleDraw(random) {
  const selected = [];
  while (selected.length < 7) {
    const number = 1 + Math.floor(random() * 40);
    if (!selected.includes(number)) selected.push(number);
  }
  return { main: selected.slice(0, 6).sort((a, b) => a - b), bonus: selected[6], powerball: 1 + Math.floor(random() * 10) };
}

function accumulator(size, picks) {
  return { size, picks, n: 0, counts: new Uint32Array(size), last: new Int32Array(size).fill(-1), maxGap: 0 };
}

function addNumbers(state, numbers) {
  for (const number of numbers) {
    const index = number - 1;
    state.maxGap = Math.max(state.maxGap, state.n - state.last[index] - 1);
    state.counts[index]++;
    state.last[index] = state.n;
  }
  state.n++;
}

function finish(state) {
  for (let i = 0; i < state.size; i++) state.maxGap = Math.max(state.maxGap, state.n - state.last[i] - 1);
  const expected = state.n * state.picks / state.size;
  const frequency = expected ? state.counts.reduce((sum, count) => sum + (count - expected) ** 2 / expected, 0) : 0;
  return { frequency, gap: state.maxGap };
}

function newHistory() {
  return { main: accumulator(40, 6), bonus: accumulator(40, 1), powerball: accumulator(10, 1), pairs: new Uint32Array(1600), odds: new Uint32Array(7), total: 0, consecutive: 0 };
}

function addDraw(state, draw) {
  addNumbers(state.main, draw.main);
  addNumbers(state.bonus, [draw.bonus]);
  if (draw.powerball !== null && draw.powerball !== undefined) addNumbers(state.powerball, [draw.powerball]);
  let odd = 0;
  let consecutive = false;
  for (let i = 0; i < 6; i++) {
    odd += draw.main[i] % 2;
    state.total += draw.main[i];
    if (i > 0 && draw.main[i] - draw.main[i - 1] === 1) consecutive = true;
    for (let j = i + 1; j < 6; j++) state.pairs[(draw.main[i] - 1) * 40 + draw.main[j] - 1]++;
  }
  state.odds[odd]++;
  state.consecutive += Number(consecutive);
}

function metrics(state) {
  const main = finish(state.main);
  const bonus = finish(state.bonus);
  const powerball = finish(state.powerball);
  const n = state.main.n;
  return {
    'main-frequency': main.frequency,
    'main-gap': main.gap,
    'main-pair': state.pairs.reduce((max, count) => Math.max(max, count), 0),
    'main-odd': state.odds.reduce((sum, count, i) => sum + (count - n * ODD_PROBABILITIES[i]) ** 2 / (n * ODD_PROBABILITIES[i]), 0),
    'main-sum': Math.abs(state.total / n - 123),
    'main-consecutive': Math.abs(state.consecutive - n * CONSECUTIVE_PROBABILITY),
    'bonus-frequency': bonus.frequency,
    'bonus-gap': bonus.gap,
    'powerball-frequency': powerball.frequency,
    'powerball-gap': powerball.gap,
  };
}

export function analyze(draws) {
  if (!draws.length) throw new Error('At least one draw is required.');
  const state = newHistory();
  for (const draw of draws) addDraw(state, draw);
  const values = metrics(state);
  const streams = {};
  for (const stream of ['main', 'bonus', 'powerball']) {
    const a = state[stream];
    streams[stream] = Array.from(a.counts, (count, index) => {
      const positions = [];
      draws.filter(d => stream !== 'powerball' || d.powerball !== null).forEach((draw, i) => {
        const numbers = stream === 'main' ? draw.main : [draw[stream]];
        if (numbers.includes(index + 1)) positions.push(i);
      });
      const gaps = positions.slice(1).map((position, i) => position - positions[i] - 1);
      return { number: index + 1, count, currentGap: a.n - a.last[index] - 1, meanGap: gaps.length ? gaps.reduce((sum, gap) => sum + gap, 0) / gaps.length : null };
    });
  }
  const pairs = [];
  for (let i = 0; i < 40; i++) for (let j = i + 1; j < 40; j++) pairs.push({ a: i + 1, b: j + 1, count: state.pairs[i * 40 + j] });
  pairs.sort((a, b) => b.count - a.count || a.a - b.a || a.b - b.b);
  return { values, streams, pairs, odds: Array.from(state.odds), meanTotal: state.total / draws.length, consecutive: state.consecutive, powerballCount: state.powerball.n };
}

export function monteCarloP(observed, simulated) {
  return (1 + simulated.filter(value => value >= observed - 1e-10).length) / (simulated.length + 1);
}

export function holmAdjust(pValues) {
  const sorted = pValues.map((p, index) => ({ p, index })).sort((a, b) => a.p - b.p);
  const adjusted = new Array(pValues.length);
  let previous = 0;
  sorted.forEach(({ p, index }, rank) => {
    previous = Math.max(previous, Math.min(1, p * (pValues.length - rank)));
    adjusted[index] = previous;
  });
  return adjusted;
}

export function quantile(sorted, fraction) {
  return sorted[Math.floor((sorted.length - 1) * fraction)];
}

export function simulate(draws, iterations, seed, progress = () => {}) {
  if (!draws.length || !Number.isInteger(iterations) || iterations < 1 || !Number.isInteger(seed) || seed < 0 || seed > 4294967295) throw new Error('Invalid simulation configuration.');
  const observed = analyze(draws);
  const activeTests = TESTS.filter(test => test.stream !== 'powerball' || observed.powerballCount > 0);
  const samples = Object.fromEntries(activeTests.map(test => [test.id, []]));
  const frequencySamples = { main: Array.from({ length: 40 }, () => []), bonus: Array.from({ length: 40 }, () => []), powerball: Array.from({ length: 10 }, () => []) };
  const random = seededRandom(seed);
  for (let run = 0; run < iterations; run++) {
    const state = newHistory();
    for (const record of draws) {
      const draw = sampleDraw(random);
      if (record.powerball === null) draw.powerball = null;
      addDraw(state, draw);
    }
    const result = metrics(state);
    for (const test of activeTests) samples[test.id].push(result[test.id]);
    for (const stream of ['main', 'bonus', 'powerball']) {
      state[stream].counts.forEach((count, i) => frequencySamples[stream][i].push(count));
    }
    if ((run + 1) % 100 === 0 || run === iterations - 1) progress((run + 1) / iterations);
  }
  const rawP = activeTests.map(test => monteCarloP(observed.values[test.id], samples[test.id]));
  const adjusted = holmAdjust(rawP);
  const tests = activeTests.map((test, i) => ({ ...test, observed: observed.values[test.id], p: rawP[i], adjustedP: adjusted[i], samples: samples[test.id] }));
  const envelopes = Object.fromEntries(Object.entries(frequencySamples).map(([stream, numbers]) => [stream, numbers.map(values => {
    values.sort((a, b) => a - b);
    return { low: quantile(values, 0.025), high: quantile(values, 0.975) };
  })]));
  return { tests, envelopes, iterations, seed, version: TEST_VERSION };
}

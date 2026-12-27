export const KENO_STORAGE_KEY = 'lotto-lab-keno-results-v1';
export const KENO_BATCH_SIZE = 40;
const ENDPOINT = `${import.meta.env?.BASE_URL ?? '/'}api/keno-results`;

export function validateKenoHistory(input) {
  if (!Array.isArray(input) || !input.length) throw new Error('Keno history must contain at least one result.');
  const ids = new Set();
  const times = new Set();
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Auckland' });
  const draws = input.map(record => {
    const { date, time, drawNumber, numbers } = record ?? {};
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
      || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date > today) {
      throw new Error('Keno result has an invalid or future date.');
    }
    if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error('Keno result has an invalid draw time.');
    if (!Number.isSafeInteger(drawNumber) || drawNumber < 1 || ids.has(drawNumber)) throw new Error('Keno draw number is invalid or duplicated.');
    if (times.has(`${date} ${time}`)) throw new Error('Keno draw date and time are duplicated.');
    if (!Array.isArray(numbers) || numbers.length !== 20 || numbers.some(n => !Number.isInteger(n) || n < 1 || n > 80) || new Set(numbers).size !== 20) {
      throw new Error('Keno results must contain 20 distinct numbers from 1 to 80.');
    }
    ids.add(drawNumber);
    times.add(`${date} ${time}`);
    return { date, time, drawNumber, numbers: [...numbers].sort((a, b) => a - b) };
  }).sort((a, b) => a.drawNumber - b.drawNumber);
  for (let i = 1; i < draws.length; i++) {
    if (`${draws[i].date} ${draws[i].time}` <= `${draws[i - 1].date} ${draws[i - 1].time}`) throw new Error('Keno draw numbers and times are not in chronological order.');
  }
  return draws;
}

export function parseOfficialKeno(result) {
  if (!Array.isArray(result?.winningNumbers) || !result.winningNumbers.every(value => typeof value === 'string' && /^\d{1,2}$/.test(value))) {
    throw new Error('Official Keno result contains invalid numbers.');
  }
  return validateKenoHistory([{ date: result.drawDate, time: result.drawTime, drawNumber: result.drawNumber, numbers: result.winningNumbers.map(Number) }])[0];
}

export function mergeKenoHistory(existing, incoming) {
  const combined = new Map((existing.length ? validateKenoHistory(existing) : []).map(draw => [draw.drawNumber, draw]));
  for (const draw of validateKenoHistory(incoming)) {
    const previous = combined.get(draw.drawNumber);
    if (previous && JSON.stringify(previous) !== JSON.stringify(draw)) throw new Error(`Official Keno result changed for draw ${draw.drawNumber}. No results were imported.`);
    combined.set(draw.drawNumber, draw);
  }
  return validateKenoHistory([...combined.values()]);
}

export function analyzeKeno(draws) {
  const counts = Array(80).fill(0);
  const last = Array(80).fill(-1);
  draws.forEach((draw, index) => draw.numbers.forEach(number => { counts[number - 1]++; last[number - 1] = index; }));
  return counts.map((count, index) => ({ number: index + 1, count, currentGap: draws.length - last[index] - 1 }));
}

export function missingKenoDraws(draws) {
  return draws.slice(1).reduce((sum, draw, index) => sum + draw.drawNumber - draws[index].drawNumber - 1, 0);
}

export async function fetchKenoUpdates(existing, fetcher = fetch) {
  const get = async suffix => {
    let response;
    try { response = await fetcher(`${ENDPOINT}${suffix}`, { headers: { Accept: 'application/json' } }); }
    catch { throw new Error('Could not reach the Keno results service. Check your connection and server configuration.'); }
    if (!response.ok) throw new Error(`Keno results service returned HTTP ${response.status}. No results were imported.`);
    return parseOfficialKeno(await response.json());
  };
  const validated = existing.length ? validateKenoHistory(existing) : [];
  const latest = await get('');
  const previous = validated.at(-1);
  if (previous && latest.drawNumber < previous.drawNumber) throw new Error('The official Keno latest draw is older than saved history.');
  const count = previous ? Math.min(KENO_BATCH_SIZE, latest.drawNumber - previous.drawNumber + 1) : Math.min(KENO_BATCH_SIZE, latest.drawNumber);
  const results = [latest];
  for (let offset = 1; offset < count; offset += 5) {
    const ids = Array.from({ length: Math.min(5, count - offset) }, (_, index) => latest.drawNumber - offset - index);
    const batch = await Promise.all(ids.map(id => get(`/${id}`)));
    if (batch.some((draw, index) => draw.drawNumber !== ids[index])) throw new Error('The Keno service returned an unexpected draw number.');
    results.push(...batch);
  }
  return mergeKenoHistory(validated, results);
}

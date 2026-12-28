export const DAILY_RESULTS_BATCH_SIZE = 40;

export function missingDrawNumbers(draws) {
  return draws.slice(1).reduce((sum, draw, index) => sum + draw.drawNumber - draws[index].drawNumber - 1, 0);
}

export function createDailyResultsService({ game, normalizeValue, parseResult }) {
  const endpoint = `${import.meta.env?.BASE_URL ?? '/'}api/${game.toLowerCase()}-results`;

  function validateHistory(input) {
    if (!Array.isArray(input) || !input.length) throw new Error(`${game} history must contain at least one result.`);
    const ids = new Set();
    const times = new Set();
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Auckland' });
    const draws = input.map(record => {
      const { date, time, drawNumber } = record ?? {};
      if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)
        || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date > today) {
        throw new Error(`${game} result has an invalid or future date.`);
      }
      if (typeof time !== 'string' || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error(`${game} result has an invalid draw time.`);
      if (!Number.isSafeInteger(drawNumber) || drawNumber < 1 || ids.has(drawNumber)) throw new Error(`${game} draw number is invalid or duplicated.`);
      if (times.has(`${date} ${time}`)) throw new Error(`${game} draw date and time are duplicated.`);
      const value = normalizeValue(record);
      ids.add(drawNumber);
      times.add(`${date} ${time}`);
      return { date, time, drawNumber, ...value };
    }).sort((a, b) => a.drawNumber - b.drawNumber);
    for (let i = 1; i < draws.length; i++) {
      if (`${draws[i].date} ${draws[i].time}` <= `${draws[i - 1].date} ${draws[i - 1].time}`) throw new Error(`${game} draw numbers and times are not in chronological order.`);
    }
    return draws;
  }

  function parseOfficial(result) {
    return validateHistory([parseResult(result)])[0];
  }

  function mergeHistory(existing, incoming) {
    const combined = new Map((existing.length ? validateHistory(existing) : []).map(draw => [draw.drawNumber, draw]));
    for (const draw of validateHistory(incoming)) {
      const previous = combined.get(draw.drawNumber);
      if (previous && JSON.stringify(previous) !== JSON.stringify(draw)) throw new Error(`Official ${game} result changed for draw ${draw.drawNumber}. No results were imported.`);
      combined.set(draw.drawNumber, draw);
    }
    return validateHistory([...combined.values()]);
  }

  async function fetchUpdates(existing, fetcher = fetch) {
    const get = async suffix => {
      let response;
      try { response = await fetcher(`${endpoint}${suffix}`, { headers: { Accept: 'application/json' } }); }
      catch { throw new Error(`Could not reach the ${game} results service. Check your connection and server configuration.`); }
      if (!response.ok) throw new Error(`${game} results service returned HTTP ${response.status}. No results were imported.`);
      return parseOfficial(await response.json());
    };
    const validated = existing.length ? validateHistory(existing) : [];
    const latest = await get('');
    const previous = validated.at(-1);
    if (previous && latest.drawNumber < previous.drawNumber) throw new Error(`The official ${game} latest draw is older than saved history.`);
    const count = previous ? Math.min(DAILY_RESULTS_BATCH_SIZE, latest.drawNumber - previous.drawNumber + 1) : Math.min(DAILY_RESULTS_BATCH_SIZE, latest.drawNumber);
    const results = [latest];
    for (let offset = 1; offset < count; offset += 5) {
      const ids = Array.from({ length: Math.min(5, count - offset) }, (_, index) => latest.drawNumber - offset - index);
      const batch = await Promise.all(ids.map(id => get(`/${id}`)));
      if (batch.some((draw, index) => draw.drawNumber !== ids[index])) throw new Error(`The ${game} service returned an unexpected draw number.`);
      results.push(...batch);
    }
    return mergeHistory(validated, results);
  }

  return { validateHistory, parseOfficial, mergeHistory, fetchUpdates };
}

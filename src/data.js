const HEADER = 'date,n1,n2,n3,n4,n5,n6,bonus,powerball';

export const isPowerballModeled = date => date >= '2008-01-01' && date <= '2025-12-31';

export function validateDraws(input) {
  if (!Array.isArray(input) || !input.length) throw new Error('The dataset must contain at least one draw.');
  const errors = [];
  const seen = new Set();
  const draws = [];
  const integer = (value, max) => Number.isInteger(value) && value >= 1 && value <= max;
  input.forEach((record, index) => {
    const row = index + 1;
    if (!record || typeof record !== 'object') { errors.push(`Row ${row}: expected a draw record.`); return; }
    const { date, main, bonus, powerball } = record;
    const validDate = typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
    if (!validDate) errors.push(`Row ${row}: use a valid ISO date (YYYY-MM-DD).`);
    else {
      if (date < '1987-08-01') errors.push(`Row ${row}: date precedes the first NZ Lotto draw (1987-08-01).`);
      if (date > new Date().toLocaleDateString('en-CA', { timeZone: 'Pacific/Auckland' })) errors.push(`Row ${row}: draw date is in the future.`);
      if (seen.has(date)) errors.push(`Row ${row}: duplicate draw date ${date}.`);
      seen.add(date);
    }
    if (!Array.isArray(main) || main.length !== 6 || !main.every(n => integer(n, 40)) || new Set(main).size !== 6) errors.push(`Row ${row}: main numbers must be six distinct integers from 1 to 40.`);
    if (!integer(bonus, 40) || (Array.isArray(main) && main.includes(bonus))) errors.push(`Row ${row}: bonus must be 1–40 and not one of the main numbers.`);
    if (powerball !== null && !integer(powerball, 10)) errors.push(`Row ${row}: Powerball must be 1–10 or blank. Older rule eras need a separate model.`);
    if (validDate && !isPowerballModeled(date) && powerball !== null) errors.push(`Row ${row}: Powerball modeling is limited to complete 10-ball years 2008–2025. Leave Powerball blank for other dates; different rule eras require a separate model.`);
    if (Array.isArray(main)) draws.push({ date, main: [...main].sort((a, b) => a - b), bonus, powerball });
  });
  if (errors.length) throw new Error(errors.slice(0, 12).join('\n') + (errors.length > 12 ? `\n…and ${errors.length - 12} more errors.` : ''));
  draws.sort((a, b) => a.date.localeCompare(b.date));
  const missingDates = [];
  const unexpectedDates = [];
  const dates = new Set(draws.map(d => d.date));
  for (const draw of draws) {
    const day = new Date(`${draw.date}T00:00:00Z`).getUTCDay();
    if (day !== 6 && !(draw.date >= '2015-10-07' && day === 3)) unexpectedDates.push(draw.date);
  }
  for (let day = new Date(`${draws[0].date}T00:00:00Z`); day.toISOString().slice(0, 10) <= draws.at(-1).date; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = day.toISOString().slice(0, 10);
    // Wednesday draws began in 2015; older scheduled histories were Saturday-only.
    if ((day.getUTCDay() === 6 || (date >= '2015-10-07' && day.getUTCDay() === 3)) && !dates.has(date)) missingDates.push(date);
  }
  return { draws, audit: {
    duplicates: 0, invalid: 0, missingDates, unexpectedDates,
    missingPowerball: draws.filter(d => d.powerball === null).length,
    excludedPowerball: draws.filter(d => d.powerball === null && !isPowerballModeled(d.date)).length,
  } };
}

export function parseCSV(text) {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/);
  if (lines[0]?.trim().toLowerCase() !== HEADER) throw new Error(`CSV header must be exactly:\n${HEADER}`);
  const records = lines.slice(1).map((line, index) => {
    const cells = line.split(',').map(cell => cell.trim());
    if (cells.length !== 9) throw new Error(`CSV line ${index + 2}: expected 9 comma-separated fields. Quoted fields are not supported.`);
    return { date: cells[0], main: cells.slice(1, 7).map(Number), bonus: Number(cells[7]), powerball: cells[8] === '' ? null : Number(cells[8]) };
  });
  return validateDraws(records);
}

export function toCSV(draws) {
  return [HEADER, ...draws.map(d => [d.date, ...d.main, d.bonus, d.powerball ?? ''].join(','))].join('\n');
}

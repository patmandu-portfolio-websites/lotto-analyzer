import { load } from 'cheerio';
import { writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { validateDraws } from '../src/data.js';

// 2026 main/bonus records are deliberately separate from the 10-ball Powerball model.
const years = [2020, 2021, 2022, 2023, 2024, 2025, 2026];
const records = [];
const sources = [];
const months = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
for (const year of years) {
  const includePowerball = year <= 2025;
  const url = `https://www.lotto.net/new-zealand-${includePowerball ? 'powerball' : 'lotto'}/results/${year}`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: HTTP ${response.status}`);
  const html = await response.text();
  const $ = load(html);
  let count = 0;
  $('.archive-list').each((_, element) => {
    const block = $(element);
    const link = block.find('a[href*="/results/"]').attr('href');
    const match = link?.match(/\/([a-z]+)-(\d{1,2})-(\d{4})$/);
    if (!match || !months.includes(match[1])) throw new Error(`Unrecognized date markup in ${url}`);
    const date = `${match[3]}-${String(months.indexOf(match[1]) + 1).padStart(2, '0')}-${match[2].padStart(2, '0')}`;
    if (Number(match[3]) !== year) throw new Error(`Unexpected year ${date} in ${url}`);
    const balls = block.find('ul.balls li').toArray();
    const value = element => Number($(element).find('span').first().text().trim());
    const main = balls.filter(el => !$(el).hasClass('bonus-ball') && !$(el).hasClass('powerball')).map(value);
    const bonus = balls.find(el => $(el).hasClass('bonus-ball'));
    const powerball = balls.find(el => $(el).hasClass('powerball'));
    if (!bonus || (includePowerball && !powerball)) throw new Error(`Missing ball stream on ${date}`);
    records.push({ date, main, bonus: value(bonus), powerball: includePowerball ? value(powerball) : null });
    count++;
  });
  if (count < (includePowerball ? 100 : 1) || count > 106) throw new Error(`Unexpected record count ${count} in ${year}; review archive markup.`);
  sources.push({ url, records: count, streams: includePowerball ? ['main', 'bonus', 'powerball'] : ['main', 'bonus'], htmlSha256: createHash('sha256').update(html).digest('hex') });
  console.log(`${year}: ${count} records`);
}
const { draws, audit } = validateDraws(records);
if (audit.missingDates.length || audit.unexpectedDates.length) throw new Error(`Schedule discrepancies require manual review: ${JSON.stringify(audit)}`);
const metadata = {
  title: 'NZ Lotto historical archive · 2020–2026 (partial 2026)',
  publisher: 'Lotto.net (independent third-party archive)',
  retrievedAt: new Date().toISOString(),
  verification: 'Structurally validated; not independently verified against official Lotto NZ records. No claim of completeness outside the stated date range.',
  powerballCoverage: '2020–2025 only. All 2026 Powerballs are intentionally excluded: the supplied Lotto archive contains main and bonus balls, and this dashboard does not model other Powerball rule eras.',
  sources,
  recordsSha256: createHash('sha256').update(JSON.stringify(draws)).digest('hex'),
};
await writeFile(new URL('../public/history.json', import.meta.url), JSON.stringify({ metadata, draws }, null, 2) + '\n');
console.log(`Saved ${draws.length} validated draws. SHA-256: ${metadata.recordsSha256}`);

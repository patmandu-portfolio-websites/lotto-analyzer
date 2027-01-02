import { validateSavedComparisons } from './draw-comparison.js';
import { choose } from './statistics.js';

export const SYNDICATE_STORAGE_KEY = 'lotto-lab-syndicates-v1';
export const SYNDICATE_GAMES = {
  main: 'Lotto', bonus: 'Bonus', powerball: 'Powerball',
  strike: 'Strike', keno: 'Daily Keno', bullseye: 'Bullseye',
};
export const LOTTO_MAIN_COMBINATIONS = choose(40, 6);

export function lottoJackpotProbability(linesPerDraw, drawsPerWeek, weeks) {
  if (!Number.isSafeInteger(linesPerDraw) || linesPerDraw < 1 || linesPerDraw > LOTTO_MAIN_COMBINATIONS) {
    throw new Error(`Enter between 1 and ${LOTTO_MAIN_COMBINATIONS.toLocaleString('en-NZ')} distinct lines per draw.`);
  }
  if (!Number.isSafeInteger(drawsPerWeek) || drawsPerWeek < 1 || drawsPerWeek > 2) {
    throw new Error('Choose one or two Lotto draws per week.');
  }
  if (!Number.isSafeInteger(weeks) || weeks < 1 || !Number.isSafeInteger(weeks * drawsPerWeek)) {
    throw new Error('The period must be a positive whole number of weeks.');
  }
  return -Math.expm1(drawsPerWeek * weeks * Math.log1p(-linesPerDraw / LOTTO_MAIN_COMBINATIONS));
}

export function parseMoney(value) {
  if (typeof value !== 'string' || !/^\d+(?:\.\d{1,2})?$/.test(value.trim())) {
    throw new Error('Enter a non-negative dollar amount with at most two decimal places.');
  }
  const [whole, fraction = ''] = value.trim().split('.');
  const cents = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, '0'));
  if (cents > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Amount is too large.');
  return Number(cents);
}

export function formatMoney(cents) {
  const amount = BigInt(cents);
  const dollars = (amount / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return `$${dollars}.${String(amount % 100n).padStart(2, '0')}`;
}

export function allocateCents(total, weights) {
  if (!Number.isSafeInteger(total) || total < 0 || !Array.isArray(weights) || weights.length === 0
    || weights.some(weight => !Number.isSafeInteger(weight) || weight < 0)) throw new Error('Invalid allocation.');
  const denominator = weights.reduce((sum, weight) => sum + BigInt(weight), 0n);
  if (denominator === 0n) throw new Error('Contributions must total more than $0.00 for a proportional split.');
  const parts = weights.map((weight, index) => {
    const product = BigInt(total) * BigInt(weight);
    return { index, cents: Number(product / denominator), remainder: product % denominator };
  });
  const remaining = total - parts.reduce((sum, part) => sum + part.cents, 0);
  const ranked = [...parts].sort((a, b) => a.remainder === b.remainder ? a.index - b.index : a.remainder > b.remainder ? -1 : 1);
  for (let index = 0; index < remaining; index++) ranked[index].cents++;
  return parts.map(part => part.cents);
}

export function validateSyndicates(input) {
  if (!Array.isArray(input)) throw new Error('Syndicates must be a list.');
  const groupIds = new Set();
  return input.map(group => {
    if (!group || typeof group.id !== 'string' || !group.id || groupIds.has(group.id)
      || typeof group.name !== 'string' || !group.name.trim()
      || !['equal', 'contributions'].includes(group.split)
      || !Array.isArray(group.members) || group.members.length < 2 || !Array.isArray(group.sets)) {
      throw new Error('Invalid syndicate details.');
    }
    groupIds.add(group.id);
    const names = new Set();
    const members = group.members.map(member => {
      if (!member || typeof member.name !== 'string' || !member.name.trim()
        || !Number.isSafeInteger(member.contribution) || member.contribution < 0) throw new Error('Invalid syndicate member.');
      const name = member.name.trim();
      const key = name.toLocaleLowerCase();
      if (names.has(key)) throw new Error('Member names must be distinct within a syndicate.');
      names.add(key);
      return { name, contribution: member.contribution };
    });
    const total = members.reduce((sum, member) => sum + BigInt(member.contribution), 0n);
    if (total > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error('Total contributions are too large.');
    const sets = group.sets.map(set => {
      if (!set || !Object.hasOwn(SYNDICATE_GAMES, set.game)) throw new Error('Invalid shared line game.');
      return { game: set.game, ...validateSavedComparisons(set.game, [set])[0] };
    });
    return { id: group.id, name: group.name.trim(), split: group.split, members, sets };
  });
}

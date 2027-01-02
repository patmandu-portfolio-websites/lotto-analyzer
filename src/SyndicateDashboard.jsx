import React, { useEffect, useState } from 'react';
import { BarChart3, UsersRound } from 'lucide-react';
import { COMPARISON_STORAGE_PREFIX, validateSavedComparisons } from './draw-comparison.js';
import { allocateCents, formatMoney, LOTTO_MAIN_COMBINATIONS, lottoJackpotProbability, parseMoney, SYNDICATE_GAMES, SYNDICATE_STORAGE_KEY, validateSyndicates } from './syndicate.js';

const blankDraft = () => ({ name: '', split: 'equal', members: Array.from({ length: 4 }, () => ({ name: '', contribution: '0.00' })) });
const draftFor = group => ({
  name: group.name, split: group.split,
  members: group.members.map(member => ({ name: member.name, contribution: `${BigInt(member.contribution) / 100n}.${String(BigInt(member.contribution) % 100n).padStart(2, '0')}` })),
});

const periods = [[1, '1 week'], [4, '4 weeks'], [13, '13 weeks'], [26, '26 weeks'], [52, '52 weeks'], [104, '2 years (104 weeks)'], [260, '5 years (260 weeks)'], [520, '10 years (520 weeks)']];

function oddsDescription(probability, guaranteed) {
  if (!guaranteed && probability > 0.99999999995) return 'Almost 1 in 1 (> 99.99999999%)';
  const ratio = 1 / probability;
  const odds = ratio > 1 && ratio < 1.000001 ? 'more than 1 in 1.000001'
    : `approximately 1 in ${new Intl.NumberFormat('en-NZ', { maximumFractionDigits: ratio < 2 ? 6 : ratio < 10 ? 2 : 0 }).format(ratio)}`;
  const percent = new Intl.NumberFormat('en-NZ', { maximumFractionDigits: 8 }).format(probability * 100);
  return `${odds} (${percent}%)`;
}

function LottoJackpotOdds() {
  const [linesInput, setLinesInput] = useState('1');
  const [draws, setDraws] = useState(2);
  const [weeks, setWeeks] = useState(52);
  let weekly;
  let yearly;
  let selected;
  let error = '';
  try {
    const lines = /^[1-9]\d*$/.test(linesInput) ? Number(linesInput) : NaN;
    weekly = lottoJackpotProbability(lines, draws, 1);
    yearly = lottoJackpotProbability(lines, draws, 52);
    selected = lottoJackpotProbability(lines, draws, weeks);
  } catch (reason) { error = reason.message; }
  const guaranteed = Number(linesInput) === LOTTO_MAIN_COMBINATIONS;

  return <section className="panel" aria-label="Lotto jackpot probability">
    <div className="panel-heading"><div><h2><BarChart3 size={18} /> Lotto jackpot probability</h2><p>Chance the group matches all six main numbers at least once</p></div></div>
    <p className="body-copy">Estimate only: choose how many distinct Lotto lines the group plays in each draw and how many draws it enters each week. These settings are independent of saved line sets.</p>
    <div className="comparison-controls">
      <label>Distinct lines per draw <input inputMode="numeric" value={linesInput} onChange={event => setLinesInput(event.target.value)} /></label>
      <label>Draws entered per week <select value={draws} onChange={event => setDraws(Number(event.target.value))}><option value={1}>1 draw</option><option value={2}>2 draws</option></select></label>
      <label>Time period <select value={weeks} onChange={event => setWeeks(Number(event.target.value))}>{periods.map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    </div>
    {error ? <div className="error-banner" role="alert">{error}</div> : <div className="table-scroll"><table><thead><tr><th>Period</th><th>Estimated chance of at least one match</th></tr></thead><tbody>
      <tr><td>Per week</td><td>{oddsDescription(weekly, guaranteed)}</td></tr>
      <tr><td>Over 52 weeks</td><td>{oddsDescription(yearly, guaranteed)}</td></tr>
      <tr><td>Selected period: {periods.find(([value]) => value === weeks)[1]}</td><td>{oddsDescription(selected, guaranteed)}</td></tr>
    </tbody></table></div>}
    <p className="chart-footnote">Assumes fair, independent 6-from-40 draws, the same number of distinct lines in every entered draw, and uninterrupted play. Repeating a line within one draw does not improve the chance of a match. No Powerball, prize amount, split or ticket purchase is included; winnings may be shared. Past results do not improve the odds.</p>
  </section>;
}

export default function SyndicateDashboard() {
  const [groups, setGroups] = useState([]);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState('');
  const [draft, setDraft] = useState(blankDraft);
  const [dirty, setDirty] = useState(false);
  const [budget, setBudget] = useState('0.00');
  const [prize, setPrize] = useState('0.00');
  const [calculation, setCalculation] = useState(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [game, setGame] = useState('main');
  const [available, setAvailable] = useState([]);
  const [lineError, setLineError] = useState('');
  const [lineIndex, setLineIndex] = useState('0');
  const group = groups.find(item => item.id === selected);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SYNDICATE_STORAGE_KEY);
      setGroups(saved ? validateSyndicates(JSON.parse(saved)) : []);
      setReady(true);
    } catch (reason) {
      setError(`Syndicates could not be loaded: ${reason.message}`);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(`${COMPARISON_STORAGE_PREFIX}${game}`);
      setAvailable(saved ? validateSavedComparisons(game, JSON.parse(saved)) : []);
      setLineError('');
      setLineIndex('0');
    } catch (reason) {
      setAvailable([]);
      setLineError(`Saved ${SYNDICATE_GAMES[game]} lines could not be loaded: ${reason.message}`);
    }
  }, [game]);

  function persist(next) {
    const validated = validateSyndicates(next);
    localStorage.setItem(SYNDICATE_STORAGE_KEY, JSON.stringify(validated));
    setGroups(validated);
    return validated;
  }

  function updateDraft(next) {
    setDraft(next);
    setDirty(true);
    setCalculation(null);
  }

  function choose(id) {
    if (dirty && !window.confirm('Discard unsaved syndicate changes?')) return;
    const next = groups.find(item => item.id === id);
    setSelected(id);
    setDraft(next ? draftFor(next) : blankDraft());
    setDirty(false);
    setCalculation(null);
    setError('');
    setMessage('');
  }

  function validatedDraft(id, sets) {
    return validateSyndicates([{
      id, name: draft.name, split: draft.split, sets,
      members: draft.members.map(member => ({ name: member.name, contribution: parseMoney(member.contribution) })),
    }])[0];
  }

  function saveGroup() {
    setError('');
    setMessage('');
    try {
      let id = selected;
      if (!id) {
        let suffix = 0;
        const base = Date.now().toString();
        do { id = `${base}-${suffix++}`; } while (groups.some(item => item.id === id));
      }
      const updated = validatedDraft(id, group?.sets ?? []);
      persist(group ? groups.map(item => item.id === id ? updated : item) : [...groups, updated]);
      setSelected(id);
      setDraft(draftFor(updated));
      setDirty(false);
      setMessage('Syndicate saved in this browser.');
    } catch (reason) { setError(`Could not save syndicate: ${reason.message}`); }
  }

  function removeGroup() {
    if (!group || !window.confirm(`Delete "${group.name}" and its shared line copies from this browser?`)) return;
    try {
      persist(groups.filter(item => item.id !== group.id));
      setSelected('');
      setDraft(blankDraft());
      setDirty(false);
      setCalculation(null);
      setError('');
      setMessage('Syndicate deleted. Original saved line sets were not changed.');
    } catch (reason) { setError(`Could not delete syndicate: ${reason.message}`); }
  }

  function calculate() {
    setError('');
    setCalculation(null);
    try {
      const current = validatedDraft('calculation', []);
      const contributions = current.members.map(member => member.contribution);
      const weights = current.split === 'equal' ? contributions.map(() => 1) : contributions;
      const payout = allocateCents(parseMoney(prize), weights);
      const suggested = allocateCents(parseMoney(budget), contributions.map(() => 1));
      setCalculation({ members: current.members, payout, suggested, total: contributions.reduce((sum, value) => sum + value, 0) });
    } catch (reason) { setError(`Could not calculate: ${reason.message}`); }
  }

  function updateSets(sets, status) {
    try {
      persist(groups.map(item => item.id === group.id ? { ...item, sets } : item));
      setError('');
      setMessage(status);
    } catch (reason) { setError(`Could not update shared lines: ${reason.message}`); }
  }

  return <>
    <section className="panel" aria-label="Syndicate planner">
      <div className="panel-heading"><div><h2><UsersRound size={18} /> Syndicate planner</h2><p>Plan contributions and split an entered prize</p></div></div>
      <p className="body-copy">Records stay in this browser and do not sync. This does not buy tickets, collect money, verify prizes or establish an agreement. Agree the shares and ticket ownership with your group.</p>
      {error && <div className="error-banner" role="alert">{error}</div>}
      {message && <p className="body-copy" role="status">{message}</p>}
      <div className="comparison-controls">
        <label>Syndicate <select value={selected} onChange={event => choose(event.target.value)}><option value="">New syndicate</option>{groups.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
        <label>Group name <input value={draft.name} onChange={event => updateDraft({ ...draft, name: event.target.value })} /></label>
        <label>Winnings split <select value={draft.split} onChange={event => updateDraft({ ...draft, split: event.target.value })}><option value="equal">Equal shares</option><option value="contributions">Proportional to contributions</option></select></label>
      </div>
      <div className="table-scroll"><table><thead><tr><th>Member</th><th>Contribution (NZ$)</th><th /></tr></thead><tbody>
        {draft.members.map((member, index) => <tr key={index}><td><input aria-label={`Member ${index + 1} name`} value={member.name} onChange={event => updateDraft({ ...draft, members: draft.members.map((entry, i) => i === index ? { ...entry, name: event.target.value } : entry) })} /></td>
          <td><input aria-label={`Member ${index + 1} contribution`} inputMode="decimal" value={member.contribution} onChange={event => updateDraft({ ...draft, members: draft.members.map((entry, i) => i === index ? { ...entry, contribution: event.target.value } : entry) })} /></td>
          <td><button className="text-button" disabled={draft.members.length <= 2} onClick={() => updateDraft({ ...draft, members: draft.members.filter((_, i) => i !== index) })}>Remove member {index + 1}</button></td></tr>)}
      </tbody></table></div>
      <div className="button-row syndicate-actions"><button className="button secondary" onClick={() => updateDraft({ ...draft, members: [...draft.members, { name: '', contribution: '0.00' }] })}>Add member</button><button className="button primary" disabled={!ready} onClick={saveGroup}>Save syndicate</button>{group && <button className="button secondary" onClick={removeGroup}>Delete syndicate</button>}</div>
      <div className="comparison-controls">
        <label>Group ticket budget (NZ$) <input inputMode="decimal" value={budget} onChange={event => { setBudget(event.target.value); setCalculation(null); }} /></label>
        <label>Prize to split (NZ$) <input inputMode="decimal" value={prize} onChange={event => { setPrize(event.target.value); setCalculation(null); }} /></label>
        <button className="button secondary" onClick={calculate}>Calculate shares</button>
      </div>
      <p className="chart-footnote">The budget is split equally as a suggestion; recorded contributions can differ. The entered prize is hypothetical and is not calculated from draw results. Remainder cents go to the largest fractional shares, with ties in member order.</p>
      {calculation && <><p className="body-copy">Recorded contributions: <strong>{formatMoney(calculation.total)}</strong></p><div className="table-scroll"><table><thead><tr><th>Member</th><th>Suggested budget share</th><th>Recorded contribution</th><th>Prize share</th></tr></thead><tbody>{calculation.members.map((member, index) => <tr key={index}><td>{member.name}</td><td>{formatMoney(calculation.suggested[index])}</td><td>{formatMoney(member.contribution)}</td><td>{formatMoney(calculation.payout[index])}</td></tr>)}</tbody></table></div></>}
    </section>
    <LottoJackpotOdds />
    {group && <section className="panel" aria-label="Syndicate shared lines">
      <div className="panel-heading"><div><h2>Shared lines for {group.name}</h2><p>Copy a previously saved set into this syndicate</p></div></div>
      <p className="body-copy">First save generated lines in the relevant game's draw comparison panel. Copies remain here if the original set is removed. Choose a syndicate set in that game's comparison panel to check it against a loaded draw.</p>
      {lineError && <div className="error-banner" role="alert">{lineError}</div>}
      <div className="comparison-controls">
        <label>Game <select value={game} onChange={event => setGame(event.target.value)}>{Object.entries(SYNDICATE_GAMES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select></label>
        <label>Saved lines <select value={available.length ? lineIndex : ''} disabled={!available.length} onChange={event => setLineIndex(event.target.value)}>{!available.length && <option value="">No saved sets for this game</option>}{available.map((entry, index) => <option key={index} value={index}>Saved {new Date(entry.savedAt).toLocaleString('en-NZ')} · seed {entry.seed}{game === 'keno' ? ` · ${entry.lines[0].length} numbers` : ''}</option>)}</select></label>
        <button className="button secondary" disabled={!available.length} onClick={() => updateSets([...group.sets, { game, ...available[Number(lineIndex)] }], 'Shared line set added.')}>Add shared lines</button>
      </div>
      {group.sets.length === 0 ? <p className="body-copy">No shared line sets yet.</p> : <div className="table-scroll"><table><thead><tr><th>Game</th><th>Saved set</th><th /></tr></thead><tbody>{group.sets.map((set, index) => <tr key={index}><td>{SYNDICATE_GAMES[set.game]}</td><td>{new Date(set.savedAt).toLocaleString('en-NZ')} · seed {set.seed}{set.game === 'keno' ? ` · ${set.lines[0].length} numbers` : ''}</td><td><button className="text-button" onClick={() => updateSets(group.sets.filter((_, i) => i !== index), 'Shared line set removed; the original saved set was not changed.')}>Remove shared set {index + 1}</button></td></tr>)}</tbody></table></div>}
    </section>}
  </>;
}

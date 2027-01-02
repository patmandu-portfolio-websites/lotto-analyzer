import React, { useEffect, useState } from 'react';
import { GitCompareArrows } from 'lucide-react';
import { COMPARISON_STORAGE_PREFIX, compareDrawLine, validateComparisonLines, validateSavedComparisons } from './draw-comparison.js';
import { SYNDICATE_STORAGE_KEY, validateSyndicates } from './syndicate.js';

const labels = { main: 'Lotto', bonus: 'Bonus', powerball: 'Powerball', strike: 'Strike', keno: 'Keno', bullseye: 'Bullseye' };
const dateFormat = value => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const displayNumber = value => String(value).padStart(2, '0');
const drawKey = (game, draw) => game === 'main' || game === 'bonus' || game === 'powerball' ? draw.date : String(draw.drawNumber);
const drawLabel = draw => `${draw.drawNumber ? `Draw ${draw.drawNumber} · ` : ''}${dateFormat(draw.date)}${draw.time ? ` ${draw.time} NZ time` : ''}`;
const lineLabel = (game, line) => game === 'bullseye' ? line : line.map(displayNumber).join(game === 'strike' ? ' → ' : ', ');

function resultLabel(game, draw) {
  if (game === 'main') return `${draw.main.map(displayNumber).join(', ')} · bonus ${displayNumber(draw.bonus)}`;
  if (game === 'bonus' || game === 'powerball') return draw[game] == null ? 'Unavailable for this draw' : displayNumber(draw[game]);
  if (game === 'bullseye') return draw.number;
  return draw.numbers.map(displayNumber).join(game === 'strike' ? ' → ' : ', ');
}

function comparisonLabel(game, line, draw) {
  const result = compareDrawLine(game, line, draw);
  if (game === 'main') return `${result.matched.length} main match${result.matched.length === 1 ? '' : 'es'}${result.matched.length ? ` (${result.matched.map(displayNumber).join(', ')})` : ''} · bonus ${result.bonusMatched ? 'matched' : 'not matched'}`;
  if (game === 'bonus' || game === 'powerball') return result.unavailable ? 'Result unavailable' : result.matched ? 'Matched' : 'Not matched';
  if (game === 'keno') return `${result.matched.length} matches${result.matched.length ? ` (${result.matched.map(displayNumber).join(', ')})` : ''}`;
  if (game === 'strike') return `${result.prefix} consecutive from start · ${result.positions.filter(Boolean).length} in correct position`;
  return `${result.positions.filter(Boolean).length} digits in correct position · circular distance ${result.distance.toLocaleString('en-NZ')}${result.distance === 0 ? ' · exact match' : ''}`;
}

export default function DrawComparison({ game, selections, draws, trainingThrough }) {
  const [saved, setSaved] = useState([]);
  const [source, setSource] = useState('current');
  const [selectedDraw, setSelectedDraw] = useState('');
  const [storageReady, setStorageReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const [message, setMessage] = useState('');
  const [syndicateSets, setSyndicateSets] = useState([]);
  const [syndicateError, setSyndicateError] = useState('');
  const key = `${COMPARISON_STORAGE_PREFIX}${game}`;

  useEffect(() => {
    try {
      const value = localStorage.getItem(key);
      setSaved(value ? validateSavedComparisons(game, JSON.parse(value)) : []);
      setStorageReady(true);
    } catch (error) {
      setStorageReady(false);
      setStorageError(`Saved ${labels[game]} lines could not be loaded: ${error.message}`);
    }
  }, [game, key]);

  useEffect(() => {
    try {
      const value = localStorage.getItem(SYNDICATE_STORAGE_KEY);
      const groups = value ? validateSyndicates(JSON.parse(value)) : [];
      setSyndicateSets(groups.flatMap(group => group.sets.filter(set => set.game === game).map(set => ({ ...set, groupName: group.name }))));
      setSyndicateError('');
    } catch (error) {
      setSyndicateSets([]);
      setSyndicateError(`Syndicate lines could not be loaded: ${error.message}`);
    }
  }, [game]);

  const activeDraw = draws.find(draw => drawKey(game, draw) === selectedDraw) ?? draws.at(-1);
  const savedIndex = source.startsWith('saved:') ? Number(source.slice(6)) : -1;
  const syndicateIndex = source.startsWith('syndicate:') ? Number(source.slice(10)) : -1;
  const snapshot = savedIndex >= 0 ? saved[savedIndex] : syndicateIndex >= 0 ? syndicateSets[syndicateIndex] : null;
  const currentLines = selections?.frequencyLines;
  const lines = source === 'current' ? currentLines : snapshot?.lines;

  function save() {
    setStorageError('');
    setMessage('');
    try {
      const entry = {
        savedAt: new Date().toISOString(),
        seed: selections.seed,
        trainingThrough: trainingThrough ?? null,
        lines: validateComparisonLines(game, currentLines),
      };
      const updated = validateSavedComparisons(game, [entry, ...saved]);
      localStorage.setItem(key, JSON.stringify(updated));
      setSaved(updated);
      setSource('saved:0');
      setMessage('Lines saved in this browser. Import results later and choose the draw to compare.');
    } catch (error) { setStorageError(`Could not save lines: ${error.message}`); }
  }

  function remove() {
    setStorageError('');
    setMessage('');
    try {
      const updated = saved.filter((_, index) => index !== savedIndex);
      localStorage.setItem(key, JSON.stringify(updated));
      setSaved(updated);
      setSource('current');
      setMessage('Saved set removed.');
    } catch (error) { setStorageError(`Could not remove saved lines: ${error.message}`); }
  }

  function clearInvalid() {
    try {
      localStorage.removeItem(key);
      setSaved([]);
      setSource('current');
      setStorageError('');
      setStorageReady(true);
      setMessage('Saved sets cleared.');
    } catch (error) { setStorageError(`Could not clear saved lines: ${error.message}`); }
  }

  return <section className="panel" aria-label={`${labels[game]} draw comparison`}>
    <div className="panel-heading"><div><h2><GitCompareArrows size={18} /> Check {labels[game]} lines</h2><p>Compare the current frequency illustrations or a saved set with a loaded draw.</p></div></div>
    <p className="body-copy">Save lines before a future draw, then import results and select that draw. Saved sets are not assigned to a draw automatically. Comparisons are not prize checks or evidence of prediction; verify tickets with Lotto NZ.</p>
    {game === 'powerball' && <p className="body-copy">These are standalone historical 1–10 Powerball illustrations, not Powerballs attached to Lotto lines. Current official results may use 1–14; numbers 11–14 cannot match these illustrations.</p>}
    {game === 'strike' && <p className="body-copy">Strike shows consecutive matches from the first position and total matches in the correct position, not a prize result.</p>}
    {game === 'bullseye' && <p className="body-copy">Circular distance wraps between 000000 and 999999. Matching digits and distance are descriptive, not a prize calculation.</p>}
    {storageError && <div className="error-banner" role="alert">{storageError}</div>}
    {syndicateError && <div className="error-banner" role="alert">{syndicateError}</div>}
    {!storageReady && storageError && <button className="text-button" onClick={clearInvalid}>Clear saved {labels[game]} sets</button>}
    {message && <p className="body-copy" role="status">{message}</p>}
    <div className="button-row">
      <button className="button secondary" disabled={!storageReady || !currentLines} onClick={save}>Save current lines</button>
      {savedIndex >= 0 && snapshot && <button className="button secondary" onClick={remove}>Remove selected saved set</button>}
    </div>
    <div className="comparison-controls">
      <label>Lines <select value={source} onChange={event => setSource(event.target.value)}><option value="current">Current frequency illustrations{!currentLines ? ' (unavailable)' : game === 'keno' ? ` · ${currentLines[0].length} numbers` : ''}</option>{saved.map((entry, index) => <option key={`${entry.savedAt}-${index}`} value={`saved:${index}`}>Saved {new Date(entry.savedAt).toLocaleString('en-NZ')} · seed {entry.seed}{game === 'keno' ? ` · ${entry.lines[0].length} numbers` : ''}</option>)}{syndicateSets.map((entry, index) => <option key={`syndicate-${index}`} value={`syndicate:${index}`}>Syndicate {entry.groupName} · saved {new Date(entry.savedAt).toLocaleString('en-NZ')} · seed {entry.seed}{game === 'keno' ? ` · ${entry.lines[0].length} numbers` : ''}</option>)}</select></label>
      <label>Loaded draw <select value={activeDraw ? drawKey(game, activeDraw) : ''} disabled={!activeDraw} onChange={event => setSelectedDraw(event.target.value)}>{!activeDraw && <option value="">No loaded draws</option>}{[...draws].reverse().map(draw => <option key={drawKey(game, draw)} value={drawKey(game, draw)}>{drawLabel(draw)}</option>)}</select></label>
    </div>
    {snapshot && <p className="chart-footnote">Saved {new Date(snapshot.savedAt).toLocaleString('en-NZ')} using this device’s clock · training history through {snapshot.trainingThrough ? dateFormat(snapshot.trainingThrough) : 'no loaded history'}. Saving does not establish that a selection predates a draw.</p>}
    {activeDraw && <p className="body-copy">Loaded result: <strong>{resultLabel(game, activeDraw)}</strong></p>}
    {!activeDraw ? <p className="body-copy" role="status">No loaded draw to compare. Import {labels[game]} results first.</p>
      : !lines ? <p className="body-copy" role="status">Current lines are unavailable. Choose a saved set or a history window with illustrations.</p>
        : <div className="table-scroll"><table><thead><tr><th>Line</th><th>Illustration</th><th>Comparison</th></tr></thead><tbody>{lines.map((line, index) => <tr key={index}><td>{index + 1}</td><td>{lineLabel(game, line)}</td><td>{comparisonLabel(game, line, activeDraw)}</td></tr>)}</tbody></table></div>}
    <p className="chart-footnote">A loaded draw may have contributed to the generated lines. Historical comparisons are exploratory, not a prospective test. Result sources may be unverified; check the underlying data.</p>
  </section>;
}

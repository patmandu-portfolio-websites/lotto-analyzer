import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowRight, BarChart3, Check, ChevronDown, CircleHelp, Database, Dices, FlaskConical, GitCompareArrows, Hash, Info, Layers, Menu, RefreshCw, ShieldCheck, Sparkles, Upload, UsersRound, X } from 'lucide-react';
import { analyze, CONSECUTIVE_PROBABILITY, ODD_PROBABILITIES, TESTS, TEST_VERSION } from './statistics.js';
import { parseCSV, toCSV, validateDraws } from './data.js';
import { generateSelections } from './selections.js';
import { analyzeStrike, generateStrikeSelections, STRIKE_ODDS, validateStrikeHistory } from './strike.js';
import { fetchOfficialUpdates, latestLoadedLottoDraw, mergeOfficialResults, OFFICIAL_RESULTS_STORAGE_KEY, parseOfficialResult } from './official-results.js';
import { analyzeKeno, fetchKenoUpdates, kenoMatchProbabilities, KENO_STORAGE_KEY, missingKenoDraws, validateKenoHistory } from './keno.js';
import { analyzeBullseye, BULLSEYE_STORAGE_KEY, fetchBullseyeUpdates, generateBullseyeSelections, missingBullseyeDraws, validateBullseyeHistory } from './bullseye.js';
import DrawComparison from './DrawComparison.jsx';
import SyndicateDashboard from './SyndicateDashboard.jsx';
import { attachOfficialPowerballs } from './draw-comparison.js';

const STREAMS = { main: { label: 'Main numbers', pool: 40, picks: 6 }, bonus: { label: 'Bonus ball', pool: 40, picks: 1 }, powerball: { label: 'Powerball', pool: 10, picks: 1 } };
const TABS = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'numbers', label: 'Numbers & gaps', icon: Hash },
  { id: 'patterns', label: 'Pairs & patterns', icon: Layers },
  { id: 'strike', label: 'Lotto Strike', icon: Dices },
  { id: 'keno', label: 'Daily Keno', icon: Dices },
  { id: 'bullseye', label: 'Bullseye', icon: Dices },
  { id: 'syndicate', label: 'Syndicates', icon: UsersRound },
  { id: 'method', label: 'Data & methodology', icon: ShieldCheck },
];
const format = value => new Intl.NumberFormat('en-NZ', { maximumFractionDigits: 2 }).format(value);
const pFormat = value => value < 0.001 ? '< 0.001' : value.toFixed(3);
const dateFormat = value => new Date(`${value}T00:00:00Z`).toLocaleDateString('en-NZ', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Ball({ number, small = false }) {
  return <span className={`ball ${small ? 'small' : ''}`}>{String(number).padStart(2, '0')}</span>;
}

function Histogram({ test }) {
  const { samples, observed } = test;
  const min = Math.min(...samples, observed);
  const max = Math.max(...samples, observed);
  const span = max - min || 1;
  const bins = Array.from({ length: 28 }, () => 0);
  samples.forEach(value => bins[Math.min(27, Math.floor((value - min) / span * 28))]++);
  const peak = Math.max(...bins, 1);
  const x = value => 40 + (value - min) / span * 690;
  const observedX = x(observed);
  return <svg className="histogram" viewBox="0 0 770 225" role="img" aria-label={`Simulated distribution for ${test.label}. Observed statistic ${format(observed)}. Raw Monte Carlo p-value ${pFormat(test.p)}.`}>
    {[0, 1, 2, 3].map(i => <g key={i}><line x1="40" x2="746" y1={173 - i * 44} y2={173 - i * 44} stroke="#e9ede8" strokeDasharray="3 4" /><text x="30" y={177 - i * 44} textAnchor="end" className="svg-label">{Math.round(peak * i / 3)}</text></g>)}
    {bins.map((count, i) => <rect key={i} x={40 + i * 690 / 28} y={173 - count / peak * 132} width={690 / 28 - 3} height={count / peak * 132} rx="3" fill={min + (i + 0.5) * span / 28 >= observed ? '#9eb6a7' : '#2c7059'}><title>{count} simulated histories</title></rect>)}
    <line x1={observedX} x2={observedX} y1="27" y2="178" stroke="#cf873b" strokeWidth="2" strokeDasharray="5 4" />
    <rect x={Math.max(41, Math.min(628, observedX - 49))} y="5" width="104" height="23" rx="5" fill="#fcf1de" />
    <text x={Math.max(41, Math.min(628, observedX - 49)) + 52} y="21" textAnchor="middle" fill="#98601e" fontSize="11" fontWeight="600">Observed: {format(observed)}</text>
    {[0, 0.25, 0.5, 0.75, 1].map(f => <text key={f} x={x(min + f * span)} y="197" textAnchor="middle" className="svg-label">{format(min + f * span)}</text>)}
    <text x="385" y="221" textAnchor="middle" className="svg-label">Test statistic · higher means more unusual</text>
  </svg>;
}

function FrequencyChart({ numbers, envelope, expected }) {
  const max = Math.max(...numbers.map(n => n.count), ...(envelope?.map(n => n.high) ?? []), expected * 1.15, 1) * 1.1;
  const width = 900;
  const step = 840 / numbers.length;
  const y = value => 173 - value / max * 147;
  return <div className="chart-scroll"><svg className="frequency-chart" viewBox={`0 0 ${width} 212`} role="img" aria-label="Frequency by number. Green bars are observed counts; grey bands are pointwise 95 percent simulation intervals.">
    {[0, 1, 2, 3].map(i => <g key={i}><line x1="40" x2="886" y1={173 - i * 49} y2={173 - i * 49} stroke="#edf0eb" /><text x="30" y={177 - i * 49} textAnchor="end" className="svg-label">{Math.round(max * i / 3)}</text></g>)}
    <line x1="40" x2="886" y1={y(expected)} y2={y(expected)} stroke="#b48d59" strokeDasharray="4 4" />
    {numbers.map((number, i) => <g key={number.number}>
      {envelope && <rect x={43 + i * step} y={y(envelope[i].high)} width={step - 5} height={Math.max(1, y(envelope[i].low) - y(envelope[i].high))} fill="#e1e7df" rx="2" />}
      <rect x={45 + i * step} y={y(number.count)} width={step - 9} height={173 - y(number.count)} fill="#34735c" rx="2"><title>Number {number.number}: {number.count} appearances{envelope ? `; simulation interval ${envelope[i].low}–${envelope[i].high}` : ''}</title></rect>
      <text x={43 + i * step + (step - 5) / 2} y="193" textAnchor="middle" className="svg-label">{number.number}</text>
    </g>)}
  </svg></div>;
}

export default function App() {
  const [dataset, setDataset] = useState(null);
  const [strikeDataset, setStrikeDataset] = useState(null);
  const [officialResults, setOfficialResults] = useState([]);
  const [loadError, setLoadError] = useState('');
  const [actionError, setActionError] = useState('');
  const [updateMessage, setUpdateMessage] = useState('');
  const [updating, setUpdating] = useState(false);
  const [tab, setTab] = useState('overview');
  const [stream, setStream] = useState('main');
  const [year, setYear] = useState('all');
  const [iterations, setIterations] = useState(5000);
  const [seedInput, setSeedInput] = useState('20261116');
  const [config, setConfig] = useState({ iterations: 5000, seed: 20261116, run: 0 });
  const [simulation, setSimulation] = useState(null);
  const [progress, setProgress] = useState(0);
  const [simulationError, setSimulationError] = useState('');
  const [testId, setTestId] = useState('main-frequency');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [selectionSeed, setSelectionSeed] = useState(20261116);
  const [strikeSelectionSeed, setStrikeSelectionSeed] = useState(20261118);
  const [kenoPicks, setKenoPicks] = useState(10);
  const fileInput = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const load = async name => {
      const response = await fetch(`${import.meta.env.BASE_URL}${name}`, { signal: controller.signal });
      if (!response.ok) throw new Error(`Could not load ${name}: HTTP ${response.status}`);
      return response.json();
    };
    Promise.all([load('history.json'), load('strike-history.json')]).then(([history, strikeHistory]) => {
      let lotto = { ...validateDraws(history.draws), metadata: history.metadata };
      let strike = { ...strikeHistory, draws: validateStrikeHistory(strikeHistory.draws) };
      try {
        const saved = localStorage.getItem(OFFICIAL_RESULTS_STORAGE_KEY);
        if (saved) {
          const data = JSON.parse(saved);
          const merged = mergeOfficialResults(lotto, strike, data.results);
          lotto = { ...merged.validated, metadata: { ...lotto.metadata, officialUpdate: data.retrievedAt } };
          strike = { ...strike, draws: merged.strikeDraws, metadata: { ...strike.metadata, officialUpdate: data.retrievedAt } };
          setOfficialResults(data.results);
        }
      } catch (error) {
        setActionError(`Saved official results could not be restored: ${error.message}. Use Restore bundled history to remove them.`);
      }
      setDataset(lotto);
      setStrikeDataset(strike);
    }).catch(error => { if (error.name !== 'AbortError') setLoadError(error.message); });
    return () => controller.abort();
  }, []);

  const draws = useMemo(() => dataset ? dataset.draws.filter(draw => year === 'all' || draw.date.startsWith(year)) : [], [dataset, year]);
  const analysis = useMemo(() => draws.length ? analyze(draws) : null, [draws]);
  const latestLoaded = useMemo(() => dataset ? latestLoadedLottoDraw(dataset.draws, officialResults) : null, [dataset, officialResults]);
  const comparisonLottoDraws = useMemo(() => dataset ? attachOfficialPowerballs(dataset.draws, officialResults) : [], [dataset, officialResults]);
  const currentPowerballs = useMemo(() => officialResults.map(result => parseOfficialResult(result).currentPowerball)
    .filter(record => record && (year === 'all' || record.date.startsWith(year)))
    .sort((a, b) => a.date.localeCompare(b.date)), [officialResults, year]);
  const strikeDraws = useMemo(() => strikeDataset ? strikeDataset.draws.filter(draw => year === 'all' || draw.date.startsWith(year)) : [], [strikeDataset, year]);
  const strikeAnalysis = useMemo(() => strikeDraws.length ? analyzeStrike(strikeDraws) : null, [strikeDraws]);
  const strikeSelections = useMemo(() => {
    if (!strikeAnalysis) return null;
    try { return generateStrikeSelections(strikeAnalysis.positionCounts, strikeSelectionSeed); }
    catch (error) { return { error: error.message }; }
  }, [strikeAnalysis, strikeSelectionSeed]);
  const selectionsByStream = useMemo(() => {
    if (!analysis) return null;
    return Object.fromEntries(Object.keys(STREAMS).map(key => {
      const records = key === 'powerball' ? draws.filter(draw => draw.powerball !== null) : draws;
      const window = { records: records.length, from: records[0]?.date ?? null, to: records.at(-1)?.date ?? null };
      if (!records.length) return [key, { stream: key, window, unavailable: 'No historical 10-ball Powerball records in this window. Current official Powerballs are shown separately below.' }];
      try { return [key, { ...generateSelections(analysis.streams[key].map(number => number.count), selectionSeed, key), window }]; }
      catch (error) { return [key, { stream: key, window, error: error.message }]; }
    }));
  }, [analysis, draws, selectionSeed]);
  const selections = selectionsByStream?.[stream];
  useEffect(() => {
    if (!draws.length) return;
    setSimulation(null);
    setProgress(0);
    setSimulationError('');
    let worker;
    try {
      worker = new Worker(new URL('./simulation.worker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }) => {
        if (data.type === 'progress') setProgress(data.progress);
        if (data.type === 'complete') { setSimulation(data.result); worker.terminate(); }
        if (data.type === 'error') { setSimulationError(data.message); worker.terminate(); }
      };
      worker.onerror = event => { setSimulationError(event.message || 'The simulation worker failed. Please rerun.'); worker.terminate(); };
      worker.postMessage({ draws, iterations: config.iterations, seed: config.seed });
    } catch (error) { setSimulationError(error.message); }
    return () => worker?.terminate();
  }, [draws, config]);

  function changeStream(value) {
    setStream(value);
    setTestId(`${value}-frequency`);
  }

  async function importCSV(event) {
    const file = event.target.files?.[0];
    if (!file) return;
    setActionError('');
    try {
      if (file.size > 5_000_000) throw new Error('Please use a CSV file smaller than 5 MB.');
      const validated = parseCSV(await file.text());
      setDataset({ ...validated, metadata: { title: file.name, publisher: 'User-supplied CSV', verification: 'Structurally validated only. Source authenticity has not been independently verified.', sources: [], retrievedAt: new Date().toISOString() } });
      setYear('all');
    } catch (error) { setActionError(error.message); }
    event.target.value = '';
  }

  async function updateOfficialResults() {
    setUpdating(true);
    setActionError('');
    setUpdateMessage('');
    try {
      const fetched = await fetchOfficialUpdates(dataset, strikeDataset, officialResults);
      const merged = mergeOfficialResults(dataset, strikeDataset, fetched);
      const saved = localStorage.getItem(OFFICIAL_RESULTS_STORAGE_KEY);
      const previous = saved ? JSON.parse(saved).results : [];
      if (!Array.isArray(previous)) throw new Error('Saved official results have an invalid format.');
      const results = new Map(previous.map(result => [result.lotto.drawNumber, result]));
      for (const result of fetched) {
        const previousResult = results.get(result.lotto.drawNumber);
        if (previousResult && parseOfficialResult(previousResult).currentPowerball?.number !== parseOfficialResult(result).currentPowerball?.number) {
          throw new Error(`Official Powerball result changed for draw ${result.lotto.drawNumber}; review it before importing.`);
        }
        results.set(result.lotto.drawNumber, result);
      }
      const retrievedAt = new Date().toISOString();
      localStorage.setItem(OFFICIAL_RESULTS_STORAGE_KEY, JSON.stringify({ retrievedAt, results: [...results.values()] }));
      setSimulation(null);
      setOfficialResults([...results.values()]);
      setDataset({ ...merged.validated, metadata: { ...dataset.metadata, officialUpdate: retrievedAt } });
      setStrikeDataset({ ...strikeDataset, draws: merged.strikeDraws, metadata: { ...strikeDataset.metadata, officialUpdate: retrievedAt } });
      setYear('all');
      const currentCount = [...results.values()].filter(result => parseOfficialResult(result).currentPowerball).length;
      setUpdateMessage(`Official results updated through ${dateFormat(parseOfficialResult(fetched[0]).draw.date)}: ${merged.newLotto} new Lotto draws, ${merged.newStrike} new Strike draws, ${merged.filledPowerballs} historical Powerballs filled and ${currentCount} separate current Powerball results saved in this browser.`);
    } catch (error) {
      setActionError(`Update failed: ${error.message}`);
    } finally {
      setUpdating(false);
    }
  }

  function restoreBundledHistory() {
    try {
      localStorage.removeItem(OFFICIAL_RESULTS_STORAGE_KEY);
      location.reload();
    } catch (error) { setActionError(`Could not clear saved official results: ${error.message}`); }
  }

  function rerun(event) {
    event.preventDefault();
    if (!/^\d+$/.test(seedInput) || Number(seedInput) > 4294967295) {
      setActionError('Seed must be an integer from 0 to 4,294,967,295.');
      return;
    }
    setActionError('');
    setConfig(current => ({ iterations, seed: Number(seedInput), run: current.run + 1 }));
  }

  function exportReport() {
    if (!simulation) return;
    download('lotto-lab-analysis.json', JSON.stringify({
      exportedAt: new Date().toISOString(), source: dataset.metadata, audit: dataset.audit,
      window: { from: draws[0].date, to: draws.at(-1).date, draws: draws.length, year },
      configuration: { testVersion: TEST_VERSION, iterations: simulation.iterations, seed: simulation.seed, correction: 'Holm across all available stream tests', nullModel: 'Independent draws: 6 of 40 without replacement; bonus from remaining 34; independent Powerball 1 of 10.' },
      tests: simulation.tests.map(({ samples, ...test }) => test),
      selections,
      selectionsByStream,
      currentPowerballs,
      officialResultsSource: dataset.metadata.officialUpdate ? { url: 'https://mylotto.co.nz/lotto-results', api: 'https://pathway.mylotto.co.nz/api/results/v1/results/lotto', retrievedAt: dataset.metadata.officialUpdate } : null,
      strikeHistory: strikeDataset ? {
        source: strikeDataset.metadata,
        window: { from: strikeDraws[0]?.date ?? null, to: strikeDraws.at(-1)?.date ?? null, draws: strikeDraws.length, year },
        draws: strikeDraws,
        selections: strikeSelections,
      } : null,
      powerballWindow: { records: analysis.powerballCount, from: draws.find(draw => draw.powerball !== null)?.date ?? null, to: draws.findLast(draw => draw.powerball !== null)?.date ?? null },
      caution: 'Exploratory historical analysis, not a prediction or evidence of source authenticity. CSV imports are not saved across reloads.',
    }, null, 2), 'application/json');
  }

  if (!dataset || !analysis) return <div className="loading-screen"><FlaskConical size={36} /><h1>Lotto Lab<span>.</span></h1>{loadError ? <><p role="alert">{loadError}</p><button onClick={() => location.reload()}>Retry loading</button></> : <p>Loading historical records…</p>}</div>;

  const streamInfo = STREAMS[stream];
  const streamCount = stream === 'powerball' ? analysis.powerballCount : draws.length;
  const numbers = analysis.streams[stream];
  const tests = (simulation?.tests ?? []).filter(test => test.stream === stream);
  const selectedTest = tests.find(test => test.id === testId) ?? tests[0];
  const unusual = simulation?.tests.filter(test => test.adjustedP < 0.05) ?? [];
  const latest = draws.at(-1);
  const years = [...new Set(dataset.draws.map(draw => draw.date.slice(0, 4)))].sort().reverse();
  const audit = dataset.audit;
  const unexpectedMissingPowerball = audit.missingPowerball - audit.excludedPowerball;
  const auditWarnings = audit.missingDates.length + audit.unexpectedDates.length + unexpectedMissingPowerball;
  const excludedInWindow = draws.length - analysis.powerballCount;
  const topNumber = [...numbers].sort((a, b) => b.count - a.count)[0];
  const longestGap = Math.max(...numbers.map(n => n.currentGap));
  const separateDailyGame = tab === 'keno' || tab === 'bullseye' || tab === 'syndicate';

  return <div className="app-shell">
    <aside className={`sidebar ${mobileMenu ? 'open' : ''}`}>
      <a className="brand" href="#" onClick={event => { event.preventDefault(); setTab('overview'); }}><span className="brand-icon"><FlaskConical size={23} /></span>Lotto Lab<span className="brand-dot">.</span></a>
      <p className="sidebar-caption">A LITTLE LESS LUCK. A LITTLE MORE SCIENCE.</p>
      <div className="workspace-label">WORKSPACE</div>
      <nav aria-label="Main navigation">{TABS.map(item => <button key={item.id} className={tab === item.id ? 'nav-item active' : 'nav-item'} onClick={() => { setTab(item.id); setMobileMenu(false); }}><item.icon size={18} />{item.label}{tab === item.id && <span className="nav-dot" />}</button>)}</nav>
      <div className="sidebar-note"><Dices size={26} /><h3>Curiosity, not predictions.</h3><p>Every draw is a fresh start. Past results don’t change the odds of the next one.</p><button onClick={() => { setTab('method'); setMobileMenu(false); }}>Our approach <ArrowRight size={14} /></button></div>
      <div className="sidebar-bottom"><span className="nz-mark">NZ</span><div>Made for New Zealand<small>Independent research project</small></div></div>
    </aside>

    <div className="main-shell">
      <header className="topbar"><div className="breadcrumb"><button className="mobile-toggle icon-button" aria-label="Toggle navigation" onClick={() => setMobileMenu(!mobileMenu)}><Menu size={21} /></button><span>Workspace</span><span className="slash">/</span><strong>{TABS.find(item => item.id === tab).label}</strong></div><div className="topbar-right"><span className="research-badge"><span /> RESEARCH MODE</span><button className="icon-button help-button" aria-label="Read methodology" onClick={() => setTab('method')}><CircleHelp size={19} /></button><span className="avatar">LL</span></div></header>
      <main>
        <section className="page-heading"><div><div className="eyebrow"><span className="flag-dot" /> NEW ZEALAND LOTTO ANALYZER</div><h1>{tab === 'overview' ? 'A clearer view of chance.' : tab === 'numbers' ? 'The numbers, in context.' : tab === 'patterns' ? 'Patterns happen. Even at random.' : tab === 'strike' ? 'Strike, in draw order.' : tab === 'keno' ? 'Daily Keno, in context.' : tab === 'bullseye' ? 'Bullseye, digit by digit.' : tab === 'syndicate' ? 'Plan together.' : 'Good data. Honest questions.'}</h1><p>{tab === 'overview' ? 'Explore the history. Test the patterns. Keep randomness in perspective.' : tab === 'numbers' ? 'Frequencies and absences are observations, not a guide to the next draw.' : tab === 'patterns' ? 'Explore main-number pairs, odd / even balance, totals and consecutive runs.' : tab === 'strike' ? 'Explore official Strike history and ordered example lines. Results are not predictions.' : tab === 'keno' ? 'Explore official Keno draws and generate example numbers, independently of Lotto.' : tab === 'bullseye' ? 'Explore official Bullseye draws and generate example six-digit lines.' : tab === 'syndicate' ? 'Record a group, plan contributions and keep shared example lines together.' : 'Transparent sources, reproducible experiments, and no shortcuts to certainty.'}</p></div>{!separateDailyGame && <div className="heading-actions"><button className="button primary" disabled={updating || !strikeDataset} onClick={updateOfficialResults}><RefreshCw size={16} /> {updating ? 'Importing results…' : 'Import latest results'}</button><button className="button secondary export-button" disabled={!simulation || updating} onClick={exportReport}><ArrowDownToLine size={16} /> Export report</button></div>}</section>

        {!separateDailyGame && <><section className="filter-bar" aria-label="Analysis filters">{tab !== 'strike' && <div className="segmented" aria-label="Ball type">{Object.entries(STREAMS).map(([key, info]) => <button key={key} aria-pressed={stream === key} className={stream === key ? 'selected' : ''} onClick={() => changeStream(key)}>{info.label}</button>)}</div>}<div className="range-control"><span>DRAW HISTORY</span><label className="select-wrap"><select aria-label="Draw history period" value={year} onChange={event => setYear(event.target.value)}><option value="all">All loaded years</option>{years.map(value => <option key={value} value={value}>{value}</option>)}</select><ChevronDown size={14} /></label></div></section>
        <div className="dataset-caption"><Database size={13} />{tab === 'strike' ? <><span>{strikeDraws.length ? `${dateFormat(strikeDraws[0].date)} – ${dateFormat(strikeDraws.at(-1).date)}` : 'No official Strike results in this period'}</span><span className="caption-dot">·</span><span>{format(strikeDraws.length)} Strike results</span></> : <><span>{dateFormat(draws[0].date)} – {dateFormat(latest.date)}</span><span className="caption-dot">·</span><span>{format(draws.length)} draws in view</span></>}<button onClick={() => setTab('method')}>Source & validation <ArrowRight size={12} /></button></div></>}
        {actionError && <div className="error-banner" role="alert"><span>{actionError}</span><button className="icon-button" aria-label="Dismiss error" onClick={() => setActionError('')}><X size={17} /></button></div>}
        {(updating || updateMessage) && <div className="source-notice coverage-notice" role="status"><Info size={17} /><p>{updating ? 'Retrieving and validating official Lotto NZ results. This may take a minute for the first update.' : updateMessage}</p></div>}
        {tab !== 'strike' && !separateDailyGame && auditWarnings > 0 && <div className="warning-banner" role="status"><Info size={17} /><span>Data review needed: {audit.missingDates.length} scheduled dates missing, {audit.unexpectedDates.length} off-schedule dates, {unexpectedMissingPowerball} missing modeled-era Powerballs. Gaps count observed records, not missing draws.</span><button onClick={() => setTab('method')}>Review</button></div>}
        {tab !== 'strike' && !separateDailyGame && excludedInWindow > 0 && <div className="source-notice coverage-notice" role="status"><Info size={17} /><p>Historical Powerball coverage: {analysis.powerballCount} of {draws.length} records in this window. {excludedInWindow} blank or excluded. The 10-ball model covers 2008–2025; imported 2026 Powerballs are shown separately and are not included in its tests.</p></div>}
        {tab !== 'strike' && !separateDailyGame && streamCount === 0 && <div className="warning-banner">No historical 10-ball Powerball records in this window. Imported 2026 results are shown separately when Powerball is selected.</div>}

        {tab === 'overview' && <LatestLottoDraw result={latestLoaded} />}

        {tab !== 'method' && tab !== 'strike' && !separateDailyGame && <section className="stat-grid" aria-label="Key statistics">
          <StatCard icon={Database} label="DRAWS ANALYZED" value={format(streamCount)} detail={`${streamInfo.label} · ${streamInfo.picks} of ${streamInfo.pool}`} />
          <StatCard icon={Dices} label="SIMULATED HISTORIES" value={simulation ? format(simulation.iterations) : `${Math.round(progress * 100)}%`} detail={simulation ? 'Same draw count. Fair-draw model.' : 'Running in a background worker…'} />
          <StatCard icon={GitCompareArrows} label="RANDOMNESS CHECK" value={!simulation ? 'Testing…' : unusual.length ? `${unusual.length} flagged` : 'Within expectations'} detail={!simulation ? 'Comparing the full test family' : 'All streams · Holm-adjusted α = 0.05'} compact status={Boolean(simulation && !unusual.length)} />
          <StatCard icon={ShieldCheck} label="RECORD CHECKS" value={auditWarnings ? 'Review needed' : 'Structure checked'} detail="Mixed sources · see methodology" compact />
        </section>}

        {(tab === 'overview') && <>
          <section className="experiment-card"><div className="experiment-copy"><span className="pill"><Sparkles size={13} /> THE IMPORTANT QUESTION</span><h2>Is it a pattern.<br />Or just probability?</h2><p>A number can appear often by chance. We compare this history with thousands of equally long, randomly generated histories to see what really stands out.</p><a href="#random-comparison">Put the patterns to the test <ArrowRight size={15} /></a></div><div className="experiment-art" aria-hidden="true"><div className="orbit orbit-one" /><div className="orbit orbit-two" /><span className="art-dot dot-one" /><span className="art-dot dot-two" /><div className="art-ball ball-one">07</div><div className="art-ball ball-two">23</div><div className="art-ball ball-three">36</div><span className="art-label"><Dices size={14} /> A fair comparison.</span></div></section>
          <RandomComparison {...{ simulation, simulationError, progress, selectedTest, tests, setTestId, iterations, setIterations, seedInput, setSeedInput, rerun }} />
          <SelectionPanel selections={selections} stream={stream} onRegenerate={() => setSelectionSeed(seed => (seed + 1) >>> 0)} />
          <DrawComparison key={stream} game={stream} selections={selections} draws={comparisonLottoDraws} trainingThrough={selections?.window?.to} />
          {stream === 'powerball' && <CurrentPowerballPanel records={currentPowerballs} />}
          <section className="panel frequency-panel"><PanelHeading icon={BarChart3} title="Every number has a story" subtitle={`${streamInfo.label} · observed frequency against the fair-draw model`} action={<button className="text-button" onClick={() => setTab('numbers')}>Explore numbers <ArrowRight size={14} /></button>} /><ChartLegend /><FrequencyChart numbers={numbers} envelope={simulation?.envelopes[stream]} expected={streamCount * streamInfo.picks / streamInfo.pool} /><p className="chart-footnote">The grey intervals are pointwise 95% simulation bands, not simultaneous limits. Some bars can fall outside by chance; use the global tests above.</p></section>
          <section className="panel insight-panel"><div className="insight-icon"><Info size={21} /></div><div><h3>“Due” isn’t a probability.</h3><p>Even after a long absence, each main number still has a 6 in 40 chance of appearing in the next fair draw.</p><button className="text-button" onClick={() => setTab('method')}>Understand the model <ArrowRight size={13} /></button></div></section>
        </>}

        {tab === 'numbers' && <>
          <SelectionPanel selections={selections} stream={stream} onRegenerate={() => setSelectionSeed(seed => (seed + 1) >>> 0)} />
          <DrawComparison key={stream} game={stream} selections={selections} draws={comparisonLottoDraws} trainingThrough={selections?.window?.to} />
          {stream === 'powerball' && <CurrentPowerballPanel records={currentPowerballs} />}
          <section className="panel"><PanelHeading icon={BarChart3} title="Number frequencies" subtitle={`${streamInfo.label} · expected appearances per number: ${format(streamCount * streamInfo.picks / streamInfo.pool)}`} /><ChartLegend /><FrequencyChart numbers={numbers} envelope={simulation?.envelopes[stream]} expected={streamCount * streamInfo.picks / streamInfo.pool} /><p className="chart-footnote">Pointwise bands are descriptive. A bar outside a band is not itself a corrected statistical finding.</p></section>
          {streamCount > 0 && <div className="mini-insights"><span>Most frequent: <strong>{topNumber.number} · {topNumber.count} appearances</strong></span><span>Longest current absence: <strong>{longestGap} observed draws</strong></span><span>No number is “due”.</span></div>}
          <section className="panel"><PanelHeading icon={Hash} title="Frequencies & gaps" subtitle="Gap = observed draws without the number. Mean uses completed intervals only; current gaps are censored." /><div className="table-scroll"><table><thead><tr><th>Number</th><th>Appearances</th><th>% of draws</th><th>Current gap</th><th>Mean completed gap</th></tr></thead><tbody>{numbers.map(n => <tr key={n.number}><td><Ball number={n.number} small /></td><td>{n.count}</td><td>{streamCount ? (n.count / streamCount * 100).toFixed(1) : '—'}%</td><td>{n.currentGap} draws</td><td>{n.meanGap === null ? 'Not enough appearances' : `${format(n.meanGap)} draws`}</td></tr>)}</tbody></table></div></section>
          <RandomComparison {...{ simulation, simulationError, progress, selectedTest, tests, setTestId, iterations, setIterations, seedInput, setSeedInput, rerun }} />
        </>}

        {tab === 'patterns' && <>
          {stream !== 'main' && <div className="warning-banner"><Info size={17} />Pairs and six-number draw patterns always use main numbers only. Bonus and Powerball are not pooled.</div>}
          <div className="bottom-grid patterns-grid"><section className="panel"><PanelHeading icon={Layers} title="Pairs that appeared together" subtitle="Top 10 of 780 main-number pairs · exploratory ranking" /><table><thead><tr><th>Pair</th><th>Count</th><th>Expected</th></tr></thead><tbody>{analysis.pairs.slice(0, 10).map(pair => <tr key={`${pair.a}-${pair.b}`}><td><div className="pair-balls"><Ball number={pair.a} small /><Ball number={pair.b} small /></div></td><td>{pair.count}</td><td className="muted">{format(draws.length * 6 * 5 / (40 * 39))}</td></tr>)}</tbody></table><p className="chart-footnote">The pair test compares the maximum across all pairs in every simulated history, accounting for the search across 780 pairs.</p></section>
            <section className="panel"><PanelHeading icon={BarChart3} title="Odd / even balance" subtitle="Main numbers · all seven possible compositions" /><div className="odd-bars">{analysis.odds.map((count, odd) => <div className="odd-row" key={odd}><span>{odd} odd / {6 - odd} even</span><div><div style={{ width: `${count / Math.max(...analysis.odds, 1) * 100}%` }} /></div><strong>{count}</strong><small>exp. {format(draws.length * ODD_PROBABILITIES[odd])}</small></div>)}</div><div className="pattern-summary"><div><span>Average total</span><strong>{format(analysis.meanTotal)}</strong><small>Fair-model mean: 123</small></div><div><span>Consecutive draws</span><strong>{analysis.consecutive}</strong><small>Expected: {format(draws.length * CONSECUTIVE_PROBABILITY)}</small></div></div><p className="chart-footnote">A consecutive draw has at least one adjacent pair, e.g. 12–13. Sorted numbers are used, not draw order.</p></section></div>
          <RandomComparison {...{ simulation, simulationError, progress, selectedTest, tests, setTestId, iterations, setIterations, seedInput, setSeedInput, rerun }} />
        </>}

        {tab === 'strike' && <StrikeDashboard
          dataset={strikeDataset}
          records={strikeDraws}
          analysis={strikeAnalysis}
          selections={strikeSelections}
          loadError=""
          year={year}
          onRegenerate={() => setStrikeSelectionSeed(seed => (seed + 1) >>> 0)}
        />}
        {tab === 'keno' && <KenoDashboard picks={kenoPicks} setPicks={setKenoPicks} />}
        {tab === 'bullseye' && <BullseyeDashboard />}
        {tab === 'syndicate' && <SyndicateDashboard />}

        {tab === 'method' && <>
          <section className="panel">
            <PanelHeading icon={Database} title="A traceable history, not a perfect one" subtitle={dataset.metadata.title} />
            <div className="source-notice"><Info size={19} /><div><strong>{dataset.metadata.publisher}</strong><p>{dataset.metadata.verification}</p><p>Original dataset retrieved: {new Date(dataset.metadata.retrievedAt).toLocaleString('en-NZ')}. Loaded coverage: {dataset.draws[0].date} to {dataset.draws.at(-1).date}. No automatic updates.</p>{dataset.metadata.officialUpdate && <p>Official results last imported: {new Date(dataset.metadata.officialUpdate).toLocaleString('en-NZ')}. Older records retain their original source.</p>}<p>The bundled 2026 archive has no Powerballs; imported official 2026 Powerballs are displayed separately from the historical 10-ball model.</p></div></div>
            <div className="audit-grid">{[['Valid records', dataset.draws.length], ['Duplicate dates', audit.duplicates], ['Invalid records accepted', audit.invalid], ['Scheduled dates missing', audit.missingDates.length], ['Off-schedule dates', audit.unexpectedDates.length], ['Missing modeled-era Powerballs', unexpectedMissingPowerball], ['Powerballs outside modeled era (excluded)', audit.excludedPowerball]].map(([label, count]) => <div key={label}><span>{label}</span><strong>{format(count)}</strong></div>)}</div>
            {Boolean(audit.missingDates.length) && <details><summary>Review missing scheduled dates</summary><p className="date-list">{audit.missingDates.join(', ')}</p></details>}
            {Boolean(audit.unexpectedDates.length) && <details><summary>Review off-schedule dates</summary><p>{audit.unexpectedDates.join(', ')}</p></details>}
            <details><summary>Source URLs & integrity hashes</summary><ul className="sources">{dataset.metadata.sources.map(source => <li key={source.url}><a href={source.url} target="_blank" rel="noreferrer">{source.url}</a><span>{source.records} records · HTML SHA-256: <code>{source.htmlSha256}</code></span></li>)}</ul>{dataset.metadata.recordsSha256 && <p className="hash-text">Original dataset record SHA-256 (before updates): <code>{dataset.metadata.recordsSha256}</code></p>}<p>Hashes make a retrieved version traceable; they do not prove authenticity. Official updates come from <a href="https://mylotto.co.nz/lotto-results" target="_blank" rel="noreferrer">Lotto NZ</a>. Schedule checks cover only the first through last loaded dates, not omitted years outside the window.</p></details>
          </section>
          {strikeDataset && <section className="panel">
            <PanelHeading icon={Dices} title="Official Lotto Strike history" subtitle={strikeDataset.metadata.title} />
            <div className="source-notice"><Info size={19} /><div><strong>{strikeDataset.metadata.publisher}</strong><p>{strikeDataset.metadata.verification}</p><p>Original snapshot retrieved: {new Date(strikeDataset.metadata.retrievedAt).toLocaleString('en-NZ')}. Loaded coverage: {strikeDataset.draws[0].date} to {strikeDataset.draws.at(-1).date} ({strikeDataset.draws.length} draws).</p>{strikeDataset.metadata.officialUpdate && <p>Official results last imported: {new Date(strikeDataset.metadata.officialUpdate).toLocaleString('en-NZ')}.</p>}<p>Strike history is a separate dataset and is not inferred from the third-party Lotto archive.</p></div></div>
            <details><summary>Official source & integrity hash</summary><ul className="sources">{strikeDataset.metadata.sources.map(source => <li key={source.api}><a href={source.url} target="_blank" rel="noreferrer">{source.url}</a><span>{source.retrievedRecords} records retrieved · API: <code>{source.api}</code></span></li>)}</ul><p className="hash-text">Original Strike snapshot SHA-256 (before updates): <code>{strikeDataset.metadata.recordsSha256}</code></p><p>The official API currently exposes a limited recent-results window. Older dates are not filled from unofficial sources.</p></details>
          </section>}
          <section className="panel">
            <PanelHeading icon={Upload} title="Bring your own verified records" subtitle="Import replaces the current dataset for this browser session; it does not overwrite the bundled history." />
            <p className="body-copy">CSV columns: <code>date,n1,n2,n3,n4,n5,n6,bonus,powerball</code>. Use ISO dates, six unique main integers 1–40, a distinct bonus 1–40, and Powerball 1–10 (or leave it blank). Invalid or duplicate rows reject the entire import.</p>
            <p className="chart-footnote">CSV import and export cover Lotto, bonus and historical 10-ball Powerball only. Current official Powerballs and Strike are separate, unchanged by CSV imports, and included in the JSON report.</p>
            <div className="warning-banner"><Info size={17} /><span>Powerball analysis is limited to the 10-ball years 2008–2025. Other rule eras require a different model. For other dates, leave Powerball blank to analyze main and bonus balls only.</span></div>
            <div className="button-row">
              <button className="button primary" disabled={updating} onClick={() => fileInput.current.click()}><Upload size={15} /> Import CSV</button>
              <a className="button secondary" href={`${import.meta.env.BASE_URL}import-template.csv`} download><ArrowDownToLine size={15} /> CSV template</a>
              <button className="button secondary" onClick={() => download('nz-lotto-draws.csv', toCSV(dataset.draws), 'text/csv')}>Export loaded draws</button>
              <button className="text-button" disabled={updating} onClick={restoreBundledHistory}>Restore bundled history</button>
            </div>
            <input hidden ref={fileInput} aria-label="Upload draw CSV" type="file" accept=".csv,text/csv" onChange={importCSV} />
            <p className="chart-footnote">CSV import and analysis run locally; the official update button contacts Lotto NZ through the app server. CSV imports are not saved on reload. Main and bonus streams require a record for every included draw; missing historical Powerballs are analyzed as a separate shorter sequence.</p>
          </section>
          <section className="panel methodology"><PanelHeading icon={FlaskConical} title="The experiment, in plain English" subtitle={`Fixed software test suite ${TEST_VERSION} · historical exploration, not a formally preregistered study`} /><div className="method-steps"><MethodStep n="01" title="Start with a fair-draw model">Each independent draw selects six distinct numbers from 1–40 without replacement, then a bonus from the remaining 34. Powerball is independently uniform on 1–10. All simulations match the filtered number of records and the Powerball missingness mask.</MethodStep><MethodStep n="02" title="Run the same tests on every history">The fixed suite has six main-number tests, two bonus tests, and two Powerball tests when available. It covers frequency spread, the longest observed absence, the most frequent pair, odd / even composition, average total and consecutive draws. Stream and year changes are exploratory, not additional pre-registered evidence.</MethodStep><MethodStep n="03" title="Count how often randomness looks as extreme">For each statistic, p = (1 + simulated statistics ≥ observed) / (simulations + 1). Statistics are discrepancy measures, so larger always means more unusual. Ties are included. Monte Carlo results have sampling uncertainty; 5,000 simulations give minimum raw p ≈ 0.0002. At p = 0.05 the approximate Monte Carlo standard error is 0.0031.</MethodStep><MethodStep n="04" title="Account for looking in multiple places">Holm correction controls the family-wise error rate across all available tests in all ball streams within this one window. We flag adjusted p &lt; 0.05. It does not account for trying many time windows, new tests, or repeatedly choosing seeds. The maximum-pair and maximum-gap tests already search all pairs or balls inside each simulated history.</MethodStep><MethodStep n="05" title="Don’t mistake a result for a prediction">A low p-value means a statistic is unusual under this model, not that a game is unfair, a source is correct, or a future number can be predicted. Check source errors first. A high p-value does not prove randomness. If a prediction rule is later developed, freeze the rule, training cutoff and number of lines before testing on genuinely later unseen draws; compare random selections with exactly the same number of lines. This dashboard does not claim or backtest a prediction strategy.</MethodStep></div><details><summary>View the fixed test definitions</summary><ul className="test-definitions">{TESTS.map(test => <li key={test.id}><strong>{test.label}</strong><span>{test.detail}</span></li>)}</ul></details><p className="body-copy">Background reading: <a href="https://arxiv.org/abs/0806.4595" target="_blank" rel="noreferrer">the statistical lottery analysis paper you referenced</a>. Our particular suite and implementation are documented here; we do not claim that paper validates this dataset or software.</p></section>
        </>}
        <footer><span><FlaskConical size={14} /> Lotto Lab <span className="footer-divider">/</span> An experiment in perspective.</span><span>Not affiliated with Lotto NZ. No predictions. No betting advice.</span></footer>
      </main>
    </div>
  </div>;
}

function LatestLottoDraw({ result }) {
  const { draw, drawNumber, powerball } = result;
  return <section className="panel latest-draw-panel" aria-labelledby="latest-lotto-heading">
    <div className="panel-heading"><div><h2 id="latest-lotto-heading"><Hash size={18} />Latest loaded Lotto draw</h2><p>{drawNumber !== null ? `Draw ${drawNumber} · ` : ''}{dateFormat(draw.date)} · independent of the history filter</p></div></div>
    <div className="latest-balls" aria-label={`Lotto numbers ${draw.main.join(', ')}; bonus ${draw.bonus}; Powerball ${powerball ?? 'unavailable'}`}>
      {draw.main.map(number => <Ball key={number} number={number} />)}
      <div className="special-ball"><Ball number={draw.bonus} /><small>BONUS</small></div>
      <div className="special-ball power">{powerball === null ? <span className="ball">—</span> : <Ball number={powerball} />}<small>POWERBALL</small></div>
    </div>
    <p className="chart-footnote">{powerball === null ? 'Powerball is unavailable for this draw in the loaded data. Use Import latest results to retrieve available official results.' : 'Powerball is shown with its matching draw; current-era results remain separate from the historical 10-ball analysis.'} The display is not a live feed; use Import latest results to update it.</p>
  </section>;
}

function CurrentPowerballPanel({ records }) {
  const counts = new Map();
  for (const record of records) counts.set(record.number, (counts.get(record.number) ?? 0) + 1);
  return <section className="panel">
    <PanelHeading icon={Dices} title="Current official Powerball results" subtitle="Separate from the 2008–2025 10-ball model" />
    <p className="body-copy">Official 2026 Powerballs are displayed separately: the current selection range is 1–14, and the changeover date has not been verified. These records are not included in the historical Powerball simulations or illustrations.</p>
    {!records.length ? <p className="body-copy" role="status">No current official Powerball results in this period. Use Import latest results to retrieve available records.</p> : <>
      <p className="chart-footnote">{format(records.length)} results · {dateFormat(records[0].date)} – {dateFormat(records.at(-1).date)}. Counts are descriptive only, with no assumed odds or simulation.</p>
      <div className="table-scroll"><table><thead><tr><th>Number</th><th>Appearances</th></tr></thead><tbody>{[...counts].sort((a, b) => a[0] - b[0]).map(([number, count]) => <tr key={number}><td><Ball number={number} small /></td><td>{count}</td></tr>)}</tbody></table></div>
      <details><summary>View current Powerball draw history</summary><div className="table-scroll"><table><thead><tr><th>Draw</th><th>Date</th><th>Powerball</th></tr></thead><tbody>{[...records].reverse().map(record => <tr key={record.drawNumber}><td>{record.drawNumber}</td><td>{dateFormat(record.date)}</td><td><Ball number={record.number} small /></td></tr>)}</tbody></table></div></details>
    </>}
  </section>;
}

function useDailyHistory(game, storageKey, validateHistory, fetchUpdates) {
  const [history, setHistory] = useState([]);
  const [retrievedAt, setRetrievedAt] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const data = JSON.parse(saved);
        const draws = validateHistory(data.draws);
        if (typeof data.retrievedAt !== 'string' || !Number.isFinite(Date.parse(data.retrievedAt))) throw new Error('Invalid retrieval time.');
        setHistory(draws);
        setRetrievedAt(data.retrievedAt);
      }
    } catch (error) {
      setError(`Saved ${game} history could not be restored: ${error.message}. Clear ${game} history or import a fresh recent window.`);
    }
  }, [game, storageKey, validateHistory]);

  async function update() {
    setLoading(true);
    setError('');
    try {
      const draws = await fetchUpdates(history);
      const timestamp = new Date().toISOString();
      localStorage.setItem(storageKey, JSON.stringify({ retrievedAt: timestamp, draws }));
      setHistory(draws);
      setRetrievedAt(timestamp);
    } catch (error) {
      setError(`${game} update failed: ${error.message}`);
    } finally {
      setLoading(false);
    }
  }

  function clearHistory() {
    try {
      localStorage.removeItem(storageKey);
      setHistory([]);
      setRetrievedAt(null);
      setError('');
    } catch (error) { setError(`Could not clear ${game} history: ${error.message}`); }
  }

  return { history, retrievedAt, loading, error, update, clearHistory };
}

function KenoDashboard({ picks, setPicks }) {
  const { history, retrievedAt, loading, error, update, clearHistory } = useDailyHistory('Keno', KENO_STORAGE_KEY, validateKenoHistory, fetchKenoUpdates);
  const [seed, setSeed] = useState(20261118);
  const analysis = useMemo(() => analyzeKeno(history), [history]);
  const selections = useMemo(() => generateSelections(analysis.map(item => item.count), seed, 'keno', { picks }), [analysis, seed, picks]);
  const probabilities = useMemo(() => kenoMatchProbabilities(picks), [picks]);
  const missing = missingKenoDraws(history);
  const latest = history.at(-1);
  const lines = items => <ol className="selection-lines">{items.map((line, index) => <li key={line.join(',')}><span className="line-label">Line {String(index + 1).padStart(2, '0')}</span><div className="keno-balls">{line.map(number => <Ball key={number} number={number} />)}</div></li>)}</ol>;

  return <>
    <section className="panel">
      <PanelHeading icon={Database} title="Official Daily Keno results" subtitle="Separate from Lotto and Strike · multiple draws can occur on the same day" action={<button className="button primary" disabled={loading} onClick={update}><RefreshCw size={15} />{loading ? 'Importing Keno…' : 'Import Keno results'}</button>} />
      {error && <div className="error-banner" role="alert">{error}</div>}
      {loading && <p className="body-copy" role="status">Retrieving and validating official Keno draws…</p>}
      {!latest ? <p className="body-copy">Import the latest available official results to see numbers and analysis. You can generate random example lines below without importing.</p> : <>
        <p className="body-copy">{format(history.length)} loaded draws · {dateFormat(history[0].date)} {history[0].time} – {dateFormat(latest.date)} {latest.time} (NZ time) · last imported {new Date(retrievedAt).toLocaleString('en-NZ')}.</p>
        {missing > 0 && <div className="warning-banner" role="status"><Info size={17} />{format(missing)} draw numbers are missing within this history. Gaps below count loaded records only, not elapsed draws.</div>}
        <h3>Latest loaded draw {latest.drawNumber} · {dateFormat(latest.date)} {latest.time}</h3>
        <div className="keno-balls keno-latest" aria-label={`Keno winning numbers: ${latest.numbers.join(', ')}`}>{latest.numbers.map(number => <Ball key={number} number={number} />)}</div>
        <p className="chart-footnote">Not a live feed. Import again for newer results. The first import retrieves up to 40 recent draws; if more than 39 draws have passed since an update, intervening draws may be missing.</p>
        <div className="button-row"><button className="button secondary" onClick={() => download('daily-keno-history.json', JSON.stringify({ source: 'https://pathway.mylotto.co.nz/api/results/v1/results/keno', retrievedAt, draws: history, analysis, picks, probabilities, selections }, null, 2), 'application/json')}><ArrowDownToLine size={15} /> Export Keno report</button><button className="text-button" disabled={loading} onClick={clearHistory}>Clear Keno history</button></div>
      </>}
      {!latest && error && <button className="text-button" disabled={loading} onClick={clearHistory}>Clear Keno history</button>}
    </section>
    <section className="panel selection-panel">
      <PanelHeading icon={Dices} title="Keno number generator · experimental" subtitle={`10 example lines · ${picks} distinct numbers from 1–80`} action={<button className="button secondary" onClick={() => setSeed(value => (value + 1) >>> 0)}><RefreshCw size={14} /> New illustrations</button>} />
      <div className="warning-banner"><Info size={17} /><span>Not predictions or recommendations. Previous results do not improve the odds of a future fair draw.</span></div>
      <div className="comparison-controls"><label>Numbers per line <select aria-label="Keno numbers per line" value={picks} onChange={event => setPicks(Number(event.target.value))}><option value={10}>10 numbers</option><option value={5}>5 numbers</option></select></label></div>
      <p className="body-copy">{history.length ? 'These lines weight each number by its appearances in the loaded Keno draws + 1, without replacement.' : 'No Keno history is loaded, so all numbers have equal weight.'} This is not a tested strategy. Seed: {seed}.</p>
      {lines(selections.frequencyLines)}
      <details className="random-reference"><summary>Show 10 uniform-random reference lines</summary>{lines(selections.randomLines)}<p className="chart-footnote">For context only, not a performance comparison.</p></details>
    </section>
    <section className="panel">
      <PanelHeading icon={BarChart3} title={`${picks}-number Keno match probabilities`} subtitle="Fair-draw probabilities per line · not prize odds" />
      <p className="body-copy">Calculated exactly and displayed rounded. Assumes 20 distinct numbers are drawn uniformly from 1–80. These chances apply to any fixed line, regardless of how its numbers were chosen; prizes and multipliers are not calculated.</p>
      <div className="table-scroll"><table><thead><tr><th>Exact matches</th><th>Chance per draw</th></tr></thead><tbody>{probabilities.map(({ matches, probability }) => <tr key={matches}><td>{matches} of {picks}</td><td>{new Intl.NumberFormat('en-NZ', { maximumFractionDigits: 6 }).format(probability * 100)}%</td></tr>)}</tbody></table></div>
    </section>
    <DrawComparison game="keno" selections={selections} draws={history} trainingThrough={latest?.date} />
    {latest && <>
      <section className="panel">
        <PanelHeading icon={BarChart3} title="Keno frequencies & gaps" subtitle={`All ${format(history.length)} loaded draws · expected appearances per number in a fair draw: ${format(history.length / 4)}`} />
        <p className="body-copy">Descriptive counts only; these are not part of the Lotto simulation tests. Current gaps count consecutive loaded draws since the last appearance, and may undercount missing draws.</p>
        <div className="table-scroll"><table><thead><tr><th>Number</th><th>Appearances</th><th>% of loaded draws</th><th>Current gap</th></tr></thead><tbody>{analysis.map(item => <tr key={item.number}><td><Ball number={item.number} small /></td><td>{item.count}</td><td>{(item.count / history.length * 100).toFixed(1)}%</td><td>{item.currentGap} loaded draws</td></tr>)}</tbody></table></div>
      </section>
      <section className="panel">
        <PanelHeading icon={Hash} title="Loaded Keno draws" subtitle="Newest first · times are local to New Zealand" />
        <div className="table-scroll"><table><thead><tr><th>Draw</th><th>Date and time</th><th>Winning numbers</th></tr></thead><tbody>{[...history].reverse().map(draw => <tr key={draw.drawNumber}><td>{draw.drawNumber}</td><td>{dateFormat(draw.date)} {draw.time}</td><td><div className="keno-balls">{draw.numbers.map(number => <Ball key={number} number={number} small />)}</div></td></tr>)}</tbody></table></div>
      </section>
    </>}
  </>;
}

function BullseyeDashboard() {
  const { history, retrievedAt, loading, error, update, clearHistory } = useDailyHistory('Bullseye', BULLSEYE_STORAGE_KEY, validateBullseyeHistory, fetchBullseyeUpdates);
  const [seed, setSeed] = useState(20261118);
  const analysis = useMemo(() => analyzeBullseye(history), [history]);
  const selections = useMemo(() => {
    try { return generateBullseyeSelections(analysis.map(row => row.map(item => item.count)), seed); }
    catch (error) { return { error: error.message }; }
  }, [analysis, seed]);
  const missing = missingBullseyeDraws(history);
  const latest = history.at(-1);
  const digits = number => <span className="keno-balls" aria-label={number.split('').join(' ')}>{[...number].map((digit, position) => <span className="ball" key={position}>{digit}</span>)}</span>;
  const lines = items => <ol className="selection-lines">{items.map((number, index) => <li key={number}><span className="line-label">Line {String(index + 1).padStart(2, '0')}</span><div>{digits(number)}</div></li>)}</ol>;

  return <>
    <section className="panel">
      <PanelHeading icon={Database} title="Official Bullseye results" subtitle="Separate from Lotto, Strike and Keno" action={<button className="button primary" disabled={loading} onClick={update}><RefreshCw size={15} />{loading ? 'Importing Bullseye…' : 'Import Bullseye results'}</button>} />
      {error && <div className="error-banner" role="alert">{error}</div>}
      {loading && <p className="body-copy" role="status">Retrieving and validating official Bullseye draws…</p>}
      {!latest ? <p className="body-copy">Import the latest available official results to see numbers and analysis. You can generate random example lines below without importing.</p> : <>
        <p className="body-copy">{format(history.length)} loaded draws · {dateFormat(history[0].date)} {history[0].time} – {dateFormat(latest.date)} {latest.time} (NZ time) · last imported {new Date(retrievedAt).toLocaleString('en-NZ')}.</p>
        {missing > 0 && <div className="warning-banner" role="status"><Info size={17} />{format(missing)} draw numbers are missing within this history. Gaps below count loaded records only, not elapsed draws.</div>}
        <h3>Latest loaded draw {latest.drawNumber} · {dateFormat(latest.date)} {latest.time}</h3>
        <div className="keno-latest">{digits(latest.number)}</div>
        <p className="chart-footnote">Not a live feed. Import again for newer results. The first import retrieves up to 40 recent draws; if more than 39 draws have passed since an update, intervening draws may be missing.</p>
        <div className="button-row"><button className="button secondary" onClick={() => download('bullseye-history.json', JSON.stringify({ source: 'https://pathway.mylotto.co.nz/api/results/v1/results/bullseye', retrievedAt, draws: history, analysis, selections }, null, 2), 'application/json')}><ArrowDownToLine size={15} /> Export Bullseye report</button><button className="text-button" disabled={loading} onClick={clearHistory}>Clear Bullseye history</button></div>
      </>}
      {!latest && error && <button className="text-button" disabled={loading} onClick={clearHistory}>Clear Bullseye history</button>}
    </section>
    <section className="panel selection-panel">
      <PanelHeading icon={Dices} title="Bullseye number generator · experimental" subtitle="10 example lines · six ordered digits, including leading zeroes" action={<button className="button secondary" disabled={Boolean(selections.error)} onClick={() => setSeed(value => (value + 1) >>> 0)}><RefreshCw size={14} /> New illustrations</button>} />
      <div className="warning-banner"><Info size={17} /><span>Not predictions or recommendations. Previous results do not improve the odds of a future fair draw.</span></div>
      <p className="body-copy">{history.length ? 'Each digit is weighted by its appearances in that position in the loaded Bullseye draws + 1.' : 'No Bullseye history is loaded, so all digits have equal weight.'} Digits may repeat, including zero in the first position. This is not a tested strategy. Seed: {seed}.</p>
      {selections.error ? <div className="error-banner" role="alert">{selections.error}</div> : <>
        {lines(selections.frequencyLines)}
        <details className="random-reference"><summary>Show 10 uniform-random reference lines</summary>{lines(selections.randomLines)}<p className="chart-footnote">For context only, not a performance comparison.</p></details>
      </>}
    </section>
    <DrawComparison game="bullseye" selections={selections} draws={history} trainingThrough={latest?.date} />
    {latest && <>
      <section className="panel">
        <PanelHeading icon={BarChart3} title="Bullseye digit frequencies & gaps" subtitle={`All ${format(history.length)} loaded draws · expected appearances per digit per position in a fair draw: ${format(history.length / 10)}`} />
        <p className="body-copy">Each cell shows appearances and the current gap in loaded draws for that digit and position. Gaps may undercount missing draws. These descriptive counts are separate from the Lotto simulation tests.</p>
        <div className="table-scroll"><table><thead><tr><th>Digit</th>{analysis.map((_, position) => <th key={position}>Position {position + 1}</th>)}</tr></thead><tbody>{Array.from({ length: 10 }, (_, digit) => <tr key={digit}><td>{digit}</td>{analysis.map((row, position) => <td key={position}>{row[digit].count} · gap {row[digit].currentGap}</td>)}</tr>)}</tbody></table></div>
      </section>
      <section className="panel">
        <PanelHeading icon={Hash} title="Loaded Bullseye draws" subtitle="Newest first · times are local to New Zealand" />
        <div className="table-scroll"><table><thead><tr><th>Draw</th><th>Date and time</th><th>Winning number</th></tr></thead><tbody>{[...history].reverse().map(draw => <tr key={draw.drawNumber}><td>{draw.drawNumber}</td><td>{dateFormat(draw.date)} {draw.time}</td><td>{draw.number}</td></tr>)}</tbody></table></div>
      </section>
    </>}
  </>;
}

function StrikeDashboard({ dataset, records, analysis, selections, loadError, year, onRegenerate }) {
  if (loadError) return <section className="panel"><PanelHeading icon={Dices} title="Official Strike history unavailable" subtitle="Historical results were not loaded." /><div className="error-banner" role="alert">{loadError}</div></section>;
  if (!dataset) return <section className="panel" role="status"><PanelHeading icon={Dices} title="Loading official Strike history" subtitle="Validating the bundled results from Lotto NZ." /></section>;
  if (!records.length) return <><section className="panel">
    <PanelHeading icon={Dices} title={`No official Strike results for ${year}`} subtitle="This selected year is outside the bundled official-history coverage." />
    <div className="source-notice"><Info size={19} /><div><strong>Available official coverage: {dateFormat(dataset.draws[0].date)} – {dateFormat(dataset.draws.at(-1).date)}</strong><p>The official results API did not provide earlier Strike results for this snapshot. No numbers have been inferred from Lotto main results or sourced from third-party archives.</p></div></div>
  </section><DrawComparison game="strike" selections={null} draws={dataset.draws} /></>;
  if (!analysis) return <section className="panel"><div className="error-banner" role="alert">Strike results are present but could not be analyzed.</div></section>;

  const latest = records.at(-1);
  const leaders = analysis.positionCounts.map(counts => counts
    .map((count, index) => ({ number: index + 1, count }))
    .sort((a, b) => b.count - a.count || a.number - b.number)
    .slice(0, 3));
  const renderLines = lines => <ol className="selection-lines strike-lines">{lines.map((line, index) => <li key={line.join(',')}><span className="line-label">Line {String(index + 1).padStart(2, '0')}</span><div className="strike-sequence">{line.map((number, position) => <React.Fragment key={position}><span className="strike-pick"><span className="strike-position">{position + 1}</span><Ball number={number} /></span>{position < line.length - 1 && <span className="strike-arrow" aria-hidden="true">→</span>}</React.Fragment>)}</div></li>)}</ol>;

  return <>
    <section className="source-notice strike-source-notice"><Info size={19} /><div><strong>Official Lotto NZ Strike results</strong><p>Selected window: {dateFormat(records[0].date)} – {dateFormat(latest.date)} · {format(records.length)} draws. Loaded official coverage: {dateFormat(dataset.draws[0].date)} – {dateFormat(dataset.draws.at(-1).date)}.</p><p>{dataset.metadata.verification} Older history is not available from this official API snapshot; no results are inferred.</p></div></section>
    <section className="panel">
      <PanelHeading icon={Dices} title="Latest Strike result in this window" subtitle={`Draw ${latest.drawNumber} · ${dateFormat(latest.date)} · numbers shown in draw order`} />
      <div className="strike-latest-sequence" aria-label={`Strike winning numbers in order: ${latest.numbers.join(', ')}`}>{latest.numbers.map((number, index) => <React.Fragment key={index}><span className="strike-pick"><span className="strike-position">{index + 1}</span><Ball number={number} /></span>{index < latest.numbers.length - 1 && <span className="strike-arrow" aria-hidden="true">→</span>}</React.Fragment>)}</div>
      <p className="chart-footnote">The Strike result is a four-number ordered sequence, not a sorted Lotto line.</p>
    </section>
    <section className="panel">
      <PanelHeading icon={BarChart3} title="Strike number frequencies" subtitle={`All four ordered positions · ${format(records.length)} official draws`} />
      <FrequencyChart numbers={analysis.numbers} expected={records.length * 4 / 40} />
      <p className="chart-footnote">Expected appearances per number under a fair draw: {format(records.length * 4 / 40)}. The chart combines positions; the example-line generator below uses each position’s own history.</p>
      <div className="strike-position-grid">{leaders.map((numbers, index) => <div key={index}><span>POSITION {index + 1}</span><strong>{numbers[0].number.toString().padStart(2, '0')}</strong><small>{numbers[0].count} appearances · next: {numbers[1].number.toString().padStart(2, '0')}, {numbers[2].number.toString().padStart(2, '0')}</small></div>)}</div>
    </section>
    <section className="panel selection-panel">
      <PanelHeading icon={Dices} title="Possible Strike lines · experimental" subtitle="10 ordered illustrations · position-specific historical frequencies" action={<button className="button secondary" disabled={!selections || Boolean(selections.error)} onClick={onRegenerate}><RefreshCw size={14} /> New illustrations</button>} />
      <div className="warning-banner"><Info size={17} /><span>Not predictions. Every exact four-number ordered line has the same 1 in {format(STRIKE_ODDS)} chance in a fair draw. Historical frequencies do not improve those odds.</span></div>
      {selections?.error ? <div className="error-banner" role="alert">{selections.error}</div> : selections ? <>
        <p className="body-copy">Frequency illustrations use only the selected window: <strong>{dateFormat(records[0].date)} – {dateFormat(latest.date)}</strong> ({format(records.length)} draws). Each of the four positions is weighted by its own observed appearances + 1. Numbers cannot repeat within a line; order is preserved.</p>
        {renderLines(selections.frequencyLines)}
        <details className="random-reference"><summary>Show {selections.lineCount} uniform-random reference lines</summary>{renderLines(selections.randomLines)}<p className="chart-footnote">For context only; this is not a backtest or evidence that either selection method performs better.</p></details>
        <p className="chart-footnote">Selection seed {selections.seed} · both sets and the rule are included in Export report. These lines are experimental illustrations, not recommendations.</p>
      </> : <p className="body-copy">No selection lines are available for this window.</p>}
    </section>
    <DrawComparison game="strike" selections={selections} draws={dataset.draws} trainingThrough={latest.date} />
    <section className="panel">
      <PanelHeading icon={Hash} title="Historical Strike results" subtitle={`${format(records.length)} official results in the selected window · newest first`} />
      <div className="table-scroll"><table><thead><tr><th>Draw</th><th>Date</th><th>Strike order</th></tr></thead><tbody>{[...records].reverse().map(draw => <tr key={draw.drawNumber}><td>{draw.drawNumber}</td><td>{dateFormat(draw.date)}</td><td><span className="strike-table-sequence">{draw.numbers.map((number, index) => <React.Fragment key={index}>{index > 0 && <span aria-hidden="true"> → </span>}<Ball number={number} small /></React.Fragment>)}</span></td></tr>)}</tbody></table></div>
    </section>
  </>;
}

function StatCard({ icon: Icon, label, value, detail, compact, status }) {
  return <article className="stat-card"><div className="stat-label">{label}<Icon size={16} /></div><div className={`stat-value ${compact ? 'compact' : ''} ${status ? 'green' : ''}`}>{status && <span className="status-dot" />}{value}</div><p>{detail}</p></article>;
}

function PanelHeading({ icon: Icon, title, subtitle, action }) {
  return <div className="panel-heading"><div><h2>{Icon && <Icon size={18} />}{title}</h2><p>{subtitle}</p></div>{action}</div>;
}

function ChartLegend() {
  return <div className="chart-legend"><span><i className="legend-square" /> Observed</span><span><i className="legend-square grey" /> 95% simulation interval</span><span><i className="legend-line" /> Expected</span></div>;
}

function SelectionPanel({ selections, stream, onRegenerate }) {
  const info = STREAMS[stream];
  const singleBall = stream !== 'main';
  const renderLines = lines => <ol className="selection-lines">{lines.map((line, index) => <li key={index}><span className="line-label">{singleBall ? 'Pick' : 'Line'} {String(index + 1).padStart(2, '0')}</span><div>{line.map(number => <Ball key={number} number={number} />)}</div></li>)}</ol>;
  const odds = stream === 'main'
    ? 'Every six-number line has the same 1 in 3,838,380 chance of matching all six main numbers.'
    : stream === 'bonus'
      ? 'Before the main draw, each ball has a 1 in 40 marginal chance of being the bonus. After the six main balls are drawn, the bonus is chosen from the remaining 34. These are standalone illustrations, not bonus choices attached to the main lines.'
      : 'In the modeled historical 10-ball era, each Powerball has a 1 in 10 chance. Current official Powerball results are shown separately.';
  return <section className="panel selection-panel">
    <PanelHeading icon={Dices} title="Possible numbers · experimental" subtitle={`10 historical-frequency illustrations · ${info.label.toLowerCase()}${stream === 'powerball' ? ' · 10-ball model only' : ''}`} action={<button className="button secondary" disabled={Boolean(selections.unavailable)} onClick={onRegenerate}><RefreshCw size={14} /> New illustrations</button>} />
    <div className="warning-banner"><Info size={17} /><span>Not predictions. Historical frequency does not improve a fair draw’s odds. {odds}</span></div>
    {selections.unavailable ? <p className="body-copy" role="status">{selections.unavailable}</p> : <>
    <p className="body-copy">Uses {info.label.toLowerCase()} history only: <strong>{dateFormat(selections.window.from)} – {dateFormat(selections.window.to)}</strong> ({format(selections.window.records)} draws). Each pick is weighted by its own ball-stream appearances + 1{singleBall ? '. One ball is sampled independently for each illustration, so repeats are allowed' : ', without replacement within a line'}. Higher historical counts are favored by this illustration, not by the next draw. Ball-stream frequencies are never pooled.</p>
    {selections.error ? <div className="error-banner" role="alert">{selections.error}</div> : <>
      {renderLines(selections.frequencyLines)}
      <details className="random-reference"><summary>Show {selections.lineCount} uniform-random reference lines (same line count)</summary>{renderLines(selections.randomLines)}<p className="chart-footnote">For context only: this is not a backtest or evidence that either selection method performs better. No later unseen results have been evaluated.</p></details>
      <p className="chart-footnote">Selection seed {selections.seed} · independent of simulation seed · {singleBall ? '10 single-ball illustrations per set; repeats allowed' : '10 distinct lines per set'}. Changing the history recomputes the frequency illustrations; ball tabs use separate frequencies and seeded streams. All ball-stream sets, coverage and rules are included in Export report. Freeze the rule and cutoff before any future holdout test.</p>
    </>}
    </>}
  </section>;
}

function MethodStep({ n, title, children }) {
  return <article className="method-step"><span>{n}</span><div><h3>{title}</h3><p>{children}</p></div></article>;
}

function RandomComparison({ simulation, simulationError, progress, selectedTest, tests, setTestId, iterations, setIterations, seedInput, setSeedInput, rerun }) {
  const ready = Boolean(simulation);
  const anyFlagged = simulation?.tests.some(test => test.adjustedP < 0.05);
  return <section className="panel random-panel" id="random-comparison"><PanelHeading icon={GitCompareArrows} title="Reality, meet randomness" subtitle="Historical observations vs. simulated histories of exactly the same length" action={<span className="outline-pill">MONTE CARLO EXPERIMENT</span>} />
    <form className="simulation-controls" onSubmit={rerun}><label>Simulated histories<select value={iterations} onChange={event => setIterations(Number(event.target.value))}><option value={2000}>2,000 histories</option><option value={5000}>5,000 histories</option><option value={10000}>10,000 histories</option></select></label><label>Random seed <input aria-label="Random seed" value={seedInput} onChange={event => setSeedInput(event.target.value)} inputMode="numeric" /></label><button className="button secondary" type="submit"><RefreshCw size={14} />{simulationError ? 'Retry simulation' : 'Run comparison'}</button><span className="reproducible"><ShieldCheck size={14} /> Seeded & reproducible</span></form>
    {simulationError ? <div className="error-banner" role="alert">Simulation failed: {simulationError}</div> : !ready ? <div className="simulation-loading" role="status"><Dices size={26} /><h3>Giving chance a fair chance.</h3><p>Simulating {format(iterations)} histories. Your historical data stays in this browser.</p><progress value={progress} max="1" aria-label="Simulation progress" /><span>{Math.round(progress * 100)}%</span></div> : <>
      <div className={`result-notice ${anyFlagged ? 'flagged' : ''}`}><span className="notice-icon">{anyFlagged ? <Info size={17} /> : <Check size={17} />}</span><div><strong>{anyFlagged ? 'Some observations merit a closer look.' : 'No test crossed the corrected 5% threshold.'}</strong><p>{anyFlagged ? 'Review highlighted tests and verify source records first. An unusual result is not a prediction.' : 'This is compatible with the fair-draw model—not proof of randomness, and not a prediction.'}</p></div><span className="result-count">{simulation.tests.length} tests · all streams</span></div>
      {tests.length > 0 ? <><div className="comparison-body"><div className="distribution"><div className="distribution-heading"><label>COMPARE BY<select aria-label="Comparison statistic" value={selectedTest.id} onChange={event => setTestId(event.target.value)}>{tests.map(test => <option key={test.id} value={test.id}>{test.label}</option>)}</select></label><span className="small-muted">{format(simulation.iterations)} simulated histories</span></div><Histogram test={selectedTest} /></div><div className="comparison-summary"><div className="summary-label">SELECTED TEST</div><h3>{selectedTest.label}</h3><div className="p-value">{pFormat(selectedTest.adjustedP)}<span>adjusted p-value</span></div><p>Raw p = {pFormat(selectedTest.p)}<br />Holm correction · {simulation.tests.length} tests</p><div className={`test-verdict ${selectedTest.adjustedP < 0.05 ? 'flagged' : ''}`}>{selectedTest.adjustedP < 0.05 ? <Info size={14} /> : <Check size={14} />}{selectedTest.adjustedP < 0.05 ? 'Flagged for review' : 'Not flagged'}</div></div></div><p className="test-detail">{selectedTest.detail}</p></> : <p className="body-copy">No tests available for this ball stream; no Powerballs were supplied.</p>}
      <details className="test-results"><summary>View all {simulation.tests.length} tests & results <ChevronDown size={14} /></summary><div className="table-scroll"><table><thead><tr><th>Predefined test</th><th>Statistic</th><th>Raw p</th><th>Holm p</th><th>Result</th></tr></thead><tbody>{simulation.tests.map(test => <tr key={test.id}><td>{test.label}</td><td>{format(test.observed)}</td><td>{pFormat(test.p)}</td><td>{pFormat(test.adjustedP)}</td><td><span className={test.adjustedP < 0.05 ? 'table-flag' : 'table-ok'}>{test.adjustedP < 0.05 ? 'Review' : 'Not flagged'}</span></td></tr>)}</tbody></table></div></details>
      <div className="simulation-footer"><span><Info size={13} /> Unusual is not the same as predictable. Multiple-window exploration is not covered by this correction.</span><span>Seed {simulation.seed} · {simulation.version}</span></div>
    </>}
  </section>;
}

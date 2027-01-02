# Lotto Lab

A local, evidence-first NZ Lotto dashboard. It compares historical observations
with thousands of seeded, same-length simulated histories rather than recommending
"hot" or "due" numbers.

## Run

Requires Node.js 20.19+ or 22.12+.

```powershell
npm install
npm run dev
```

Open the localhost URL printed by Vite. `npm run build` creates the production
bundle; `npm run preview` serves it. `npm test` runs the statistical and data tests.
The development and preview servers include a same-origin proxy for official
results. The production server runs with `npm start` after building. There are no
accounts, analytics service, or betting integration. Google Fonts supplies the
typefaces; system sans-serif fonts are used if unavailable.

For a Render **Web Service**, use `npm install && npm run build` as the build
command and `npm start` as the start command. Render supplies `PORT`. A static
site alone cannot run the update proxy; browser access to the official API is
restricted. The server serves the built app and proxies only Lotto NZ result
requests; result data is saved in each user's browser, not on the Render server.

## Daily Keno

The **Daily Keno** tab imports results separately from Lotto and Strike using the
[official Lotto NZ Keno results API](https://pathway.mylotto.co.nz/api/results/v1/results/keno).
The first import retrieves up to 40 recent draws; later imports retrieve the
latest draw and up to 39 earlier draws. Draw number and NZ draw time distinguish
multiple results on the same date. The app validates dates, times, draw numbers,
and 20 distinct numbers from 1–80, and rejects conflicting saved results. If a
long interval between imports leaves missing draw numbers, the dashboard warns
about the missing records. The API may not expose all past draws; no records are
invented. Imported Keno history is saved separately in browser local storage,
and can be exported or cleared on the Keno tab. The Lotto restore button does not
clear Keno history. Imports are manual, not a live feed.

Keno analysis reports descriptive frequencies and gaps in **loaded** draws only;
it is not part of the Lotto simulation or year filter. The generator provides
ten example lines of either five or ten distinct numbers from 1–80, with weights
equal to Keno appearances plus one; without imported history it uses equal
weights. Ten uniform-random reference lines use the same selected line size.
The match-probability table gives the exact chance of each match count for one
fixed line when 20 distinct numbers are drawn uniformly from 80:
`C(20, matches) × C(60, picks − matches) / C(80, picks)`. It is not a prize or
multiplier calculation. For five numbers the chance of matching all five is
approximately 0.064492% (about 1 in 1,551). Neither the weighted nor random
lines are predictions or evaluated strategies, and past frequencies do not
improve fair-draw odds. Existing saved ten-number sets remain available alongside
saved five-number sets in the draw checker.

## Check generated lines against a draw

The comparison panel below each generator checks its current frequency
illustrations against a selected loaded draw. It also lets you save sets in this
browser, then import results and choose a draw later. Saved sets are not
automatically assigned to a draw, and the device's saved time is not proof that
the set predates it. Saved sets remain separate from imported histories and can
be removed in the comparison panel. They do not sync across browsers.

Lotto shows main matches and a separate bonus match; its standalone bonus and
Powerball illustrations are checked separately, not as combined tickets.
Powerball results are marked unavailable when missing; current official results
may include 11–14, while the historical generator only uses 1–10. Strike shows
the number of consecutive matches from the start as well as positional matches;
Keno counts matching numbers; Bullseye reports positional digit matches and
numeric distance with wraparound between 000000 and 999999. These comparisons
do not calculate prizes. Check tickets and results with Lotto NZ.

Generated sets may use the same history as the selected draw. Such comparisons
are exploratory, not predictions, evidence of improved odds, or a valid
prospective evaluation. Source and coverage limitations still apply.

## Syndicates

The **Syndicates** tab saves groups in this browser, with at least two members,
their recorded contributions and a choice of equal or contribution-proportional
prize shares. Enter a group ticket budget to see a suggested equal contribution,
and enter a prize amount to calculate each person's share. Amounts are in NZ
dollars; allocations use whole cents, distributing remainder cents by largest
fractional share, with ties in member order. A proportional prize split requires
positive total contributions. The budget suggestion does not change recorded
contributions, and the entered prize is not calculated from a draw.

The Lotto jackpot probability estimator models matching all six main numbers at
least once, not Powerball or an actual prize amount. Select the number of
distinct lines entered in each draw, one or two draws per week, and a time
period. Weekly, 52-week and selected-period estimates use
`1 - (1 - lines / C(40, 6)) ^ (draws per week × weeks)`. They assume fair,
independent draws, the same number of distinct lines per draw, and uninterrupted
play. Duplicate lines within a draw do not improve the chance of any match.
This is a group probability, not a guarantee or an individual member's payout;
actual winnings may be shared. The inputs are independent of saved line sets.
For example, one line in each of two weekly draws gives approximately 1 in
1,919,190 per week and 1 in 36,908 over 52 weeks.

First save generated lines in a game's comparison panel, then copy the saved set
to a syndicate on the Syndicates tab. All supported games and standalone bonus
and Powerball illustrations are available. The copy remains if the original
saved set is removed. To compare it with results, return to that game's
comparison panel and select the syndicate set and a loaded draw. Sets are not
assigned to a draw or checked for prizes automatically.

Groups, member names, contributions and line copies stay in local browser
storage and do not sync or establish a legal agreement. Clearing browser data
can remove them. This feature does not purchase tickets, collect payments or
verify winnings. Agree ownership and shares with the group and check tickets
with Lotto NZ. Buying more lines can increase the group's chance of a match,
but winnings are shared; past results do not improve the odds of any line.

## Bullseye

The **Bullseye** tab independently imports official results from the
[Lotto NZ Bullseye results API](https://pathway.mylotto.co.nz/api/results/v1/results/bullseye).
The first import retrieves up to 40 recent draws; later imports retrieve the
latest draw and up to 39 earlier draws. The dashboard warns if draw numbers are
missing between saved records. It validates dates, times, draw numbers and the
six-digit winning number, including leading zeroes, and rejects conflicting
results. Imports are manual and saved separately in browser local storage.
Export or clear Bullseye history on its tab; restoring Lotto or clearing Keno
does not clear Bullseye history.

Digit frequencies and current gaps are descriptive, position-specific and
calculated only from loaded Bullseye draws. They are separate from the Lotto
simulation and year filter. The generator produces ten six-digit examples using
each position's observed digit counts plus one as weights; with no history, all
digits have equal weights. Digits may repeat and leading zeroes are preserved.
Ten uniform-random reference lines are also available. Neither set is a
prediction, an evaluated strategy, or evidence of improved odds.

## Historical records and provenance

The bundled history contains **718 draws, 1 January 2020–14 November 2026**:
627 draws from the independent Lotto.net annual Powerball archives for 2020–2025,
plus **91 main/bonus draws** from the [2026 Lotto archive](https://www.lotto.net/new-zealand-lotto/results/2026).
Each record keeps six main numbers, the bonus, and Powerball separate.
In the original snapshot, all 2026 Powerballs are blank because the supplied
archive contains main and bonus records only. Use the update button to retrieve
available 2026 Powerballs from the official source; they are displayed separately
and excluded from the historical 10-ball model.
This is a historical
snapshot, not a live feed or the complete NZ Lotto history since 1987.

**These are not officially verified records.** Validation checks shape, integer
ranges, uniqueness of the main balls, bonus exclusion, duplicate dates, future or
impossible dates, missing Powerballs, and scheduled Wednesday/Saturday dates
between the first and last loaded records. It cannot establish source authenticity
or detect dates omitted outside those bounds. Official Lotto NZ cross-checking is
still required before treating the analysis as verified research. A validation
pass does not imply official verification.

The source URLs, retrieval time, source HTML SHA-256 hashes, and normalized record
SHA-256 are retained in `public/history.json` and shown under Data & methodology.
No scheduled dates are missing within the bundled window. No results were
fabricated or interpolated.

Lotto Strike is a separate, official-source dataset in `public/strike-history.json`.
At this snapshot it contains **104 ordered Strike results from 19 November 2025
through 14 November 2026**, retrieved from the [official Lotto NZ results API](https://mylotto.co.nz/lotto-results).
The official API exposes a limited recent-results window; older Strike results
are not inferred from Lotto numbers or filled from third-party archives. Its
retrieval time, draw numbers, source endpoint, and normalized record SHA-256 are
retained with the data. The dashboard validates that each Strike number is
present in the corresponding official Lotto main draw and preserves the four
numbers in draw order.

To deliberately refresh 2020–2025 plus the partial 2026 archive:

```powershell
npm run data:refresh
```

The importer fails rather than silently accepting changed markup, invalid records,
unexpected annual counts, or schedule gaps. Refreshing replaces the bundled
snapshot; inspect the new provenance and tests before using it.

To refresh official Strike results:

```powershell
npm run strike:refresh
```

This fetches available official results and merges them with the bundled history,
so older verified records are retained if the API's recent-results window rolls
forward. It fails on malformed or inconsistent responses and on any changed
previous result. Check the reported coverage and provenance after refreshing.

## Statistical experiment

The fixed software suite `NZL-v1` is defined in `src/statistics.js`; it is not a
formal external preregistration. It is the same for every window:

| Stream | Test statistics |
|---|---|
| Main | Frequency discrepancy across 40 balls; longest absence across balls; maximum pair count across 780 pairs; odd-count discrepancy against the hypergeometric distribution; absolute average-total deviation from 123; absolute deviation in the number of draws containing an adjacent pair |
| Bonus | Frequency discrepancy across 40 balls; longest absence |
| Powerball | Frequency discrepancy across 10 balls; longest absence |

Each fair simulated draw selects seven distinct balls from 1–40: six sorted main
balls plus a bonus from the remaining 34. Powerball is independently uniform on
1–10. Draws are independent. Simulated histories match the selected record count
and Powerball missingness mask. Missing Powerballs are excluded from that stream's
sequence; main and bonus are never combined with Powerball. The full window uses
718 main/bonus draws but only 627 Powerball observations before any updates;
selecting 2026 alone runs eight tests and no Powerball tests. Imported 2026
Powerballs are kept out of this model. Missing modeled-era Powerballs and
outside-era exclusions are reported.

All statistics measure discrepancy in the upper tail. Monte Carlo p-values use
`(1 + count(simulated >= observed)) / (B + 1)`, including ties. **Holm correction is
applied across all 10 tests together**, or 8 if no Powerballs are supplied, even if
the UI shows only one stream. Adjusted p < 0.05 is flagged, not interpreted as
predictive ability or proof of unfairness. The maximum-pair and maximum-gap
statistics account for searching across pairs or balls within each history.
Frequency bands are pointwise 95% empirical intervals, not simultaneous limits.

The default is 5,000 simulations, with 2,000 or 10,000 available. The random seed is
an unsigned 32-bit integer; the same data, test version, iteration count and seed
reproduce the result. Simulations run in a cancellable Web Worker, without blocking
the interface. The report exports the actual completed configuration, results,
selected window, provenance, and audit (not unrun form edits).

At 5,000 histories, minimum raw p is about 0.0002; near p = 0.05 the approximate
Monte Carlo standard error is 0.0031. A small p-value calls for investigation,
including checking source errors. A large p-value does not prove randomness.
Trying more windows, seeds, or newly invented tests is exploratory and is **not**
covered by this within-window multiple-comparison correction.

Gaps mean the number of **observed** draws without a number. The longest-absence
test includes leading and trailing window boundaries and numbers never seen.
Mean completed gaps exclude boundary-censored intervals. Imported histories with
missing scheduled draws cannot supply true elapsed-draw gaps; the UI warns about
this rather than filling in imaginary results.

Background reading supplied with the project brief:
<https://arxiv.org/abs/0806.4595>. The dashboard does not claim that paper verifies
this source, test suite, or implementation.

## Import and export

The **Import latest results** button retrieves the latest official Lotto NZ
draws through the same-origin proxy, including Lotto main, bonus, Powerball and
ordered Strike. It fills missing 2026 Powerballs available from the official
recent-results window into a separate historical-results table and fetches
intervening draws so no new gaps are created. Current official Powerball
selection code uses 1–14, but an instruction on the official site still says
1–10, and the changeover date has not been verified. Consequently 2026
Powerballs are not pooled with the 2008–2025 model, and the app provides only
descriptive counts, not a current-era statistical test or predictions.
The initial update may take a minute. Source conflicts, missing results, network
errors and unsupported Powerball rule eras reject the entire update without
changing the loaded data. Results after 2026 require rule-range review before
they can be imported. The button does not run automatically.

The Overview displays the latest loaded Lotto draw with its bonus and matching
Powerball, independent of the selected analysis year. If that Powerball is not
available in the loaded data, it is shown as unavailable. Use the import button
to update the display; it is not a live feed.

Successfully imported official records are stored in the browser's local storage
and revalidated on reload; they do not overwrite the bundled files and are not
shared across browsers or devices. **Restore bundled history** clears those saved
updates as well as restoring the bundled Lotto/Strike datasets. The original
snapshot hashes refer only to the original files, not the updated history.

Use the Data & methodology tab to import a plain unquoted CSV:

```csv
date,n1,n2,n3,n4,n5,n6,bonus,powerball
```

Dates must be ISO `YYYY-MM-DD`; main numbers must be six distinct integers 1–40;
bonus must be 1–40 and outside the main six. Powerball must be 1–10 or blank.
Powerball modeling is conservatively limited to the 10-ball years
**2008–2025**. Powerball records outside this range are rejected even if their
individual value is 1–10: different rule eras must not be pooled. Main/bonus
records from other dates since the first draw (1 August 1987) can be imported with
Powerball blank. Imports are sorted, and any
invalid or duplicate row rejects the entire file. Maximum file size is 5 MB.
Missing scheduled dates and absent Powerballs are explicitly reported.

CSV imports replace the dataset **in memory only**, not on disk or across reloads.
Export loaded draws to preserve CSV-imported data; reload to restore bundled
history plus any saved official updates.
All parsing and simulations happen locally in the browser. The report JSON
captures test results and provenance, while CSV export preserves the full records.
CSV import/export covers Lotto, bonus and Powerball only; the bundled official
Strike history and imported 2026 Powerballs are separate and are not changed by
CSV imports. Current Powerballs and their official source are included in the JSON
report, not the Lotto CSV export.

## Experimental possible numbers

The Overview and Numbers & gaps tabs show **10 historical-frequency illustrations**
for the selected ball tab, using that stream's counts from the selected year or
full loaded history. The rules are fixed in `src/selections.js`, with weight
`observed count + 1` for each number. Smoothing keeps every ball eligible:

- **Main:** sequential weighted sampling without replacement. Each line has six
  distinct numbers in 1–40; duplicate lines within a set are rejected. Existing
  main-number outputs for a given history and seed are preserved.
- **Bonus:** ten independent single-ball illustrations in 1–40, so repeats across
  illustrations are allowed. These are standalone marginal bonus illustrations,
  not bonus balls attached to the main lines. Before drawing, a ball's marginal
  bonus probability is 1/40; after drawing the main six, only the remaining 34
  balls are eligible.
- **Powerball:** ten independent single-ball illustrations in 1–10 using only
  supplied modeled-era Powerball records; repeats are allowed. The actual
  Powerball record count and date coverage are shown, not the longer main window.
  A 2026-only window generates no historical 10-ball Powerball selections, even
  when official 2026 Powerballs have been imported separately.
- **Lotto Strike:** the separate Lotto Strike tab shows ten four-number ordered
  lines. Each position is weighted by that position's official historical count
  + 1; no number repeats within a line and duplicate lines are rejected. The
  uniform-random references use the same four ordered positions. Strike results
  and their selection seed are included separately in the JSON report; they are
  not part of the Lotto/Powerball simulation tests.

Ball-stream frequencies are never pooled. A fixed per-stream seed offset separates
the seeded samplers, and switching tabs does not regenerate their existing sets.

The selection seed is shown separately from the Monte Carlo seed. "New illustrations"
increments it for the Lotto/Powerball streams, and changing the history recomputes
their illustrations. Strike has its own seed and is exported under `strikeHistory`.
The active Lotto/Powerball stream is exported as `selections`; all three of those
streams, including their coverage and any unavailable status, are exported as
`selectionsByStream`. Each available entry contains both sets, weights, seed and
rule. Ten uniform-random
reference illustrations with equal weights and a separate deterministic seed
stream are available in a disclosure. They follow the same main/single-ball
sampling rules as the frequency illustrations and use
exactly the same number of lines, but **are not a performance comparison**.

These are illustrations, not recommendations or predictions: past frequency
does not improve a fair draw's odds. Every main-number line has the same
1 in 3,838,380 chance of matching all six main numbers. There is no holdout
evaluation, optimization or claim of improved odds. Regenerating is not searching
for "better" lines. Every exact four-number Strike line in draw order has the same
1 in 2,193,360 chance; the Strike illustrations are not recommendations either.

## Guardrails for future prediction experiments

The frequency illustration is not a validated prediction rule and makes no
out-of-sample performance claim. Before evaluating any such rule, decide and
freeze the rule, training cutoff, primary outcome, holdout
period and line count before seeing holdout results. Freeze them, test only on
later unseen draws, and compare with random selections using **exactly the same
number of lines**. Report all attempts rather than choosing a winning backtest.

Not affiliated with Lotto NZ. Research and education, not betting advice.

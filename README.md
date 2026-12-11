# Claim Replay

The data changed. Which sentence breaks? Replay a report against two snapshots, inspect the records that drove the change, and approve a supported correction.

- [Taxi dispatch](https://claim-replay.vercel.app/?case=taxi) — 384 trips in both snapshots. A simulated pickup revision moves the airport share from 3.39% to 6.51%.
- [Earthquake bulletin](https://claim-replay.vercel.app/?case=earthquakes) — a depth revision keeps 40 events. Decide if “shallow” means a maximum depth of 10 or 70 km. At 10 km the share moves from 27/40 to 31/40. At 70 km it moves from 34/40 to 38/40.
- [Method, provenance and results](https://claim-replay.vercel.app/method.html)

## Run and reproduce

Use Node.js 24 and Python 3 for fixture preparation.

```sh
npm ci
npm test
npm run evaluate
npm run challenge
npm run build
npm run preview
python3 scripts/prepare-quakes.py
```

The challenge command compares against the pinned initial engine from Git history. Use a full checkout or fetch commit `6a931754c1d61e72f3eff3585431cd71f4078633`. The checked-in [case-level results](public/data/competition-evaluation.json) and [evaluation protocol](evaluation/protocol.md) describe the corpus, label provenance, coverage, errors and timings.

## Workflow

A bounded, local interpreter maps one sentence to a typed plan. An ambiguous depth definition produces an explicit clarification. Its answer is scoped to the sentence, baseline and active snapshot fingerprints, and date filters. A browser Worker evaluates supported calculations. The inspector explains its result, links evidence, and shows a proposed change that requires approval. Applying a correction rechecks it. Review tokens and snapshot IDs discard superseded responses.

Taxi checks cover trip counts, mean metered fare and airport pickup share. Earthquake checks cover event counts and known-depth shares under an inclusive depth limit. Supported CSV input stays in the browser, with local draft recovery and a redacted export. CSV snapshots need unique IDs, ISO dates, at most 5,000 rows and at most 350 KB each. There is no remote model or API key.

## Data and limits

- The [TLC manifest](public/data/manifest.json) pins the January 2025 yellow taxi source, local-time window and both snapshot hashes. Use the NYC TLC Parquet and zone lookup with `python3 -m pip install -r scripts/requirements.txt` and `python3 scripts/prepare-data.py yellow_tripdata_2025-01.parquet taxi_zone_lookup.csv`.
- The [ComCat manifest](public/data/quakes-manifest.json) pins the query, date convention and source and output hashes. The raw CSV is archived under `evaluation/`. The two public sources are credited to the NYC Taxi and Limousine Commission and the U.S. Geological Survey and its contributing networks, respectively.
- Both updates are deliberately simulated. The earthquake second snapshot is not an official catalog revision. The depth options are report definitions.
- Phrasing outside the bounded grammar can require clarification, such as “The reviewed dataset logged 384 trips.” The system cannot establish what “reviewed” filters without a definition or field. Shaking intensity is also unsupported. Scores describe the frozen examples, whose labels were prepared without independent human review.

## Deployment and rollback

Build the repository as a Vite app with `npm ci`, `npm run build`, and `dist` output. The public project supports direct deployments. Automatic GitHub deploys require the GitHub integration on the Vercel team. The pre-upgrade rollback point is deployment `dpl_B9MVYh56a2BebhxMR8nDqDbd3J6w`. Restore it in Vercel if a production gate fails.

# Claim Replay

Replay a report against revised data. Find which sentences need updating, inspect the calculation and source records, and approve the correction.

[![Claim Replay cover showing a correction between two report snapshots](docs/media/claim-replay-cover.webp)](https://claim-replay.vercel.app/)

**[Open the live app](https://claim-replay.vercel.app/)** · [Taxi dispatch](https://claim-replay.vercel.app/?case=taxi) · [Earthquake bulletin](https://claim-replay.vercel.app/?case=earthquakes) · [Method and evaluation](https://claim-replay.vercel.app/method.html)

## See it work

### A taxi report changes while the total stays at 384

A simulated revision reclassifies 12 pickups. The airport share moves from **13/384 (3.39%) to 25/384 (6.51%)**, while the trip count and mean fare still verify. Open the affected sentence to see the numerator, denominator, record differences, and proposed correction.

![Taxi report and evidence inspector showing an increase in airport pickup share from 3.39% to 6.51%](docs/media/taxi-replay.webp)

### An earthquake bulletin needs a definition before it can be checked

The bulletin says “shallow earthquakes,” which could mean **10 km or less** or **70 km or less**. Choose the intended definition to calculate the share. With the 10 km limit, four simulated depth revisions move the result from **27/40 to 31/40**. The edit states the chosen limit explicitly. The shaking-intensity claim stays open.

![Earthquake report asking the reviewer to choose a maximum depth of 10 or 70 km](docs/media/earthquake-clarification.webp)

<details>
<summary>See the calculation and proposed correction</summary>

![Evidence inspector showing 27 of 40 before, 31 of 40 after, and a proposed correction of 77.50%](docs/media/earthquake-evidence.webp)

</details>

![Snapshot comparison. Airport pickup share moves from 3.39% to 6.51%. Earthquake share moves from 67.5% to 77.5% at 10 km and from 85% to 95% at 70 km.](docs/media/snapshot-comparison.webp)

## How it works

```mermaid
flowchart TD
    Report["Report + two data snapshots"] --> Plan["Interpret the sentence"]
    Plan --> Scope{"Scope is clear?"}
    Scope -->|Clarify| Answer["Reviewer supplies a definition"]
    Answer --> Plan
    Scope -->|Continue| Worker["Web Worker validates and calculates"]
    Worker --> Evidence["Show status and source evidence"]
    Evidence -->|Approve a proposed edit| Draft["Update and recheck the draft"]
```

Claim Replay uses TypeScript, Vite, and a browser Web Worker. The local interpreter maps a supported sentence to a typed calculation plan. Clarification answers are tied to the sentence, snapshot fingerprints, and date filters. The Worker validates the plan and calculates the values. Review tokens and snapshot IDs discard superseded responses.

For custom reviews, paste a report and upload two CSV snapshots. The browser keeps uploads and drafts local, and the evidence export omits raw rows. Each CSV needs unique IDs and ISO dates, with limits of 5,000 rows and 350 KB. Taxi checks cover trip counts, mean metered fare, and airport pickup share. Earthquake checks cover event counts and shares under an inclusive depth limit.

## Evaluation

![Benchmark chart. Totals only matched 19 of 50 expected statuses, literal phrases matched 22, the initial release matched 27, and the competition release matched 49.](docs/media/evaluation-results.webp)

| Approach | Expected statuses matched | Claims answered | False verifications |
| --- | ---: | ---: | ---: |
| Totals only | 19/50 | 50 | 31 |
| Literal phrases | 22/50 | 6 | 0 |
| Initial release | 27/50 | 12 | 0 |
| **Competition release** | **49/50** | **29** | **0** |

“Answered” counts claims marked **Verified** or **Changed**. Giving the workflow four hypothetical reviewer answers increased coverage from 29 to 33 claims. The 50-case set was frozen before the interpreter upgrade and the labels did not receive independent human review. Inspect the [case-level results](public/data/competition-evaluation.json) and [evaluation protocol](evaluation/protocol.md).

The known miss was “The reviewed dataset logged 384 trips.” The interpreter asked for clarification because it could not establish what “reviewed” meant for the count. The grammar supports the calculations above and leaves unfamiliar scopes open.

## Run locally

Use Node.js 24. Use Python 3 to regenerate the data fixtures.

```sh
npm ci
npm test
npm run evaluate
npm run challenge
npm run build
npm run preview
```

The challenge command compares against the pinned initial engine from Git history. Use a full checkout or fetch commit `6a931754c1d61e72f3eff3585431cd71f4078633`.

## Data and reproducibility

- **NYC Taxi and Limousine Commission.** The [TLC manifest](public/data/manifest.json) pins the January 2025 yellow taxi source, local-time window, and snapshot hashes. With the TLC Parquet and zone lookup available, install `scripts/requirements.txt` and run `python3 scripts/prepare-data.py yellow_tripdata_2025-01.parquet taxi_zone_lookup.csv`.
- **U.S. Geological Survey ComCat.** The [ComCat manifest](public/data/quakes-manifest.json) pins the query, date convention, and source and snapshot hashes. The raw CSV is archived under [evaluation](evaluation/). Run `python3 scripts/prepare-quakes.py` to regenerate the fixtures.
- Both revised snapshots are simulated. The 10 km and 70 km limits are definitions the reviewer can choose for the bulletin.

## Deployment and rollback

Build on Vercel as a Vite app with `npm ci`, `npm run build`, and `dist` as the output directory. The public project supports direct deployments. Automatic GitHub deploys require the GitHub integration on the Vercel team. The pre-competition rollback point is deployment `dpl_B9MVYh56a2BebhxMR8nDqDbd3J6w`.

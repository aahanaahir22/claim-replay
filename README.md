# Claim Replay

Your report was correct when you sent it. The data changed. Claim Replay shows which sentences need fixing and the calculation behind each change.

**Demo:** https://claim-replay.vercel.app · [Architecture and evidence](https://claim-replay.vercel.app/method.html)

## Try the signature case

1. Open the yellow taxi dispatch brief. Its original claims agree with the frozen source extract.
2. Select **Replay simulated update**. The trip count stays at 384 and average fare stays fixed. The airport pickup share moves from 3.39% (13/384) to 6.51% (25/384).
3. Inspect the old and new numerator and denominator and the changed source trip IDs. Apply the proposed sentence to the draft.
4. Try **Missing-column case**. The airport claim cannot be checked while the other supported claims still run.

## Run it

Run Node.js 24, then use these commands from a clean checkout.

```sh
npm ci
npm test
npm run evaluate
npm run build
npm run preview
```

Use `npm run dev` for development. Start the Vercel project as a Vite app with `npm ci`, `npm run build`, and `dist` as the output directory. The public project currently uses direct source deployments. To automate this step, connect the GitHub repository in Vercel and set `main` as the production branch. To restore a release, redeploy its recorded commit or restore the previous production deployment in Vercel.

## Architecture

The report interpreter maps one supported written claim into a typed plan with a metric, expected value, precision, dates and pickup zones. Unsupported scopes ask for clarification. A browser Worker evaluates a fixed set of calculations using normalized local snapshots. A request ID and snapshot key prevent superseded work from updating the current review. The UI displays evidence and keeps proposed corrections separate until applied. CSV mapping, computation and draft storage stay in the browser. There is no provider credential or server model call in the demo.

## Dataset and reproducibility

The demo uses a 384-row sample of NYC TLC January 2025 yellow taxi trip data. The original file, zone lookup, selection, source and output hashes are pinned in [the manifest](public/data/manifest.json). Download the two source URLs shown there, verify hashes, install the locked Python version of DuckDB listed below, and run:

```sh
python3 -m pip install -r scripts/requirements.txt
python3 scripts/prepare-data.py yellow_tripdata_2025-01.parquet taxi_zone_lookup.csv
```

The update is a **simulated** reclassification of 12 eligible pickups, with unchanged dates, fares and record IDs. It is not a reported TLC correction. The figures describe the selected records, not all NYC trips. Metric and missing-value definitions are on the public method page.

## Evidence and limits

The [evaluation](public/data/evaluation.json) records the results of the frozen public-extract and synthetic cases. The literal baseline uses exact phrase prefixes with the shared calculation engine. The browser compiler deliberately supports a narrow grammar and specific pickup zones. Unsupported wording and multiple metrics in one sentence require clarification. Local CSVs need unique IDs and ISO dates, with at most 5,000 rows and 350 KB per snapshot. The comparison is limited to the supplied input.

## Release notes

Version 1.0 ships the public TLC signature case, local CSV mapping and draft recovery, row-level evidence, redacted review exports, and the published evaluation.

## Credits

NYC Taxi and Limousine Commission publishes the source trip records, dictionary, and zone lookup. The sample preparation uses DuckDB. The browser application uses TypeScript and Vite. See their upstream repositories for licenses.

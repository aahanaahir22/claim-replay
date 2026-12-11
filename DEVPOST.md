# Claim Replay

**Entrant:** Aahana Ahir

**Elevator pitch**  
Your report was correct when you sent it. The data changed. Claim Replay finds which sentences need fixing and shows the calculation behind each change.

**Built with**  
TypeScript, Vite, Web Workers, HTML, CSS, DuckDB, Vercel

**Try it out**  
- https://claim-replay.vercel.app
- https://claim-replay.vercel.app/method.html
- https://github.com/aahanaahir22/claim-replay

## Inspiration

A report can go stale even if a dashboard’s biggest number stays the same. I built Claim Replay so a reviewer can see exactly which sentence changed and why.

## What it does

Claim Replay interprets one supported statement at a time, checks it against the active data snapshot, and proposes a correction when the number changes. The example uses a frozen public TLC extract. A labeled simulation reclassifies 12 pickups, leaving the trip count and average fare unchanged.

## How it works

The typed interpreter turns a sentence into a bounded calculation plan. A browser Worker executes it against both snapshots. The evidence panel shows the numerator and denominator, changed record IDs, and the execution trace. The user decides whether to apply the proposed wording.

## What was hard

A number and a familiar metric name are insufficient to verify a sentence. The scope and denominator have to agree. I added clarification and missing-column states so that an unsupported calculation remains open.

## Evaluation and credits

The public method page includes the corpus, measured results, original source and simulated update. The NYC Taxi and Limousine Commission publishes the source dataset and zone dictionary. The preparation script uses DuckDB. The app uses TypeScript, Vite, browser APIs, and Vercel.

## Accomplishments

The trip total stays at 384 while the calculated airport pickup share moves from 13 of 384 (3.39%) to 25 of 384 (6.51%). The review identifies the 12 changed rows. On the frozen 17-case evaluation, the verifier matched all 17 labels, including 10 expected abstentions.

## What I learned

A report verifier needs to preserve exactly which rows went into its denominator. I also learned to treat every data snapshot as a separate input so a late result from an earlier run cannot change the current review.

## What’s next

Support richer, explicitly defined metrics and improve phrasing coverage with a larger independently labeled set.

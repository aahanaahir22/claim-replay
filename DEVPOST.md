# Claim Replay

**Entrant**
Aahana Ahir · VIT Bhopal University

**Tagline**
Replay a report against revised data, see which sentence changed, and trace the correction to its source records.

**Built with**
TypeScript, Vite, Web Workers, HTML, CSS, Python, DuckDB, Vercel

## Inspiration

A revised dataset can invalidate a sentence even when the dashboard headline stays the same. In our taxi brief, there are still 384 trips, but the airport pickup share moves from 3.39% to 6.51%. Claim Replay shows which sentence needs an edit and the 12 record changes that explain it.

## What it does

A reviewer opens a report and replays it against an active snapshot. Each claim receives a status, a calculation, and a trace. In the earthquake bulletin, “shallow” admits two report definitions. At 10 km or less, the simulated revision moves the result from 27 of 40 to 31 of 40 events. At 70 km or less, it moves from 34 of 40 to 38 of 40. The reviewer chooses the intended definition and approves an edit that states it explicitly. The unsupported shaking-intensity claim stays open.

## How it works

A local bounded interpreter turns supported sentences into typed plans. A browser Worker validates the plan and computes the result. A clarification answer is tied to the sentence, snapshot fingerprints and date filters. The evidence panel connects planned calculations to revised records. Uploads and local drafts stay on the device.

## Evaluation

The competition release matched 49 of 50 frozen expected statuses and had zero false verifications in that set. The literal baseline matched 22, the initial release 27, and totals-only 19. The upgrade answered 29 claims before clarification and 33 after it received four hypothetical reviewer answers. Records and case-level outputs are public. The grammar still abstains on unsupported scope modifiers, and the labels have no independent human review.

## Try it

- [Taxi dispatch](https://claim-replay.vercel.app/?case=taxi)
- [Earthquake bulletin](https://claim-replay.vercel.app/?case=earthquakes)
- [Method and evaluation](https://claim-replay.vercel.app/method.html)
- [Source and setup](https://github.com/aahanaahir22/claim-replay)

## Credits

Original trip records are from the NYC Taxi and Limousine Commission. Earthquake records are from the U.S. Geological Survey ANSS Comprehensive Earthquake Catalog and its contributing networks. Both revised snapshots are controlled simulations. Software dependencies and fixture sources are listed in the repository.

## Submission fields to complete

Use the supplied cover and captioned walkthrough. Add an embeddable video URL from a supported host and review the Devpost form before submitting. The organizer determines whether this local bounded workflow meets its autonomous application requirement.

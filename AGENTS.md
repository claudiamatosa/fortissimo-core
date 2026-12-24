# Working on fortissimo-core

`README.md` shows what is here, and `docs/development.md` how to run the checks.

## What belongs here

- Every rule that decides what a score looks or sounds like, for the app and the API alike. If one of them needs a rule, it goes here, never in a copy.
- Nothing that needs a browser or a server. Models, sessions and the XML parser are passed in. `src/purity.test.ts` checks this.
- Songs, saving, playback and the interface stay in the app.

## Scores

- Every change to a score goes through `src/score/edit.ts`, which keeps measures full. Nothing else edits notes.
- `performance.ts` decides what is heard and when.
- A change to a rule changes scores people already have. Change a result only on purpose, with a test that shows the difference.
- Songs saved by any earlier version of the app must keep passing `readScore.ts`. New fields are optional.

## Security

- Never trust what comes from a file. When a score gets a new field, `readScore.ts` must check and copy it, or it is lost.
- Pin models by commit and fingerprint, GitHub actions by commit, and packages by exact version.

## Code

- One job per file, with its test beside it. Helpers for tests are in `src/test`, which is not shipped.
- Imports of files name the extension (`./bars.ts`), so that the built package runs in Node.
- Fix what Biome reports. If a rule is wrong for one line, use `biome-ignore` with the reason.
- Fixtures are in `fixtures` and `src/score/fixtures`. Don't commit sheet music or recordings that are under copyright.

## Writing

- Things such as files, pages and functions don't own, want, know or say anything: "the song name", not "the song's name".
- Plain technical verbs are fine: a function returns, a test fails.

## Before finishing

Write the test first. Before every push, run `npm run format`, `npm run lint`, `npm run typecheck`, `npm test` and `npm run build`, and push only if every one of them exits 0. After a push, raise the pinned commit in the app and in the API.

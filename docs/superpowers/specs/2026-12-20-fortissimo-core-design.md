# fortissimo-core: design

Date: 2026-12-20

## Intent

[fortissimo](https://github.com/claudiamatosa/fortissimo) turns recordings and sheet music into notation in the browser. `fortissimo-api` (`../fortissimo-api`) will do the same on a server. Both must use the same rules for melody, rhythm, beats, movements and MusicXML, so those rules move out of the app into this repository, which both install at a pinned commit.

This package holds every rule that decides a result and nothing that needs a browser or a server. Models, runtimes, files and the XML parser are passed in from outside.

## Goals

- The app behaves exactly as before, with the rules imported from this package.
- The API can make a score from model output, and the fields beside it, without writing a rule of its own. The functions it expects are listed in "Before this plan" of `../fortissimo-api/docs/superpowers/plans/2026-12-20-fortissimo-api.md`.
- The package runs in Node 24.18.1 and in browsers, with no global it doesn't get passed.
- The tests of the rules move with them and pass here.

## Non-goals

- Changing any rule. Results stay the same, to the note.
- Moving songs, saving, playback, audio rendering or anything of `src/core/project`, `audio` (other than types and WAV), `offline`, `recording` or `walkthrough`.
- Publishing to npm.

## Anti-goals

- A rule left behind in the app or written again in the API.
- A package that imports `onnxruntime-web`, `onnxruntime-node`, the DOM or `node:` modules in what it ships.
- A switch that breaks songs saved in people's browsers.

## Decisions made with Claudia

- **A separate repository, edited directly.** The rules leave the app for good. A copy generated from the app was offered, because `src/core/score` has about three commits a day, and declined.
- The app is changed only on a branch cut from `main`, after the work in progress there is merged.

## Approaches considered

| | Separate repository (chosen) | The API installs the app | A copy in the API |
|---|---|---|---|
| Boundary | Clean, enforced by the package | None: the API reaches into app folders | None |
| Change to the app | Imports in about 165 files | None | None |
| A later rule change | Commit here, then raise the pin in the app and the API | Raise the pin in the API | Change twice |

## What moves

From the app, with tests and fixtures, keeping file names:

| Into | From the app | Notes |
|---|---|---|
| `src/score/` | all of `src/core/score/` | 54 tracked files. The API needs nearly all of them, so the folder is not split. |
| `src/score/grid.ts` | `evenGrid` and `gridWithTempos` of `src/core/project/sheetSong.ts` | They only need a score and its tempos, and `performance.test.ts` uses `evenGrid`. `sheetSong.ts` imports them back. |
| fixtures | `src/core/score/fixtures/`, `e2e/fixtures/movements.musicxml`, `src/test/fixtures/ode-to-joy*.musicxml` | Tests read them by a path from the root of the package. The app keeps the copies that the end to end tests use. |
| `src/sheet/` | `headingsFromLayout.ts`, `titleFromLayout.ts`, `recognise.ts`, `words.ts`, `types.ts` of `src/core/sheet/` | `readings/*.json` and the tests that use them move too. |
| `src/engine/types.ts` | `EngineError`, `FailureReason`, `STEPS`, `SHEET_STEPS`, `Step`, `Progress`, `LogEntry`, `Update`, `Analysis` | `Engine`, `AnalyseOptions` and `Speed` stay in the app: they describe the browser. |
| `src/engine/signal.ts`, `beatModel.ts` | the same files | `beatModel.ts` declares the small session and tensor types it uses, in place of the types of `onnxruntime-web`. |
| `src/audio/types.ts`, `wav.ts` | the same files | `MAX_SECONDS` moves here from `decode.ts`, which stays. |

## What is new

Rules that are inside browser files today become functions here, and the app calls them. Names and signatures are those the API plan lists.

| Function | Taken from | What it holds |
|---|---|---|
| `melodyFromPitch(frames, onsets, contours, vocals)` | `findMelody` in `engine/worker.ts` | The Basic Pitch thresholds (`0.5, 0.35, 8, true, 1100, 80`), `singleLine`, `cleanMelody` with loudness, and `no-melody` under 8 notes (that last rule is in `analyse` today). Returns `{ melody: SungNote[]; tidied: number }`: the app logs how many notes were tidied. Needs `@spotify/basic-pitch` for `outputToNotesPoly`, `addPitchBendsToNoteEvents` and `noteFramesToTime`: see "Open to the builder". |
| `beatGrid(audio, session, tensor)` | `findBeats` in `engine/worker.ts` | `detectBeats` on the halved mono signal, `buildBeatGrid`, and `no-beat`. |
| `backingOf(audio, vocals)` | `separate` in `engine/worker.ts` | The original minus the vocals. |
| `AUDIO_MODELS` | `MODELS` in `engine/models.ts` | Address, size and SHA-256 of the separation and beat models. Downloading and caching stay in the app. |
| `SHEET_LIMITS`, `MOST_QUARTERS`, `failureOfReadError(kind)` | `browserSheetReader.ts` | 200 MB, 200 files, the quarter notes after which reading stops, and the map from homr-web error kinds to failure reasons. |
| `describeSheet(musicXml, layout, parser)` | `readMusicXml` and `sheetSong` | The title, composer and movements of a reading, after the checks of `readMusicXml` (`too-long` over `MAX_SECONDS`, and the rest) and `unreadable` when the score fails validation. The validation of a score (`readSheet` of `project/readDetails.ts`) moves here as far as it covers `Score`; the app keeps the part about songs. The limit on piano sound (`isPianoShortEnough`) is not applied and stays in the app: it protects the rendering of the backing, which only the app does. (Claude's call.) |
| `annotateSheet(musicXml, facts, parser)` | new | The MusicXML as read, every part kept, with `work-title`, the composer as `creator`, and a heading at the first measure of each movement, written as `headingXml` in `musicxml.ts` writes them, so that `readMusicXml` finds them again. Reading the result gives the same title, composer and movements: a test proves this round trip. If real output doesn't survive it, `annotateSheet` changes, never `findMovements` or `readClues`. |
| `XmlParser` | new | `{ parse(text): Document; serialize(document): string }`. `readMusicXml(file, fileName, layout?, parser?)` uses `DOMParser` and `XMLSerializer` of the browser when none is passed, so call sites in the app don't change. A parser must report broken XML with a `parsererror` element, as browsers do: `readMusicXml` relies on it for `unreadable`. `jsdom` does and `linkedom` doesn't (checked: broken XML comes out of `linkedom` as `no-music`), so tests here and the API use `jsdom`. |

## The package

- Name `@claudiamatosa/fortissimo-core`, licence AGPL-3.0-only, as the LICENSE here and in the app.
- ESM, built by `tsc` into `dist` with types. A `prepare` script builds on install from git, as homr-web does.
- **Exports follow the folders:** `@claudiamatosa/fortissimo-core/score/edit`, `/sheet/types` and so on, through one `"./*"` pattern in `exports`. In the app, `@/core/score/x` becomes `@claudiamatosa/fortissimo-core/score/x` by find and replace. (Claude's call: one index file would rename nothing but would hide where things are, and `score/types` and `sheet/types` share names.)
- Dependencies: `fflate` (compressed MusicXML), at the exact version of the app. Dev: TypeScript, Biome, Vitest and `jsdom`, at the versions of the app.
- Node 24.18.1 in `.nvmrc`. Biome rules copied from the app.
- Tests beside the files. Helpers from `src/test` of the app come along as far as they are about scores (`musicXml.ts`, the score half of `projects.ts`); the half about songs stays. Tests of moved files that need a song (`describe.test.ts` and `section.test.ts` use `sampleOpen` and `withTriplet`) stay in the app and run against the package.
- The repository must be public, or the CI of the app can't install it.
- A test fails if anything under `src` outside tests imports a `node:` module, an ONNX runtime, or uses `document`, `window`, `navigator` or `self`.
- CI on push and pull request: format check, lint, typecheck, tests. Actions pinned by commit.
- `AGENTS.md` here carries the rules that travel with the code: every change to a score goes through `score/edit.ts`; `performance.ts` decides what is heard and when; no rule changes a result without a test; the text rules.

## Switching the app

Done in two parts, so that most of the work doesn't wait for `main`.

1. **Build the package here** from a copy of the files at a named commit of the app `main`. Write that commit in the README. All moved tests pass here. This only reads the app.
2. **Switch the app,** on a branch cut from `main` once the other work is merged:
   - Bring over every change made to the moved files in the app since the named commit (`git diff <commit>..main -- <moved paths>`), and commit it here first.
   - Install the package at a pinned commit, replace the imports, delete the moved files, and make `worker.ts`, `browserSheetReader.ts`, `sheetSong.ts`, `models.ts` and `decode.ts` call the new functions.
   - `src/test/structure.test.ts` learns that rules come from the package, and a test fails if `package.json` names the package by anything but a full commit hash.
   - `AGENTS.md` and `README.md` of the app say where the rules are and how to change one: commit here, push, raise the pin, run the checks of the app.
   - No Figma change: nothing visible changes.
   - `format`, `lint`, `typecheck`, `test` and `e2e` all exit 0 before the push, which deploys. Then the deployed app opens a saved song, makes a score from a recording and reads a PDF.

## Open to the builder

- **Basic Pitch helpers (settled while building).** `melodyFromPitch` takes the three functions of `@spotify/basic-pitch` as its last argument (`PitchTools`). The thresholds stay here, and the package has no dependency on Basic Pitch or TensorFlow.js.
- The layout of test helpers, and the exact split of `readSheet`.
- Whether `describeSheet` and `annotateSheet` share one parse of the document.

## Tests that prove it

- Every moved test passes here, changed only in imports and fixture paths. The two that need a song pass in the app.
- `annotateSheet` then `describeSheet` round trip on MusicXML read by homr from sheet music that is already committed in the app (`e2e/fixtures/page-1.png`, `page-2.png` and `two-pages.pdf`), captured once and committed here, and on `movements.musicxml`. The eight files of `sheet/readings` hold clues and layouts, not MusicXML, and the PDFs they came from are not committed anywhere: the round trip on those runs in `test:real` of the API, on a computer that has them.
- `melodyFromPitch`, `beatGrid` and `backingOf` give, for recorded model output (a fixture captured once from the app), what the worker gives today.
- In the app, after the switch: the five checks, and `SONG=… npm run e2e:real` gives the same score as before the switch for the same song.

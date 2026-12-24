# Development

## Commands

```sh
nvm use            # the Node version in .nvmrc
npm install        # also builds dist
npm test
npm run lint       # Biome
npm run format     # fixes what Biome can fix
npm run typecheck  # TypeScript
npm run build      # compiles to dist
```

## Changing a rule

1. Change the rule here, with a test.
2. Push.
3. Raise the commit in the `package.json` of the app and of the API, and run the checks there.

## Where the code came from

The files were copied from `src/core` of the app at commit `06eb7f7cca450bbd9b7e1e545f7df8c376f8f003` of `main` (2026-12-20). Until the app imports them from here, changes made there after that commit have to be brought over. To see them, run this in the app:

```sh
git diff 06eb7f7..main -- src/core/score src/core/sheet src/core/engine src/core/audio
```

What changed on the way:

- `describe.test.ts` and `section.test.ts` of `score` need a whole song, so they stay in the app.
- `evenGrid` and `gridWithTempos` came from `project/sheetSong.ts` into `score/grid.ts`.
- The checks of a score came from `project/readDetails.ts` into `score/readScore.ts` and `score/check.ts`.
- `MAX_SECONDS` came from `audio/decode.ts` into `audio/limits.ts`.
- `Engine`, `AnalyseOptions` and `Speed`, which describe the browser, were left out of `engine/types.ts`.
- `engine/beatModel.ts` declares the small part of an ONNX session that is used there.
- `readMusicXml` takes a parser as the last argument.
- New, from rules that were inside browser files: `engine/melody.ts`, `engine/beats.ts`, `engine/backing.ts`, `engine/models.ts`, `sheet/limits.ts`, `sheet/describe.ts` and `sheet/annotate.ts`.

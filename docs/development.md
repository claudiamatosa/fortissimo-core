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
3. Raise the commit in the `package.json` of the app and of the API, and run the checks there. The app has the commit in `allowScripts` too.

## Where the code came from

The files were copied from `src/core` of the app at commit `06eb7f7cca450bbd9b7e1e545f7df8c376f8f003` of `main` (2026-12-20), and the rules changed there up to commit `5afbc1050c8d39fef1b6d13812b16774e35d82c8` (2026-12-26) were brought over. Since 2026-12-27 the app imports the files from here and has no copies, so this is the only place to change a rule.

What changed on the way:

- `describe.test.ts` and `section.test.ts` of `score` need a whole song, so they stay in the app.
- `evenGrid`, `gridWithTempos` and `gridOf` came from `project/sheetSong.ts` into `score/grid.ts`.
- The checks of a score came from `project/readDetails.ts` into `score/readScore.ts` and `score/check.ts`.
- `MAX_SECONDS` and `LONGEST_SHEET` came from `audio/decode.ts` into `audio/limits.ts`.
- `Engine`, `AnalyseOptions` and `Speed`, which describe the browser, were left out of `engine/types.ts`. So were the parts of `engine/types.ts` and `sheet/types.ts` about a server chosen in the app: `Server`, the bytes sent, the place in the queue and the `server-` failure reasons.
- `engine/beatModel.ts` declares the small part of an ONNX session that is used there.
- `readMusicXml` takes a parser as the last argument.
- New, from rules that were inside browser files: `engine/melody.ts`, `engine/beats.ts`, `engine/backing.ts`, `engine/models.ts`, `sheet/limits.ts`, `sheet/describe.ts` and `sheet/annotate.ts`.

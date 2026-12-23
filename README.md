# fortissimo-core

The rules of [fortissimo](https://github.com/claudiamatosa/fortissimo) that turn notes, beats and pages of sheet music into notation. The app and [fortissimo-api](https://github.com/claudiamatosa/fortissimo-api) both use them from here, so that the same recording or page gives the same score in a browser and on a server.

> **Models.** `engine/models` pins SCNet small, which separates the voice in a recording. The author of SCNet states that the weights are under the MIT licence ([starrytong/SCNet issue 35](https://github.com/starrytong/SCNet/issues/35)). The model was trained on MUSDB18-HQ, which is offered "for educational purposes only"; whether those terms reach a trained model is not settled ([fortissimo issue 52](https://github.com/claudiamatosa/fortissimo/issues/52)). The code stays under the AGPL-3.0.

Nothing here needs a browser or a server. Models, ONNX sessions and the XML parser are passed in.

## What is here

- `score` turns notes into melody, rhythm and notation, reads and writes MusicXML, finds movements, and has every change the editor can make (`edit.ts`, which keeps measures full). `readScore.ts` checks a score that came from a file.
- `sheet` finds titles, composers and headings in the words of a page. `describe.ts` gives the title, composer and movements of music read from pages, and `annotate.ts` writes them into the MusicXML.
- `engine` has what turns model output into music: `melody.ts` (notes from Basic Pitch), `beats.ts` and `beatModel.ts` (Beat This!), `backing.ts`, the pinned models, and the failure reasons.
- `audio` has the sample rate, the longest song and WAV files.

## Using it

It is not on npm. Install it from GitHub at one exact commit:

```sh
npm install --save-exact "github:claudiamatosa/fortissimo-core#<commit>"
```

Imports follow the folders:

```ts
import { makeScore } from '@claudiamatosa/fortissimo-core/score/score';
import { toMusicXml } from '@claudiamatosa/fortissimo-core/score/musicxml';
import { describeSheet } from '@claudiamatosa/fortissimo-core/sheet/describe';
```

In a browser, `readMusicXml`, `describeSheet` and `annotateSheet` use the XML parser of the browser. Anywhere else, pass one as the last argument. It must report broken XML with a `parsererror` element, as jsdom does and linkedom does not:

```ts
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('');
const parser = {
  parse: (text: string) => new window.DOMParser().parseFromString(text, 'application/xml'),
  serialize: (document: Document) => new window.XMLSerializer().serializeToString(document),
};
```

## Working on it

```sh
nvm use          # the Node version in .nvmrc
npm install      # also builds dist
npm test
npm run lint     # Biome; npm run format fixes what it can
npm run typecheck
npm run build
```

To change a rule: change it here with its test, push, then raise the commit in the `package.json` of the app and of the API, and run their checks.

## Where it came from

The files were copied from `src/core` of the app at commit `06eb7f7cca450bbd9b7e1e545f7df8c376f8f003` of `main` (2026-12-20). Until the app imports them from here, changes made there after that commit have to be brought over: `git diff 06eb7f7..main -- src/core/score src/core/sheet src/core/engine src/core/audio` in the app shows them.

What changed on the way:

- `describe.test.ts` and `section.test.ts` of `score` need a whole song, so they stay in the app.
- `evenGrid` and `gridWithTempos` came from `project/sheetSong.ts` into `score/grid.ts`.
- The checks of a score came from `project/readDetails.ts` into `score/readScore.ts` and `score/check.ts`.
- `MAX_SECONDS` came from `audio/decode.ts` into `audio/limits.ts`.
- `engine/types.ts` lost `Engine`, `AnalyseOptions` and `Speed`, which describe the browser.
- `engine/beatModel.ts` declares the small part of an ONNX session it uses.
- `readMusicXml` takes a parser as its last argument.
- New, from rules that were inside browser files: `engine/melody.ts`, `engine/beats.ts`, `engine/backing.ts`, `engine/models.ts`, `sheet/limits.ts`, `sheet/describe.ts` and `sheet/annotate.ts`.

## Licence

[AGPL-3.0](LICENSE).

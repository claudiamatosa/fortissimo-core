# Using the package

Imports follow the folders:

```ts
import { makeScore } from '@claudiamatosa/fortissimo-core/score/score';
import { toMusicXml } from '@claudiamatosa/fortissimo-core/score/musicxml';
import { describeSheet } from '@claudiamatosa/fortissimo-core/sheet/describe';
```

Nothing here needs a browser or a server. Models, ONNX sessions and the XML parser are passed in.

## The main files

- `score` turns notes into melody, rhythm and notation, reads and writes MusicXML, and finds movements.
  - `edit.ts` has every change the editor can make, and keeps measures full.
  - `readScore.ts` checks a score that came from a file.
- `sheet` finds titles, composers and headings in the words of a page.
  - `limits.ts` has the most that is read at once, when to stop reading, and when a piece counts as hard to read.
  - `describe.ts` gives the title, composer and movements of music read from pages.
  - `annotate.ts` writes them into the MusicXML.
- `engine` turns model output into music.
  - `melody.ts` makes notes from the output of Basic Pitch.
  - `beats.ts` and `beatModel.ts` make beats with Beat This!.
  - `backing.ts` makes the backing track.
  - `models.ts` has the pinned models, and `types.ts` has the failure reasons.
- `audio` has the sample rate, the longest song and WAV files.

## Reading MusicXML outside a browser

In a browser, `readMusicXml`, `describeSheet` and `annotateSheet` use the XML parser of the browser. Anywhere else, pass one as the last argument. It must report broken XML with a `parsererror` element, as jsdom does and linkedom does not:

```ts
import { JSDOM } from 'jsdom';

const { window } = new JSDOM('');
const parser = {
  parse: (text: string) => new window.DOMParser().parseFromString(text, 'application/xml'),
  serialize: (document: Document) => new window.XMLSerializer().serializeToString(document),
};
```

## Models

`engine/models` pins SCNet small, which separates the voice in a recording. The author of SCNet states that the weights are under the MIT licence ([starrytong/SCNet issue 35](https://github.com/starrytong/SCNet/issues/35)). The model was trained on MUSDB18-HQ, which is offered "for educational purposes only"; whether those terms reach a trained model is not settled ([fortissimo issue 52](https://github.com/claudiamatosa/fortissimo/issues/52)). The code stays under the AGPL-3.0.

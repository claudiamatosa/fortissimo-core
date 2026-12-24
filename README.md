# fortissimo-core

The rules that turn notes, beats and pages of sheet music into music notation.

[fortissimo](https://github.com/claudiamatosa/fortissimo) is an app that runs in the browser, and [fortissimo-api](https://github.com/claudiamatosa/fortissimo-api) runs on a server. The rules are kept here so that the same recording or page gives the same score in both.

This package does not listen to audio or read pages. It works on the notes, beats and words that models have already found. To convert a file, use the app or the API.

## Install

The package is not on npm. Install it from GitHub at one exact commit:

```sh
npm install --save-exact "github:claudiamatosa/fortissimo-core#<commit>"
```

## Example

Turn three notes into a score, and the score into MusicXML, a format that notation programs can open:

```ts
import { toMusicXml } from '@claudiamatosa/fortissimo-core/score/musicxml';
import { makeScore } from '@claudiamatosa/fortissimo-core/score/score';

// Times are in seconds, and 67 is the G above middle C.
const melody = [
  { start: 0, end: 0.5, midi: 67 },
  { start: 0.5, end: 1, midi: 69 },
  { start: 1, end: 2, midi: 71 },
];
const grid = { beats: [0, 0.5, 1, 1.5, 2], beatsPerBar: 4, bpm: 120 };

const score = makeScore(melody, grid, 'Beginner');
const xml = toMusicXml(score, 'My song', 'Violin');
```

## What is here

| Folder   | For                                                                    |
| -------- | ---------------------------------------------------------------------- |
| `score`  | Making, editing and checking scores, and reading and writing MusicXML  |
| `sheet`  | Finding the title, the composer and the movements in sheet music       |
| `engine` | Turning the output of the models into notes, beats and a backing track |
| `audio`  | WAV files, the sample rate and the longest song                        |

## Read more

- [Using the package](docs/using.md): the main files, reading MusicXML outside a browser, and the models
- [Development](docs/development.md): the commands, how to change a rule, and where the code came from

## Work on the code

You need the Node version in `.nvmrc`.

```sh
npm install   # also builds dist
npm test
```

## Licence

The code is under the [AGPL-3.0](LICENSE). The models have separate licences.

**Check before commercial use:** the model that separates the voice, SCNet small, was trained on music offered "for educational purposes only". Whether those terms reach a trained model is not settled. See [Models](docs/using.md#models).

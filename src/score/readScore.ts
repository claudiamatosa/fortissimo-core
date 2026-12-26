import { barFinder, totalLength } from './bars.ts';
import { check, list, number, oneOf, record, text, whole } from './check.ts';
import { endOf } from './items.ts';
import { LONGEST_MOVEMENT_TITLE } from './movements.ts';
import type {
  Alter,
  Finger,
  Grace,
  Key,
  Loudness,
  Mark,
  MeasureSign,
  Meter,
  Score,
  Span,
  Tuplet,
  ViolinLine,
  ViolinString,
  WrittenNote,
  WrittenRest,
} from './types.ts';

/**
 * Checks a score that anyone could have made, and copies it. Each function throws unless every part is something
 * fortissimo could have written, because a bad value would be kept with the song and break it every time it is opened.
 */

const MOST_NOTES = 20_000;
const MOST_MEASURES = 3000;
/** Grace notes before one note. */
const MOST_GRACES = 8;
const MARKS: Mark[] = [
  'hold',
  'breath',
  'break',
  'staccato',
  'tenuto',
  'accent',
  'down-bow',
  'up-bow',
  'trill',
  'short-trill',
  'mordent',
  'turn',
  'tremolo',
  'pizz',
  'arco',
];
const LOUDNESSES: Loudness[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
const SPANS: Span[] = ['slur', 'crescendo', 'diminuendo'];
const FINGERS: Finger[] = [0, 1, 2, 3, 4];
const STRINGS: ViolinString[] = ['G', 'D', 'A', 'E'];
const ALTERS: Alter[] = [-1, 0, 1];
const SIGNS: MeasureSign[] = [
  'repeat-start',
  'repeat-end',
  'ending-1',
  'ending-2',
  'double-bar',
  'final-bar',
  'segno',
  'coda',
  'to-coda',
  'fine',
  'dc',
  'ds',
  'dc-al-fine',
  'dc-al-coda',
  'ds-al-fine',
  'ds-al-coda',
];

/** The violin part of a song from sheet music, which the app read from a file and will draw and play. */
export function readSheet(value: unknown): Score {
  const sheet = record(value);
  const measures = whole(sheet.measures, 1, MOST_MEASURES);
  const meters = readMeters(sheet.meters, measures);
  const bars = { meters, measures };
  return {
    ...readLine(sheet, bars),
    ...(sheet.signs !== undefined && { signs: readSigns(sheet.signs) }),
    key: readKey(sheet.key),
    meters,
    bpm: number(sheet.bpm, 1, 6000),
    measures,
    // The first one is always open in what is kept.
    ...(sheet.other !== undefined && { other: { violin: 2 as const, ...readLine(sheet.other, bars) } }),
    ...readMovements(sheet.movements, measures),
  };
}

/** The movements of a piece. A list that doesn't make sense is left out, as the music is fine without it. */
export function readMovements(value: unknown, measures: number): Pick<Score, 'movements'> {
  if (value === undefined) return {};
  try {
    const movements = list(value, measures, (item) => {
      const movement = record(item);
      const title =
        movement.title === undefined ? undefined : text(movement.title).trim().slice(0, LONGEST_MOVEMENT_TITLE);
      return {
        measure: whole(movement.measure, 0, measures - 1),
        ...(title && { title }),
        ...(movement.key !== undefined && { key: readKey(movement.key) }),
        ...(movement.bpm !== undefined && { bpm: number(movement.bpm, 20, 400) }),
      };
    });
    check(
      movements.every((m, i) => i === 0 || m.measure > movements[i - 1].measure),
      'movement order',
    );
    return movements.length ? { movements } : {};
  } catch {
    return {};
  }
}

/** The notes of one violin, which have to fit the measures. */
export function readLine(value: unknown, bars: Pick<Score, 'meters' | 'measures'>): ViolinLine {
  const line = record(value);
  const length = totalLength(bars);
  const notes = list(line.notes, MOST_NOTES, (note) => readNote(note, length));
  const rests = line.rests === undefined ? undefined : list(line.rests, MOST_NOTES, (rest) => readPlace(rest, length));
  checkSpacing([...notes, ...(rests ?? [])]);
  return {
    notes,
    ...(rests && { rests }),
    ...(line.tuplets !== undefined && { tuplets: readTuplets(line.tuplets, bars) }),
  };
}

const BEAT_TYPES = [1, 2, 4, 8, 16, 32] as const;

/** Time signatures, sorted, the first at the first measure. */
export function readMeters(value: unknown, measures: number): Meter[] {
  const meters = list(value, MOST_MEASURES, (item) => {
    const meter = record(item);
    return {
      measure: whole(meter.measure, 0, measures - 1),
      beats: whole(meter.beats, 1, 32),
      beatType: oneOf(BEAT_TYPES, meter.beatType),
    };
  });
  check(meters[0]?.measure === 0, 'first meter');
  check(
    meters.every((m, i) => i === 0 || m.measure > meters[i - 1].measure),
    'meter order',
  );
  return meters;
}

/** Tuplets in order, each inside one bar, with a sensible ratio. */
export function readTuplets(value: unknown, bars: Pick<Score, 'meters' | 'measures'>): Tuplet[] {
  const length = totalLength(bars);
  const measureAt = barFinder(bars);
  const tuplets = list(value, MOST_NOTES, (item) => {
    const tuplet = record(item);
    const start = whole(tuplet.start, 0, length - 1);
    const end = whole(tuplet.end, start + 1, length);
    check(measureAt(start) === measureAt(end - 1), 'tuplet across a bar line');
    return { start, end, actual: whole(tuplet.actual, 2, 16), normal: whole(tuplet.normal, 1, 16) };
  });
  check(
    tuplets.every((t, i) => i === 0 || t.start >= tuplets[i - 1].end),
    'tuplet order',
  );
  return tuplets;
}

export function readKey(value: unknown): Key {
  const key = record(value);
  return {
    tonic: whole(key.tonic, 0, 11),
    minor: oneOf([true, false], key.minor),
    fifths: whole(key.fifths, -7, 7),
    scale: list(key.scale, 12, (pitch) => whole(pitch, 0, 11)),
  };
}

/** Notes and rests may touch but never overlap. */
export function checkSpacing(places: { start: number; length: number }[]) {
  const items = [...places].sort((a, b) => a.start - b.start);
  check(
    items.every((item, i) => i === 0 || item.start >= endOf(items[i - 1])),
    'overlap',
  );
}

export function readPlace(value: unknown, length: number): WrittenRest {
  const item = record(value);
  const place = { start: whole(item.start, 0, length), length: whole(item.length, 1, length) };
  check(endOf(place) <= length, 'place');
  return {
    ...place,
    ...(item.marks !== undefined && { marks: list(item.marks, MARKS.length, (mark) => oneOf(MARKS, mark)) }),
  };
}

export function readNote(value: unknown, length: number): WrittenNote {
  const { midi, alter, tied, finger, string, loudness, spans, graces } = record(value);
  return {
    ...readPlace(value, length),
    midi: whole(midi, 0, 127),
    ...(graces !== undefined && { graces: list(graces, MOST_GRACES, readGrace) }),
    ...(alter !== undefined && { alter: oneOf(ALTERS, alter) }),
    ...(tied !== undefined && { tied: tied === true }),
    ...(finger !== undefined && { finger: oneOf(FINGERS, finger) }),
    ...(string !== undefined && { string: oneOf(STRINGS, string) }),
    ...(loudness !== undefined && { loudness: oneOf(LOUDNESSES, loudness) }),
    ...(spans !== undefined && {
      spans: Object.fromEntries(
        Object.entries(record(spans)).map(([span, end]) => [oneOf(SPANS, span), whole(end, 0, length)]),
      ),
    }),
  };
}

export function readGrace(value: unknown): Grace {
  const { midi, alter, slash, slur } = record(value);
  return {
    midi: whole(midi, 0, 127),
    ...(alter !== undefined && { alter: oneOf(ALTERS, alter) }),
    ...(slash !== undefined && { slash: slash === true }),
    ...(slur !== undefined && { slur: slur === true }),
  };
}

export const readSigns = (value: unknown) =>
  Object.fromEntries(
    Object.entries(record(value)).map(([measure, signs]) => [
      whole(Number(measure), 0, MOST_MEASURES),
      list(signs, SIGNS.length, (sign) => oneOf(SIGNS, sign)),
    ]),
  );

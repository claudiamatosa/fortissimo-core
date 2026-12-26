import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { type Help, toMusicXml } from './musicxml.ts';
import { readMusicXml } from './readMusicXml.ts';
import { SIXTEENTH as S } from './ticks.ts';
import type { Score } from './types.ts';
import { withViolin } from './violins.ts';

const score = (notes: Score['notes'], extra: Partial<Score> = {}): Score => ({
  notes,
  key: { tonic: 0, minor: false, fifths: 0, scale: [0, 2, 4, 5, 7, 9, 11] },
  meters: [{ measure: 0, beats: 4, beatType: 4 }],
  bpm: 96,
  measures: 1,
  ...extra,
});
const parse = (s: Score, title = 'Song') => new DOMParser().parseFromString(toMusicXml(s, title, 'Violin'), 'text/xml');
const durations = (bar: Element) =>
  [...bar.querySelectorAll('duration')].reduce((sum, d) => sum + Number(d.textContent), 0);

test('spells each note in the key of its movement', () => {
  const gMajor = { tonic: 7, minor: false, fifths: 1, scale: [7, 9, 11, 0, 2, 4, 6] };
  const gMinor = { tonic: 7, minor: true, fifths: -2, scale: [7, 9, 10, 0, 2, 3, 5] };
  const doc = parse(
    score([{ start: 3840, length: 3840, midi: 70 }], {
      key: gMajor,
      measures: 2,
      movements: [{ measure: 0 }, { measure: 1, key: gMinor }],
    }),
  );
  const pitch = doc.querySelector('note pitch')!;
  expect(pitch.querySelector('step')!.textContent).toBe('B');
  expect(pitch.querySelector('alter')!.textContent).toBe('-1');
  expect(doc.querySelector('note accidental')).toBeNull();
});

describe('movements', () => {
  const gMajor = { tonic: 7, minor: false, fifths: 1, scale: [7, 9, 11, 0, 2, 4, 6] };
  const notes = [0, 1, 2, 3].map((bar) => ({ start: bar * 3840, length: 3840, midi: 69 }));
  const piece = (movements?: Score['movements']) => score(notes, { measures: 4, movements });
  const bars = (doc: Document) => [...doc.querySelectorAll('part > measure')];

  test('starts each movement after the first on a new line, under its title', () => {
    const doc = parse(
      piece([
        { measure: 0, title: 'I. Allegro' },
        { measure: 2, title: 'II. Andante' },
      ]),
    );
    expect(bars(doc).map((bar) => Boolean(bar.querySelector('print[new-system="yes"]')))).toEqual([
      false,
      false,
      true,
      false,
    ]);
    expect(bars(doc).map((bar) => bar.querySelector('direction[id^="movement-"] words')?.textContent ?? null)).toEqual([
      'I. Allegro',
      null,
      'II. Andante',
      null,
    ]);
  });

  test('writes the key where a movement changes it', () => {
    const doc = parse(piece([{ measure: 0 }, { measure: 2, key: gMajor }]));
    expect(bars(doc).map((bar) => bar.querySelector('attributes > key > fifths')?.textContent ?? null)).toEqual([
      '0',
      null,
      '1',
      null,
    ]);
  });

  test('writes a piece without movements as before', () => {
    expect(toMusicXml(piece([]), 'Song', 'Violin')).toBe(toMusicXml(piece(), 'Song', 'Violin'));
    expect(toMusicXml(piece(), 'Song', 'Violin')).not.toContain('<print');
  });
});

test('fills every bar exactly', () => {
  const doc = parse(
    score(
      [
        { start: 2 * S, length: 7 * S, midi: 67 },
        { start: 13 * S, length: 8 * S, midi: 69 },
      ],
      { measures: 2 },
    ),
  );
  const bars = [...doc.querySelectorAll('measure')];
  expect(bars).toHaveLength(2);
  for (const bar of bars) expect(durations(bar)).toBe(16 * S);
});

test('ties a note across the bar line', () => {
  const doc = parse(score([{ start: 12 * S, length: 8 * S, midi: 67 }], { measures: 2 }));
  const pitched = [...doc.querySelectorAll('note')].filter((n) => n.querySelector('pitch'));
  expect(pitched).toHaveLength(2);
  expect(pitched[0].querySelector('tie')?.getAttribute('type')).toBe('start');
  expect(pitched[1].querySelector('tie')?.getAttribute('type')).toBe('stop');
});

test('writes three beats in a bar', () => {
  const doc = parse(
    score([{ start: 0, length: 12 * S, midi: 67 }], { meters: [{ measure: 0, beats: 3, beatType: 4 }] }),
  );
  expect(doc.querySelector('beats')?.textContent).toBe('3');
  expect(durations(doc.querySelector('measure')!)).toBe(12 * S);
});

test('spells black notes with flats in flat keys', () => {
  const doc = parse(
    score([{ start: 0, length: 16 * S, midi: 70 }], { key: { tonic: 5, minor: false, fifths: -1, scale: [] } }),
  );
  expect(doc.querySelector('step')?.textContent).toBe('B');
  expect(doc.querySelector('alter')?.textContent).toBe('-1');
});

test('escapes the song title', () => {
  expect(parse(score([]), 'Salt & <Light>').querySelector('work-title')?.textContent).toBe('Salt & <Light>');
});

test('leaves out characters that XML can’t hold, as in words read from a PDF', () => {
  const doc = parse(score([], { movements: [{ measure: 0, title: 'Grave \u0000\u0001' }] }), 'Sonata \u0000 \uFFFE');
  expect(doc.querySelector('parsererror')).toBeNull();
  expect(doc.querySelector('work-title')?.textContent).toBe('Sonata  ');
  expect(doc.querySelector('words')?.textContent).toBe('Grave ');
});

const first = (doc: Document) => doc.querySelector('note')!;

test('writes the symbols on a note', () => {
  const doc = parse(
    score([
      {
        start: 0,
        length: 4 * S,
        midi: 67,
        marks: ['hold', 'breath', 'staccato', 'tenuto', 'accent', 'up-bow', 'trill', 'pizz'],
        finger: 3,
        loudness: 'mf',
      },
      { start: 4 * S, length: 4 * S, midi: 67, marks: ['break', 'down-bow', 'arco'], finger: 0 },
    ]),
  );
  for (const name of ['fermata', 'breath-mark', 'staccato', 'tenuto', 'accent', 'up-bow', 'trill-mark'])
    expect(first(doc).querySelector(name), name).not.toBeNull();
  expect(first(doc).querySelector('fingering')?.textContent).toBe('3');
  const second = doc.querySelectorAll('note')[1];
  for (const name of ['caesura', 'down-bow']) expect(second.querySelector(name), name).not.toBeNull();
  expect([...doc.querySelectorAll('words')].map((w) => w.textContent)).toEqual(['pizz.', 'arco']);
  expect(doc.querySelector('dynamics mf')).not.toBeNull();
});

const THREE = [67, 69, 71].map((midi, i) => ({ start: i * 4 * S, length: 4 * S, midi }));
const texts = (doc: Document, tag: string) => [...doc.querySelectorAll(tag)].map((e) => e.textContent);

test('writes the finger of every note, and the string where it changes', () => {
  const doc = parse(score(THREE));
  expect(texts(doc, 'fingering')).toEqual(['3', '0', '1']);
  // Counted from the E string.
  expect(texts(doc, 'string')).toEqual(['3', '2']);
});

test('writes strings as letters below every note where it is shown', () => {
  const xml = toMusicXml(score(THREE), 'Song', 'Violin', { letters: true });
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  expect(texts(doc, 'lyric text')).toEqual(['D', 'A', 'A']);
  expect(doc.querySelector('string')).toBeNull();
  const named = toMusicXml(score(THREE), 'Song', 'Violin', { letters: true, names: (note) => `n${note.midi}` });
  const words = new DOMParser().parseFromString(named, 'text/xml');
  expect(texts(words, 'lyric[number="1"] text')).toEqual(['n67', 'n69', 'n71']);
  expect(texts(words, 'lyric[number="2"] text')).toEqual(['D', 'A', 'A']);
  const tied = score([
    { ...THREE[0], tied: true },
    { ...THREE[1], midi: 67 },
  ]);
  expect(toMusicXml(tied, 'Song', 'Violin', { letters: true }).match(/<lyric/g)).toHaveLength(1);
});

test('leaves out fingers or strings, also those someone chose', () => {
  const notes = THREE.map((n) => ({ ...n, finger: 1 as const }));
  const write = (help: Help) =>
    new DOMParser().parseFromString(toMusicXml(score(notes), 'Song', 'Violin', help), 'text/xml');
  expect(texts(write({ fingers: false }), 'fingering, string')).toEqual(['3', '2']);
  expect(texts(write({ strings: false }), 'fingering, string')).toEqual(['1', '1', '1']);
});

test('numbers only the notes played on another string than usual, where asked', () => {
  // A on the D string with the 4th finger, in place of the open A. B on the A string, higher than on the E string.
  // D on the D string, as usual.
  const notes = [
    { start: 0, length: 4 * S, midi: 69, string: 'D' as const, finger: 4 as const },
    { start: 4 * S, length: 4 * S, midi: 83, string: 'A' as const },
    { start: 8 * S, length: 4 * S, midi: 62 },
  ];
  const write = (help: Help) =>
    new DOMParser().parseFromString(toMusicXml(score(notes), 'Song', 'Violin', help), 'text/xml');
  const all = texts(write({ strings: false }), 'fingering');
  const unusual = texts(write({ strings: false, fingers: 'unusual' }), 'fingering');
  expect(all).toHaveLength(3);
  expect(unusual).toEqual(all.slice(0, 2));
});

test('numbers a tied note once', () => {
  const tied = score([
    { ...THREE[0], tied: true },
    { ...THREE[1], midi: 67 },
  ]);
  expect(texts(parse(tied), 'fingering')).toEqual(['3']);
  // Split by the bar line.
  const long = score([{ start: 12 * S, length: 8 * S, midi: 67 }], { measures: 2 });
  expect(texts(parse(long), 'fingering')).toEqual(['3']);
});

test('puts a hold at the end of a note that crosses the bar line, and its bowing at the start', () => {
  const doc = parse(score([{ start: 12 * S, length: 8 * S, midi: 67, marks: ['hold', 'up-bow'] }], { measures: 2 }));
  const pieces = [...doc.querySelectorAll('note')].filter((n) => n.querySelector('pitch'));
  expect(pieces.map((p) => [Boolean(p.querySelector('up-bow')), Boolean(p.querySelector('fermata'))])).toEqual([
    [true, false],
    [false, true],
  ]);
});

test('keeps placed rests and their holds', () => {
  const doc = parse(score([], { rests: [{ start: 0, length: 4 * S, marks: ['hold'] }] }));
  expect(first(doc).querySelector('rest')).not.toBeNull();
  expect(first(doc).querySelector('duration')?.textContent).toBe(String(4 * S));
  expect(first(doc).querySelector('fermata')).not.toBeNull();
});

test('ties neighbouring notes on request', () => {
  const doc = parse(
    score([
      { start: 0, length: 4 * S, midi: 67, tied: true },
      { start: 4 * S, length: 4 * S, midi: 67 },
    ]),
  );
  expect([...doc.querySelectorAll('tied')].map((t) => t.getAttribute('type'))).toEqual(['start', 'stop']);
});

test('numbers slurs that overlap, and ends hairpins after their last note', () => {
  const doc = parse(
    score([
      { start: 0, length: 4 * S, midi: 67, spans: { slur: 8 * S, crescendo: 4 * S } },
      { start: 4 * S, length: 4 * S, midi: 69, spans: { slur: 12 * S } },
      { start: 8 * S, length: 4 * S, midi: 71 },
      { start: 12 * S, length: 4 * S, midi: 72 },
    ]),
  );
  const slurs = [...doc.querySelectorAll('slur')].map((s) => `${s.getAttribute('type')} ${s.getAttribute('number')}`);
  expect(slurs).toEqual(['start 1', 'start 2', 'stop 1', 'stop 2']);
  const order = [...doc.querySelector('measure')!.children].map(
    (e) => e.querySelector('wedge')?.getAttribute('type') ?? e.tagName,
  );
  expect(order.slice(2, -1)).toEqual(['crescendo', 'note', 'note', 'stop', 'note', 'note']);
});

test('spells a note the way it was changed', () => {
  const doc = parse(score([{ start: 0, length: 16 * S, midi: 70, alter: -1 }]));
  expect(doc.querySelector('step')?.textContent).toBe('B');
});

test('writes repeats, endings and bar lines', () => {
  const doc = parse(
    score([], {
      measures: 5,
      signs: { 0: ['repeat-start'], 1: ['ending-1'], 2: ['ending-1', 'repeat-end'], 3: ['ending-2', 'double-bar'] },
    }),
  );
  const bars = [...doc.querySelectorAll('measure')].map((m) =>
    [...m.querySelectorAll('barline > *')].map(
      (e) =>
        `${e.parentElement!.getAttribute('location')} ${e.getAttribute('direction') ?? e.getAttribute('type') ?? e.textContent}`,
    ),
  );
  expect(bars).toEqual([
    ['left heavy-light', 'left forward'],
    ['left start'],
    ['right light-heavy', 'right stop', 'right backward'],
    ['left start', 'right light-light', 'right stop'],
    ['right light-heavy'],
  ]);
});

test('writes signs before a measure and jumps after it', () => {
  const doc = parse(score([{ start: 0, length: 16 * S, midi: 67 }], { signs: { 0: ['segno', 'ds-al-coda'] } }));
  const order = [...doc.querySelector('measure')!.children].map(
    (e) => e.querySelector('segno, words')?.outerHTML.replace(/ xmlns="[^"]*"/, '') ?? e.tagName,
  );
  expect(order.slice(2)).toEqual(['<segno/>', 'note', '<words font-style="italic">D.S. al Coda</words>', 'barline']);
  expect(doc.querySelector('sound[dalsegno]')).not.toBeNull();
});

test('writes a time signature where the meter changes', () => {
  const doc = parse(
    score([], {
      measures: 3,
      meters: [
        { measure: 0, beats: 4, beatType: 4 },
        { measure: 2, beats: 3, beatType: 8 },
      ],
    }),
  );
  const bars = [...doc.querySelectorAll('measure')];
  expect(bars.map((bar) => bar.querySelector('time beats')?.textContent ?? '')).toEqual(['4', '', '3']);
  expect(bars[2].querySelector('time beat-type')?.textContent).toBe('8');
  expect(bars.map(durations)).toEqual([16 * S, 16 * S, 6 * S]);
});

test('writes tuplets with brackets', () => {
  const doc = parse(
    score(
      [
        { start: 0, length: 320, midi: 67 },
        { start: 320, length: 320, midi: 69 },
        { start: 640, length: 320, midi: 71 },
      ],
      { tuplets: [{ start: 0, end: 960, actual: 3, normal: 2 }] },
    ),
  );
  const notes = [...doc.querySelectorAll('note')].slice(0, 3);
  expect(notes.map((n) => n.querySelector('type')?.textContent)).toEqual(['eighth', 'eighth', 'eighth']);
  expect(notes.map((n) => n.querySelector('duration')?.textContent)).toEqual(['320', '320', '320']);
  expect(notes.every((n) => n.querySelector('time-modification actual-notes')?.textContent === '3')).toBe(true);
  expect(notes.map((n) => n.querySelector('tuplet')?.getAttribute('type') ?? '')).toEqual(['start', '', 'stop']);
  expect(durations(doc.querySelector('measure')!)).toBe(16 * S);
});

test('writes grace notes before their note', () => {
  const doc = parse(score([{ start: 0, length: 16 * S, midi: 67, graces: [{ midi: 69 }, { midi: 71, slash: true }] }]));
  const notes = [...doc.querySelectorAll('note')];
  expect(
    notes.map((n) =>
      n.querySelector('grace')
        ? `grace${n.querySelector('grace')!.getAttribute('slash') === 'yes' ? '/' : ''}`
        : 'note',
    ),
  ).toEqual(['grace', 'grace/', 'note']);
  expect(notes.slice(0, 2).every((n) => !n.querySelector('duration'))).toBe(true);
});

// The round trip is tested with the reader, in readMusicXml.test.ts.

describe('two violins', () => {
  const low = { start: 0, length: 8 * S, midi: 60 };
  const duet = score([{ start: 0, length: 16 * S, midi: 72, marks: ['down-bow'] }], {
    measures: 2,
    signs: { 0: ['segno', 'repeat-end'], 1: ['fine'] },
    other: { violin: 2, notes: [low], tuplets: [] },
  });
  const read = (s: Score) =>
    new DOMParser().parseFromString(toMusicXml(s, 'Duet', ['Violin 1', 'Violin 2']), 'text/xml');

  test('are two parts with a bracket, each with its own notes', () => {
    const doc = read(duet);
    expect([...doc.querySelectorAll('part-name')].map((n) => n.textContent)).toEqual(['Violin 1', 'Violin 2']);
    expect(doc.querySelector('part-list group-symbol')?.textContent).toBe('bracket');
    const [first, second] = doc.querySelectorAll('part');
    expect([first.id, second.id]).toEqual(['P1', 'P2']);
    expect([first, second].map((p) => p.querySelector('octave')?.textContent)).toEqual(['5', '4']);
    for (const part of [first, second]) {
      expect(part.querySelectorAll('measure')).toHaveLength(2);
      for (const bar of part.querySelectorAll('measure')) expect(durations(bar)).toBe(16 * S);
      expect(part.querySelectorAll('repeat')).toHaveLength(1);
    }
  });

  test('have the tempo and jumps once, above the first', () => {
    const [first, second] = read(duet).querySelectorAll('part');
    for (const sign of ['metronome', 'segno', 'words', 'sound']) {
      expect(first.querySelector(sign)).not.toBeNull();
      expect(second.querySelector(sign)).toBeNull();
    }
  });

  test('are the same file whichever is open', () => {
    const names: [string, string] = ['a', 'b'];
    expect(toMusicXml(withViolin(duet, 2), 't', names)).toBe(toMusicXml(duet, 't', names));
  });

  test('one alone has the first name and no bracket', () => {
    const { other: _, ...alone } = duet;
    const doc = read(alone);
    expect(doc.querySelectorAll('part-name')).toHaveLength(1);
    expect(doc.querySelector('part-group')).toBeNull();
  });
});

test('writes a slur from a grace note to its note, and reads it back', async () => {
  const { readMusicXml } = await import('./readMusicXml.ts');
  const notes = [
    { start: 0, length: 8 * S, midi: 72, graces: [{ midi: 71 }, { midi: 74, slur: true }] },
    { start: 8 * S, length: 8 * S, midi: 76, graces: [{ midi: 77 }] },
  ];
  const xml = toMusicXml(score(notes), 'Song', 'Violin');
  const written = [...new DOMParser().parseFromString(xml, 'text/xml').querySelectorAll('note')];
  expect(written.map((n) => [...n.querySelectorAll('slur')].map((slur) => slur.getAttribute('type')))).toEqual([
    [],
    ['start'],
    ['stop'],
    [],
    [],
  ]);
  const back = readMusicXml(new TextEncoder().encode(xml).buffer as ArrayBuffer, 'song.musicxml').score;
  expect(back.notes.map((n) => n.graces)).toEqual(notes.map((n) => n.graces));
});

test('prints the speed of each movement when they have their own, and reads it back', () => {
  const score = readMusicXml(new Uint8Array(readFileSync('fixtures/movements.musicxml')).buffer, 'm.musicxml').score;
  const text = toMusicXml(score, 'Sonatina', 'Violin');
  expect(text.match(/<per-minute>\d+/g)).toEqual(['<per-minute>132', '<per-minute>88']);
  const again = readMusicXml(new TextEncoder().encode(text).buffer as ArrayBuffer, 'm.musicxml').score;
  expect(again.movements?.map(({ bpm }) => bpm)).toEqual(score.movements?.map(({ bpm }) => bpm));
  const same = { ...score, movements: score.movements!.map(({ bpm: _, ...rest }) => rest) };
  expect(toMusicXml(same, 'Sonatina', 'Violin').match(/<per-minute>/g)).toHaveLength(1);
});

test('says who wrote the music and what rights there are, where the format asks for them', () => {
  const about = { composer: 'Petzold & Bach', rights: 'From <1725>. Public domain' };
  const xml = toMusicXml(score(THREE), 'Song', 'Violin', {}, about);
  const doc = new DOMParser().parseFromString(xml, 'text/xml');
  const [work, identification, list] = doc.documentElement.children;
  expect([work, identification, list].map(({ tagName }) => tagName)).toEqual(['work', 'identification', 'part-list']);
  expect([...identification.children].map(({ tagName }) => tagName)).toEqual(['creator', 'rights']);
  expect(identification.querySelector('creator[type="composer"]')!.textContent).toBe('Petzold & Bach');
  expect(identification.querySelector('rights')!.textContent).toBe('From <1725>. Public domain');
  expect(readMusicXml(new TextEncoder().encode(xml).buffer as ArrayBuffer, 'x.musicxml').composer).toBe(
    'Petzold & Bach',
  );
  expect(toMusicXml(score(THREE), 'Song', 'Violin', {}, {})).not.toContain('identification');
});

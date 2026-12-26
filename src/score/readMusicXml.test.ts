import { readFileSync } from 'node:fs';
import { zipSync } from 'fflate';
import { describe, expect, test } from 'vitest';
import { EngineError } from '../engine/types.ts';
import { ATTRIBUTES, bytes, musicXml, mxl, note, odeToJoy } from '../test/musicXml.ts';
import { barLength, barStart } from './bars.ts';
import { endOf } from './items.ts';
import { toMusicXml } from './musicxml.ts';
import { playOrder } from './playOrder.ts';
import { isSheetMusic, readMusicXml } from './readMusicXml.ts';
import { fingerings } from './strings.ts';
import { SIXTEENTH as S } from './ticks.ts';

const read = (xml: string, name = 'song.musicxml') => readMusicXml(bytes(xml), name);
const violin = (...measures: string[]) => musicXml({ parts: [{ name: 'Violin', measures }] });
const reason = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error instanceof EngineError ? error.reason : String(error);
  }
  return 'no error';
};

describe('Ode to Joy', () => {
  const { score, piano, title } = readMusicXml(odeToJoy(), 'ode-to-joy.musicxml');

  test('reads the violin part', () => {
    expect(title).toBe('Ode to Joy');
    expect(score).toMatchObject({ measures: 16, meters: [{ measure: 0, beats: 4, beatType: 4 }], bpm: 96 });
    expect(score.key).toMatchObject({ fifths: 2, tonic: 2, minor: false });
    expect(score.notes).toHaveLength(62);
    expect(score.notes[0]).toEqual({ start: 0, length: 4 * S, midi: 78 });
    expect(score.notes.find((n) => n.start === 48 * S)).toMatchObject({ length: 6 * S, midi: 78 });
  });

  test('reads every piano note', () => {
    expect(piano).toHaveLength(192 + 32);
    expect(piano.filter((n) => n.start === 0).map((n) => n.midi)).toEqual([50, 62, 66, 69]);
  });
});

test('keeps the top note of chords and the first voice', () => {
  const { score } = read(
    violin(
      note('C5', 2) +
        note('E5', 2, '', { chord: true }) +
        note('D5', 2) +
        '<backup><duration>4</duration></backup>' +
        note('G4', 4, '', { voice: 2 }),
    ),
  );
  expect(score.notes).toEqual([
    { start: 0, length: 8 * S, midi: 76 },
    { start: 8 * S, length: 8 * S, midi: 74 },
  ]);
});

test('keeps triplets exactly', () => {
  const attributes = ATTRIBUTES.replace('<divisions>1</divisions>', '<divisions>3</divisions>');
  const { score } = readMusicXml(
    bytes(
      musicXml({
        parts: [
          { name: 'Violin', attributes, measures: [note('C5', 1) + note('D5', 1) + note('E5', 1) + note('F5', 9)] },
        ],
      }),
    ),
    'triplets.musicxml',
  );
  expect(score.notes.map((n) => [n.start, n.length])).toEqual([
    [0, 320],
    [320, 320],
    [640, 320],
    [960, 12 * S],
  ]);
});

test('pads a pickup measure', () => {
  const xml = violin(note('G4', 1), note('C5', 4)).replace(
    '<measure number="1">',
    '<measure number="0" implicit="yes">',
  );
  const { score } = read(xml);
  expect(score.notes.map((n) => n.start)).toEqual([12 * S, 16 * S]);
  expect(score.measures).toBe(2);
});

test('counts 6/8 as three crotchets', () => {
  const attributes = ATTRIBUTES.replace(
    '<beats>4</beats><beat-type>4</beat-type>',
    '<beats>6</beats><beat-type>8</beat-type>',
  );
  const { score } = readMusicXml(
    bytes(musicXml({ parts: [{ name: 'Violin', attributes, measures: [note('C5', 3), note('D5', 3)] }] })),
    'six.musicxml',
  );
  expect(score.meters).toEqual([{ measure: 0, beats: 6, beatType: 8 }]);
  expect(barLength(score.meters[0])).toBe(12 * S);
  expect(score.notes[1].start).toBe(12 * S);
});

describe('names of notes', () => {
  const D_MINOR = ATTRIBUTES.replace('<fifths>0', '<fifths>-1');
  const read = (measures: string[]) =>
    readMusicXml(bytes(musicXml({ parts: [{ name: 'Violin', attributes: D_MINOR, measures }] })), 'a.musicxml').score;

  test('are kept as written where the key would give another', () => {
    const { notes } = read([note('C#5', 1) + note('Bb4', 1) + note('E#4', 1) + note('F4', 1)]);
    expect(notes.map(({ midi, alter }) => [midi, alter])).toEqual([
      [73, 1],
      // As the key has them.
      [70, undefined],
      [65, 1],
      [65, undefined],
    ]);
  });

  test('are kept for grace notes too, and come back from an export', () => {
    const grace =
      '<note><grace/><pitch><step>C</step><alter>1</alter><octave>5</octave></pitch><voice>1</voice></note>';
    const score = read([grace + note('D5', 3) + note('G#4', 1)]);
    expect(score.notes[0].graces).toEqual([{ midi: 73, alter: 1 }]);
    expect(score.notes[1]).toMatchObject({ midi: 68, alter: 1 });
    const again = readMusicXml(bytes(toMusicXml(score, 'Test', 'Violin')), 'a.musicxml').score;
    // An export also writes the fingers.
    expect(again.notes).toMatchObject(score.notes);
  });

  test('follow the key where a sign is one the app has no sign for', () => {
    const doubled = note('F#4', 4).replace('<alter>1', '<alter>2');
    expect(read([doubled]).notes[0]).toEqual({ start: 0, length: 4 * 960, midi: 67 });
  });
});

test('keeps ties, fingering, dynamics and articulations', () => {
  const marks =
    '<notations><tied type="start"/><articulations><staccato/><accent/><tenuto/></articulations><fermata/><technical><down-bow/><fingering>3</fingering></technical></notations>';
  const { score } = read(
    violin(
      '<direction><direction-type><dynamics><mf/></dynamics></direction-type></direction>' +
        note('C5', 2, marks) +
        note('C5', 2, '<notations><technical><up-bow/></technical></notations>'),
    ),
  );
  expect(score.notes[0]).toMatchObject({
    tied: true,
    finger: 3,
    loudness: 'mf',
    marks: expect.arrayContaining(['staccato', 'accent', 'tenuto', 'hold', 'down-bow']),
  });
  expect(score.notes[1].marks).toEqual(['up-bow']);
});

describe('slurs', () => {
  const slur = (...ends: [type: 'start' | 'stop', number?: number][]) =>
    `<notations>${ends.map(([type, number]) => `<slur type="${type}"${number ? ` number="${number}"` : ''}/>`).join('')}</notations>`;
  const slurs = (...measures: string[]) =>
    read(violin(...measures)).score.notes.flatMap((n) => (n.spans ? [[n.start / 960, n.spans.slur! / 960]] : []));

  test('go from their first note to their last, also over a bar line', () => {
    expect(
      slurs(
        note('C5', 1, slur(['start'])) +
          note('D5', 1) +
          note('E5', 1, slur(['stop'])) +
          note('F5', 1, slur(['start', 1])),
        note('G5', 4, slur(['stop', 1])),
      ),
    ).toEqual([
      [0, 2],
      [3, 4],
    ]);
  });

  test('can end where the next one begins', () => {
    const both = slur(['stop'], ['start']);
    expect(slurs(note('C5', 1, slur(['start'])) + note('D5', 1, both) + note('E5', 1, both) + note('F5', 1))).toEqual([
      [0, 1],
      [1, 2],
    ]);
  });

  test('are told apart by number, and the shorter of two that begin together is kept', () => {
    expect(
      slurs(
        note('C5', 1, slur(['start', 1], ['start', 2])) +
          note('D5', 1, slur(['stop', 2])) +
          note('E5', 1, slur(['start', 2])) +
          note('F5', 1, slur(['stop', 1], ['stop', 2])),
      ),
    ).toEqual([
      [0, 1],
      [2, 3],
    ]);
  });

  test('on one note of a chord belong to the note that is kept', () => {
    const chord = (extra: string) => note('E5', 2) + note('C5', 2, extra, { chord: true });
    expect(slurs(chord(slur(['start'])) + chord(slur(['stop'])))).toEqual([[0, 2]]);
  });

  test('from a grace note begin on the note after it, unless they end there', () => {
    const grace = (pitch: string) =>
      note(pitch, 1, slur(['start']))
        .replace(/<duration>\d<\/duration>/, '')
        .replace('<note>', '<note><grace/>');
    expect(slurs(grace('B4') + note('C5', 2, slur(['stop'])) + note('D5', 2))).toEqual([]);
    expect(slurs(grace('B4') + note('C5', 2) + note('D5', 2, slur(['stop'])))).toEqual([[0, 2]]);
  });

  test('without both ends are left out', () => {
    expect(slurs(note('C5', 2, slur(['stop'])) + note('D5', 2, slur(['start'])))).toEqual([]);
  });

  test('in another voice or staff are not mixed in', () => {
    const backup = '<backup><duration>4</duration></backup>';
    expect(
      slurs(
        note('C5', 2, slur(['start'])) +
          note('D5', 2) +
          backup +
          note('C4', 4, slur(['stop']), { voice: 2 }) +
          backup +
          note('C3', 4, slur(['stop']), { staff: 2 }),
      ),
    ).toEqual([]);
  });

  test('come back from a score that was exported', () => {
    const { score } = read(violin(note('C5', 2, slur(['start'])) + note('D5', 2, slur(['stop']))));
    const again = read(toMusicXml(score, 'Song', 'Violin')).score;
    expect(again.notes[0].spans).toEqual({ slur: 2 * 960 });
  });
});

test('reads strings, open strings and fingers, and nothing else in their place', () => {
  const technical = (xml: string) => note('A4', 1, `<notations><technical>${xml}</technical></notations>`);
  const { score } = read(
    violin(
      technical('<string>3</string>') +
        technical('<open-string/>') +
        technical('<fingering>0</fingering>') +
        technical(''),
      technical('<string>7</string>') + technical('<fingering/>') + technical('<fingering>constructor</fingering>'),
    ),
  );
  expect(score.notes.map(({ string, finger }) => [string, finger])).toEqual([
    ['D', undefined],
    [undefined, 0],
    [undefined, 0],
    ...new Array(4).fill([undefined, undefined]),
  ]);
});

test('keeps the strings and fingers of a score it wrote', () => {
  const { score } = read(
    violin(note('A4', 2, '<notations><technical><fingering>4</fingering></technical></notations>') + note('A4', 2)),
  );
  const again = read(toMusicXml(score, 'Song', 'Violin')).score;
  expect([...fingerings(again)]).toEqual([...fingerings(score)]);
});

test('keeps repeats, endings and the final bar line', () => {
  const { score } = read(
    violin(
      `<barline location="left"><repeat direction="forward"/></barline>${note('C5', 4)}`,
      '<barline location="left"><ending number="1" type="start"/></barline>' +
        note('D5', 4) +
        '<barline location="right"><repeat direction="backward"/></barline>',
      '<barline location="left"><ending number="2" type="start"/></barline>' +
        note('E5', 4) +
        '<barline location="right"><bar-style>light-heavy</bar-style></barline>',
    ),
  );
  expect(score.signs).toEqual({ 0: ['repeat-start'], 1: ['ending-1', 'repeat-end'], 2: ['ending-2', 'final-bar'] });
});

test('marks every measure of an ending that is longer than one', () => {
  const ending = (location: string, number: number, type: string, more = '') =>
    `<barline location="${location}"><ending number="${number}" type="${type}"/>${more}</barline>`;
  const { score } = read(
    violin(
      note('C5', 4),
      ending('left', 1, 'start') + note('D5', 4),
      note('D5', 4),
      note('D5', 4) + ending('right', 1, 'stop', '<repeat direction="backward"/>'),
      ending('left', 2, 'start') + note('E5', 4),
      note('E5', 4) + ending('right', 2, 'discontinue'),
      note('F5', 4),
    ),
  );
  expect(score.signs).toEqual({
    1: ['ending-1'],
    2: ['ending-1'],
    3: ['ending-1', 'repeat-end'],
    4: ['ending-2'],
    5: ['ending-2'],
  });
  expect(playOrder(score)).toEqual([0, 1, 2, 3, 0, 4, 5, 6]);
});

test('uses the first part when no part is a violin, and finds the piano by its two staves', () => {
  const twoStaves = ATTRIBUTES.replace('</attributes>', '<staves>2</staves></attributes>');
  const { score, piano } = readMusicXml(
    bytes(
      musicXml({
        parts: [
          { name: 'Flute', measures: [note('A5', 4)] },
          {
            name: 'Keys',
            attributes: twoStaves,
            measures: [
              `${note('C4', 4, '', { staff: 1 })}<backup><duration>4</duration></backup>${note('C3', 4, '', { staff: 2 })}`,
            ],
          },
        ],
      }),
    ),
    'duet.musicxml',
  );
  expect(score.notes[0].midi).toBe(81);
  expect(piano.map((n) => n.midi)).toEqual([48, 60]);
});

test('reads the tempo, or uses 96', () => {
  expect(read(violin(note('C5', 4))).score.bpm).toBe(96);
  expect(read(violin(`<direction><sound tempo="120"/></direction>${note('C5', 4)}`)).score.bpm).toBe(120);
});

test('opens compressed .mxl files', () => {
  const { score } = readMusicXml(mxl(violin(note('C5', 4)), 'inside/score.xml'), 'song.mxl');
  expect(score.notes).toEqual([{ start: 0, length: 16 * S, midi: 72 }]);
});

test('fails with no-music when there are no notes', () => {
  expect(reason(() => read(violin(note(null, 4))))).toBe('no-music');
});

test('refuses entities, broken files, huge files and too many notes', () => {
  const entity = violin(note('C5', 4)).replace('<score-partwise', '<!DOCTYPE s [<!ENTITY a "aaaa">]><score-partwise');
  expect(reason(() => read(entity))).toBe('unreadable');
  expect(reason(() => read('<score-partwise><part'))).toBe('unreadable');
  expect(reason(() => readMusicXml(new ArrayBuffer(20_000_001), 'big.musicxml'))).toBe('unreadable');
  const many = violin(...Array.from({ length: 5001 }, () => note('C5', 1).repeat(4)));
  expect(reason(() => read(many))).toBe('unreadable');
});

test('knows sheet music by its file name', () => {
  expect(['a.musicxml', 'b.MXL', 'c.xml'].map(isSheetMusic)).toEqual([true, true, true]);
  expect(['a.mp3', 'b.pdf', 'musicxml'].map(isSheetMusic)).toEqual([false, false, false]);
});

test('refuses music longer than a recording could be', () => {
  const slow = (bpm: number, bars: number) =>
    violin(
      `<direction><sound tempo="${bpm}"/></direction>${note('C5', 4)}`,
      ...Array.from({ length: bars - 1 }, () => note('C5', 4)),
    );
  expect(reason(() => read(slow(20, 3000)))).toBe('too-long');
  expect(read(slow(5, 2)).score.bpm).toBe(96);
});

describe('files the app cannot use as they are', () => {
  const bars = (attributes: string, ...measures: string[]) =>
    readMusicXml(bytes(musicXml({ parts: [{ name: 'Violin', attributes, measures }] })), 'bars.musicxml');
  const time = (beats: number, type: number) =>
    ATTRIBUTES.replace(
      '<beats>4</beats><beat-type>4</beat-type>',
      `<beats>${beats}</beats><beat-type>${type}</beat-type>`,
    );

  test('reads 5/8, 6/8 and 7/8 bars at their own length', () => {
    for (const beats of [5, 6, 7]) {
      const { score } = bars(time(beats, 8), note('C5', beats / 2), note('D5', beats / 2));
      expect(score.meters).toEqual([{ measure: 0, beats, beatType: 8 }]);
      expect(score.notes.map((n) => [n.start, n.length])).toEqual([
        [0, beats * 480],
        [beats * 480, beats * 480],
      ]);
    }
  });

  test('reads 64th notes exactly', () => {
    const attributes = ATTRIBUTES.replace('<divisions>1</divisions>', '<divisions>16</divisions>');
    const { score } = bars(attributes, note('C5', 1) + note('D5', 1) + note('E5', 62));
    expect(score.notes.map((n) => n.length)).toEqual([60, 60, 3720]);
  });

  test('says when a later time signature cannot be written', () => {
    const change = `<attributes><time><beats>2</beats><beat-type>5</beat-type></time></attributes>${note('C5', 2)}`;
    expect(reason(() => read(violin(note('C5', 4), change)))).toBe('time-signature');
  });

  test('reads time signatures in quavers', () => {
    expect(bars(time(9, 8), note('C5', 4) + note('D5', 0.5)).score.meters).toEqual([
      { measure: 0, beats: 9, beatType: 8 },
    ]);
    expect(bars(time(3, 8), note('C5', 1) + note('D5', 0.5)).score.notes.map((n) => n.length)).toEqual([960, 480]);
    expect(reason(() => bars(time(3, 5), note('C5', 1)))).toBe('time-signature');
  });

  test('keeps every note inside the score, even from an overfull last bar', () => {
    const { score } = read(violin(note('C5', 4), note('D5', 4) + note('E5', 4)));
    expect(score.measures).toBe(2);
    expect(score.notes.every((n) => endOf(n) <= 32 * S)).toBe(true);
    expect(score.notes.map((n) => n.midi)).toEqual([72, 74]);
  });

  test('refuses lengths and moves that are not ordinary numbers', () => {
    for (const bad of ['1e300', 'many', '-4', '0'])
      expect(
        reason(() =>
          read(violin(`<note><pitch><step>C</step><octave>5</octave></pitch><duration>${bad}</duration></note>`)),
        ),
      ).toBe(bad === '0' ? 'no-music' : 'unreadable');
    expect(reason(() => read(violin(`<backup><duration>8</duration></backup>${note('C5', 4)}`)))).toBe('unreadable');
    expect(
      reason(() => bars(ATTRIBUTES.replace('<divisions>1</divisions>', '<divisions>0.5</divisions>'), note('C5', 4))),
    ).toBe('unreadable');
  });

  test('leaves out pitches no instrument has, and keeps the key within seven sharps or flats', () => {
    const { score } = read(violin(note('C5', 2) + note('C5', 2).replace('<octave>5</octave>', '<octave>99</octave>')));
    expect(score.notes.map((n) => n.midi)).toEqual([72]);
    const nine = bars(ATTRIBUTES.replace('<fifths>0</fifths>', '<fifths>9</fifths>'), note('C5', 4));
    expect(nine.score.key.fifths).toBe(7);
  });

  test('keeps notes shorter than a sixteenth', () => {
    const attributes = ATTRIBUTES.replace('<divisions>1</divisions>', '<divisions>8</divisions>');
    const thirtySeconds =
      ['C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6'].map((p) => note(p, 1)).join('') + note('C5', 24);
    const music = bars(attributes, thirtySeconds);
    expect(music.score.notes.map((n) => n.length)).toEqual([120, 120, 120, 120, 120, 120, 120, 120, 2880]);
  });

  test('opens only the score an .mxl names', () => {
    const enc = (t: string) => new TextEncoder().encode(t);
    const container = (path: string) =>
      enc(`<container><rootfiles><rootfile full-path="${path}"/></rootfiles></container>`);
    const files = { 's.xml': enc(violin(note('C5', 4))), 'big.bin': new Uint8Array(1000) };
    const good = zipSync({ 'META-INF/container.xml': container('s.xml'), ...files });
    expect(readMusicXml(good.buffer as ArrayBuffer, 'x.mxl').score.notes).toHaveLength(1);
    const missing = zipSync({ 'META-INF/container.xml': container('gone.xml'), ...files });
    expect(reason(() => readMusicXml(missing.buffer as ArrayBuffer, 'x.mxl'))).toBe('unreadable');
  });
});

describe('exact rhythms', () => {
  const tm = (actual: number, normal: number) =>
    `<time-modification><actual-notes>${actual}</actual-notes><normal-notes>${normal}</normal-notes></time-modification>`;
  const thirds = ATTRIBUTES.replace('<divisions>1</divisions>', '<divisions>3</divisions>');
  const inThirds = (...measures: string[]) =>
    readMusicXml(bytes(musicXml({ parts: [{ name: 'Violin', attributes: thirds, measures }] })), 'x.musicxml');
  const grace = (pitch: string, slash = false) =>
    note(pitch, 0)
      .replace('<duration>0</duration>', '')
      .replace('<note>', `<note><grace${slash ? ' slash="yes"' : ''}/>`);

  test('reads triplets as a tuplet', () => {
    const { score } = inThirds(
      note('C5', 1, tm(3, 2)) + note('D5', 1, tm(3, 2)) + note('E5', 1, tm(3, 2)) + note('F5', 9),
    );
    expect(score.tuplets).toEqual([{ start: 0, end: 960, actual: 3, normal: 2 }]);
    expect(score.notes.map((n) => n.length)).toEqual([320, 320, 320, 2880]);
    expect(score.notes[0]).toEqual({ start: 0, length: 320, midi: 72 });
  });

  test('keeps triplets in a row apart', () => {
    const bracket = (type: string) => `<notations><tuplet type="${type}"/></notations>`;
    const group = (pitches: string[], brackets: boolean) =>
      pitches
        .map((p, i) =>
          note(
            p,
            1,
            tm(3, 2) + (brackets && i === 0 ? bracket('start') : '') + (brackets && i === 2 ? bracket('stop') : ''),
          ),
        )
        .join('');
    for (const brackets of [true, false]) {
      const { score } = inThirds(
        group(['C5', 'D5', 'E5'], brackets) + group(['F5', 'G5', 'A5'], brackets) + note('B5', 6),
      );
      expect(score.tuplets, String(brackets)).toEqual([
        { start: 0, end: 960, actual: 3, normal: 2 },
        { start: 960, end: 1920, actual: 3, normal: 2 },
      ]);
    }
    const mixed = inThirds(
      note('C5', 2, tm(3, 2)) + note('D5', 1, tm(3, 2)) + group(['E5', 'F5', 'G5'], false) + note('A5', 6),
    );
    expect(mixed.score.tuplets?.map((t) => [t.start, t.end])).toEqual([
      [0, 960],
      [960, 1920],
    ]);
  });

  test('lists rests inside a tuplet', () => {
    const { score } = inThirds(
      note('C5', 1, tm(3, 2)) + note(null, 1, tm(3, 2)) + note('E5', 1, tm(3, 2)) + note('F5', 9),
    );
    expect(score.rests).toEqual([{ start: 320, length: 320 }]);
    expect(score.tuplets).toEqual([{ start: 0, end: 960, actual: 3, normal: 2 }]);
  });

  test('reads quintuplets', () => {
    const fifths = ATTRIBUTES.replace('<divisions>1</divisions>', '<divisions>5</divisions>');
    const five = ['C5', 'D5', 'E5', 'F5', 'G5'].map((p) => note(p, 1, tm(5, 4))).join('') + note('A5', 15);
    const { score } = readMusicXml(
      bytes(musicXml({ parts: [{ name: 'Violin', attributes: fifths, measures: [five] }] })),
      'q.musicxml',
    );
    expect(score.tuplets).toEqual([{ start: 0, end: 960, actual: 5, normal: 4 }]);
    expect(score.notes.slice(0, 5).map((n) => n.length)).toEqual([192, 192, 192, 192, 192]);
  });

  test('keeps a slur from a grace note to the note it leads into, with the grace note', () => {
    const slurFrom = (pitch: string) =>
      grace(pitch).replace('</note>', '<notations><slur type="start" number="1"/></notations></note>');
    const end = '<notations><slur type="stop" number="1"/></notations>';
    const { score } = read(violin(grace('B4') + slurFrom('D5') + note('C5', 2, end) + note('E5', 2)));
    expect(score.notes[0].graces).toEqual([{ midi: 71 }, { midi: 74, slur: true }]);
    expect(score.notes.every((n) => n.spans === undefined)).toBe(true);
    // One that goes on past that note is a slur from the note, as before.
    const longer = read(violin(slurFrom('D5') + note('C5', 2) + note('E5', 2, end))).score;
    expect(longer.notes[0].graces).toEqual([{ midi: 74 }]);
    expect(longer.notes[0].spans).toEqual({ slur: longer.notes[1].start });
  });

  test('attaches grace notes to the note after them', () => {
    const { score } = read(violin(grace('D5') + grace('E5', true) + note('C5', 4)));
    expect(score.notes).toEqual([
      { start: 0, length: 16 * S, midi: 72, graces: [{ midi: 74 }, { midi: 76, slash: true }] },
    ]);
  });

  test('puts grace notes before a double stop on its top note', () => {
    const chord = note('G4', 4) + note('D5', 4).replace('<note>', '<note><chord/>');
    expect(read(violin(grace('B5') + chord)).score.notes).toEqual([
      { start: 0, length: 16 * S, midi: 74, graces: [{ midi: 83 }] },
    ]);
  });

  test('keeps the last eight grace notes of a long run', () => {
    const run = ['C5', 'D5', 'E5', 'F5', 'G5', 'A5', 'B5', 'C6', 'D6', 'E6'].map((p) => grace(p)).join('');
    expect(read(violin(run + note('C5', 4))).score.notes[0].graces?.map((g) => g.midi)).toEqual(
      [74, 76, 77, 79, 81, 83, 84, 86, 88].slice(-8),
    );
  });

  test('reads every change of time signature', () => {
    const change = (beats: number, type: number) =>
      `<attributes><time><beats>${beats}</beats><beat-type>${type}</beat-type></time></attributes>`;
    const { score } = read(
      violin(note('C5', 4), change(3, 8) + note('D5', 1.5), note('E5', 1.5), change(4, 4) + note('F5', 4)),
    );
    expect(score.meters).toEqual([
      { measure: 0, beats: 4, beatType: 4 },
      { measure: 1, beats: 3, beatType: 8 },
      { measure: 3, beats: 4, beatType: 4 },
    ]);
    expect(score.notes.map((n) => n.start)).toEqual([0, 3840, 5280, 6720]);
  });

  test('keeps a time signature given twice in one bar', () => {
    const three = '<attributes><time><beats>3</beats><beat-type>4</beat-type></time></attributes>';
    const { score } = read(violin(note('C5', 4), three + three + note('D5', 3)));
    expect(score.meters).toEqual([
      { measure: 0, beats: 4, beatType: 4 },
      { measure: 1, beats: 3, beatType: 4 },
    ]);
  });

  test('keeps the first key when the key changes', () => {
    const { score } = read(
      violin(note('C5', 4), `<attributes><key><fifths>3</fifths></key></attributes>${note('D5', 4)}`),
    );
    expect(score.key.fifths).toBe(0);
  });

  test('round trip keeps tuplets, graces and meters', () => {
    const first = inThirds(
      note('C5', 1, tm(3, 2)) + note('D5', 1, tm(3, 2)) + note('E5', 1, tm(3, 2)) + grace('G5', true) + note('F5', 9),
      `<attributes><time><beats>3</beats><beat-type>8</beat-type></time></attributes>${note('G5', 4.5)}`,
    ).score;
    const again = readMusicXml(
      bytes(toMusicXml(first, 'Song', 'Violin', { fingers: false, strings: false })),
      'again.musicxml',
    ).score;
    // The writer ends the music with a final bar line.
    expect({ ...again, signs: undefined }).toEqual({ ...first, signs: undefined });
  });
});

test('reads who wrote the music, when the file says', () => {
  const xml = new TextDecoder().decode(odeToJoy());
  expect(readMusicXml(odeToJoy(), 'ode.musicxml').composer).toBeUndefined();
  const credited = (type: string) =>
    xml.replace(
      '<part-list>',
      `<identification><creator type="${type}"> L. van Beethoven </creator></identification><part-list>`,
    );
  expect(read(credited('composer')).composer).toBe('L. van Beethoven');
  expect(read(credited('arranger')).composer).toBeUndefined();
});

const inKey = (fifths: number, extra = '') =>
  ATTRIBUTES.replace('<fifths>0</fifths>', `<fifths>${fifths}</fifths>`).replace(
    '</attributes>',
    `${extra}</attributes>`,
  );

test('makes the backing from every part that isn’t the violin, where there is no piano', () => {
  const { score, piano } = readMusicXml(
    bytes(
      musicXml({
        parts: [
          { name: 'Violin', measures: [note('A5', 4)] },
          { name: 'Viola', measures: [note('C4', 2) + note('D4', 2)] },
          { name: 'Violoncello', measures: [note('C3', 4)] },
        ],
      }),
    ),
    'trio.musicxml',
  );
  expect(score.notes[0].midi).toBe(81);
  expect(piano.map((n) => n.midi)).toEqual([60, 48, 62]);
  expect(piano.map((n) => n.start)).toEqual([0, 0, piano[2].start]);
  expect(piano[2].start).toBeGreaterThan(0);
});

test('says which backing notes are for strings and winds, and leaves the piano as it is', () => {
  const { piano } = readMusicXml(
    bytes(
      musicXml({
        parts: [
          { name: 'Violin', measures: [note('A5', 4)] },
          { name: 'Viola', measures: [note('C4', 4)] },
          { name: 'Oboe', measures: [note('D4', 4)] },
          { name: 'Piano', measures: [note('E4', 4)] },
        ],
      }),
    ),
    'quartet.musicxml',
  );
  expect(piano.map((n) => n.instrument)).toEqual(['strings', 'winds', undefined]);
  expect(piano[2]).not.toHaveProperty('instrument');
});

test('finds the instrument of a part without a name by the sound or the MIDI program', () => {
  const xml = musicXml({
    parts: [
      { name: 'Violin', measures: [note('A5', 4)] },
      { name: 'One', measures: [note('C4', 4)] },
      { name: 'Two', measures: [note('D4', 4)] },
    ],
  })
    .replace(
      '<part-name>One</part-name>',
      '<part-name>One</part-name><score-instrument id="a"><instrument-name>x</instrument-name><instrument-sound>strings.cello</instrument-sound></score-instrument>',
    )
    .replace(
      '<part-name>Two</part-name>',
      '<part-name>Two</part-name><midi-instrument id="b"><midi-program>72</midi-program></midi-instrument>',
    );
  expect(read(xml).piano.map((n) => n.instrument)).toEqual(['strings', 'winds']);
});

test('plays a part written in another key than the violin at the pitch it sounds', () => {
  // As a picture of a score gives it: a clarinet in B flat and an alto saxophone, with nothing that says so.
  const { piano } = readMusicXml(
    bytes(
      musicXml({
        parts: [
          { name: '', attributes: inKey(2), measures: [note('D5', 4)] },
          { name: '', attributes: inKey(4), measures: [note('E4', 4)] },
          { name: '', attributes: inKey(5), measures: [note('B4', 4)] },
          { name: '', attributes: inKey(2), measures: [note('D3', 4)] },
        ],
      }),
    ),
    'score.musicxml',
  );
  expect(piano.map((n) => n.midi)).toEqual([62, 62, 50]);
});

test('follows what a file says about a part that sounds lower or higher than written', () => {
  const horn = '<transpose><diatonic>-4</diatonic><chromatic>-7</chromatic></transpose>';
  const piccolo = '<transpose><chromatic>0</chromatic><octave-change>1</octave-change></transpose>';
  const { piano } = readMusicXml(
    bytes(
      musicXml({
        parts: [
          { name: 'Violin', measures: [note('A5', 4)] },
          { name: 'Horn in F', attributes: inKey(1, horn), measures: [note('G4', 4)] },
          { name: 'Piccolo', attributes: inKey(0, piccolo), measures: [note('C5', 4)] },
        ],
      }),
    ),
    'score.musicxml',
  );
  expect(piano.map((n) => n.midi)).toEqual([60, 84]);
});

test('follows the key of a part measure by measure, as a page with a missed staff swaps the parts for a while', () => {
  const key = (fifths: number) => `<attributes><key><fifths>${fifths}</fifths></key></attributes>`;
  const { piano } = readMusicXml(
    bytes(
      musicXml({
        parts: [
          { name: '', attributes: inKey(2), measures: [note('D5', 4), note('D5', 4), note('D5', 4)] },
          // In the violin's key, then a clarinet's line for one bar, then back.
          { name: '', attributes: inKey(2), measures: [note('D4', 4), key(4) + note('E4', 4), key(2) + note('D4', 4)] },
        ],
      }),
    ),
    'score.musicxml',
  );
  expect(piano.map((n) => n.midi)).toEqual([62, 62, 62]);
});

describe('marks', () => {
  const one = (measures: string) =>
    readMusicXml(bytes(musicXml({ parts: [{ name: 'Violin', measures: [measures] }] })), 'x.musicxml').score.notes;
  const notation = (inside: string) => `<notations>${inside}</notations>`;
  const direction = (inside: string) => `<direction><direction-type>${inside}</direction-type></direction>`;

  test('reads the short and strong kinds as the plain ones, and a trill, a breath and a break', () => {
    const notes = one(
      note('C5', 1, notation('<articulations><staccatissimo/><strong-accent/></articulations>')) +
        note('D5', 1, notation('<ornaments><trill-mark/></ornaments>')) +
        note('E5', 1, notation('<articulations><breath-mark/></articulations>')) +
        note('F5', 1, notation('<articulations><caesura/><staccato/><spiccato/></articulations>')),
    );
    expect(notes.map((n) => n.marks)).toEqual([['staccato', 'accent'], ['trill'], ['breath'], ['staccato', 'break']]);
  });

  test('reads a short trill, a mordent, a turn and a tremolo, and writes them so that they are read again', async () => {
    const { toMusicXml } = await import('./musicxml.ts');
    const ornament = (inside: string) => notation(`<ornaments>${inside}</ornaments>`);
    const file = musicXml({
      parts: [
        {
          name: 'Violin',
          measures: [
            note('C5', 1, ornament('<inverted-mordent/>')) +
              note('D5', 1, ornament('<mordent/>')) +
              note('E5', 1, ornament('<inverted-turn/>')) +
              note('F5', 1, ornament('<tremolo type="single">3</tremolo>')),
          ],
        },
      ],
    });
    const { score } = readMusicXml(bytes(file), 'x.musicxml');
    expect(score.notes.map((n) => n.marks)).toEqual([['short-trill'], ['mordent'], ['turn'], ['tremolo']]);
    const again = readMusicXml(bytes(toMusicXml(score, 'Song', 'Violin')), 'x.musicxml').score;
    expect(again.notes.map((n) => n.marks)).toEqual(score.notes.map((n) => n.marks));
  });

  test('reads plucked notes and the bow again, from words or from what the file says about the sound', () => {
    const notes = one(
      direction('<words>pizz.</words>') +
        note('C5', 1) +
        note('D5', 1) +
        '<direction><direction-type><words>with the bow</words></direction-type><sound pizzicato="no"/></direction>' +
        note('E5', 2),
    );
    expect(notes.map((n) => n.marks)).toEqual([['pizz'], undefined, ['arco']]);
  });

  test('reads louder and softer than the app has signs for, and a sudden loud note as an accent', () => {
    const notes = one(
      direction('<dynamics><fff/></dynamics>') +
        note('C5', 1) +
        direction('<dynamics><sfz/></dynamics>') +
        note('D5', 1) +
        direction('<dynamics><fp/></dynamics>') +
        note('E5', 1) +
        direction('<dynamics><ppp/></dynamics>') +
        note('F5', 1),
    );
    expect(notes.map((n) => [n.loudness, n.marks])).toEqual([
      ['ff', undefined],
      [undefined, ['accent']],
      ['p', ['accent']],
      ['pp', undefined],
    ]);
  });

  test('reads getting louder and softer, from the first note at the sign to the last before it ends', () => {
    const wedge = (type: string) => direction(`<wedge type="${type}" number="1"/>`);
    const notes = one(
      wedge('crescendo') +
        note('C5', 1) +
        note('D5', 1) +
        wedge('stop') +
        wedge('diminuendo') +
        note('E5', 1) +
        note('F5', 1) +
        wedge('stop'),
    );
    expect(notes.map((n) => n.spans)).toEqual([
      { crescendo: notes[1].start },
      undefined,
      { diminuendo: notes[3].start },
      undefined,
    ]);
  });
});

describe('movements', () => {
  const movements = (text: string) => readMusicXml(bytes(text), 'piece.musicxml').score.movements;
  const words = (text: string, size = 14) =>
    `<direction placement="above"><direction-type><words font-size="${size}">${text}</words></direction-type></direction>`;
  const bar = note('A4', 4);
  const final = '<barline location="right"><bar-style>light-heavy</bar-style></barline>';
  const double = '<barline location="right"><bar-style>light-light</bar-style></barline>';
  const key = (fifths: number) => `<attributes><key><fifths>${fifths}</fifths></key></attributes>`;
  const piece = (measures: string[], title = 'Sonatina') => musicXml({ title, parts: [{ name: 'Violin', measures }] });

  test('reads headings in words and a new key at the start of the second movement', () => {
    const found = readMusicXml(new Uint8Array(readFileSync('fixtures/movements.musicxml')).buffer, 'm.musicxml');
    expect(found.score.movements).toEqual([
      { measure: 0, title: 'I. Allegro' },
      { measure: 4, title: 'II. Andante', key: expect.objectContaining({ fifths: 1, minor: false }), bpm: 88 },
    ]);
    expect(found.score.bpm).toBe(132);
    expect(found.tempos).toEqual([{ at: barStart(found.score, 4), bpm: 88 }]);
    expect(found.score.key.fifths).toBe(-1);
  });

  test('finds movements from final bars and new keys, without names', () => {
    const found = movements(piece([bar, bar + final, key(2) + bar, bar + final, key(-1) + bar, bar]));
    expect(found?.map(({ measure, title, key }) => [measure, title, key?.fifths])).toEqual([
      [0, undefined, undefined],
      [2, undefined, 2],
      [4, undefined, -1],
    ]);
  });

  test('finds none in a piece with a double bar and a key change', () => {
    expect(movements(piece([bar, bar + double, key(-1) + bar, bar]))).toBeUndefined();
  });

  const repeated =
    '<barline location="right"><bar-style>light-heavy</bar-style><repeat direction="backward"/></barline>';

  test('finds none after a repeat that the same music follows', () => {
    expect(movements(piece([bar, bar + repeated, bar, bar + repeated]))).toBeUndefined();
  });

  test('finds none between two endings, even where the speed or key changes', () => {
    const second = '<barline location="left"><ending number="2" type="start"/></barline>';
    expect(movements(piece([bar, bar + repeated, second + key(2) + bar, bar]))).toBeUndefined();
  });

  test('finds a movement after a repeat when it starts with a heading or a new key', () => {
    const starts = (measures: string[]) => movements(piece(measures))?.map(({ measure }) => measure);
    expect(starts([bar, bar + repeated, words('Adagio', 10) + bar, bar])).toEqual([0, 2]);
    expect(starts([bar, bar + repeated, key(2) + bar, bar])).toEqual([0, 2]);
  });

  test.each([
    ['a dance, in words of any size', 'Badinerie', 10],
    ['a dance with a number', 'Passepied II', 10],
    ['another name in large words', 'La Réjouissance de Claire', 18],
  ])('finds a movement after a repeat under the name of %s', (_, name, size) => {
    const suite = [bar, bar + repeated, words(name, size) + bar, bar + repeated];
    expect(movements(piece(suite))?.map(({ measure, title }) => [measure, title])).toEqual([
      [0, undefined],
      [2, name],
    ]);
  });

  test('keeps a theme and its variations in one movement where only repeats divide them', () => {
    const suite = [
      bar + final,
      words('Tema. Andantino', 10) + bar + repeated,
      words('2. Var. I.', 10) + bar + repeated,
      // A variation in a minor key, and one with a speed of its own.
      key(-2) + bar + repeated,
      key(1) + words('Var. III. Adagio', 10) + bar + repeated,
      words('Allegretto', 10) + bar + repeated,
      bar + final,
    ];
    const titles = (measures: string[]) => movements(piece(measures))?.map(({ measure, title }) => [measure, title]);
    expect(titles(suite)).toEqual([
      [0, undefined],
      [1, 'Tema. Andantino'],
    ]);
    // What comes next is a movement after a final bar line, or under a number of its own.
    expect(titles([...suite, words('Menuetto', 10) + bar])?.at(-1)).toEqual([7, 'Menuetto']);
    expect(titles([...suite.slice(0, 6), words('III. Rondo', 10) + bar])?.at(-1)).toEqual([6, 'III. Rondo']);
  });

  test.each(['Tema', 'Andante con variazioni'])(
    'starts a movement at “%s” after a repeat, and none at the variations',
    (theme) => {
      const suite = [
        words('Allegro', 10) + bar + repeated,
        words(theme, 10) + bar + repeated,
        words('Var. I', 10) + bar + repeated,
        key(-2) + bar,
      ];
      expect(movements(piece(suite))?.map(({ title }) => title)).toEqual(['Allegro', theme]);
    },
  );

  test('finds a movement after a repeat again, once the variations are over', () => {
    const suite = [
      words('Tema', 10) + bar + repeated,
      words('Var. I', 10) + bar + final,
      words('Menuetto', 10) + bar + repeated,
      words('Allegro', 10) + bar,
    ];
    expect(movements(piece(suite))?.map(({ measure }) => measure)).toEqual([0, 2, 3]);
  });

  test('names a movement after a final bar line, whatever it is called', () => {
    expect(movements(piece([bar, bar + final, words('Badinerie') + bar, bar]))?.[1].title).toBe('Badinerie');
  });

  test.each([
    ['Fine', 18],
    ['D.C. al Fine', 18],
    ['Chorus', 18],
    ['Tutti', 18],
    ['2nd time only', 18],
    ['A', 18],
    ['Sonatina', 18],
    ['With feeling', 12],
  ])('finds none after a repeat under “%s”', (text, size) => {
    expect(movements(piece([bar, bar + repeated, words(text, size) + bar, bar]))).toBeUndefined();
  });

  test('takes the name of a dance in the middle of the music for a remark', () => {
    expect(movements(piece([bar, bar, words('Badinerie', 18) + bar, bar]))).toBeUndefined();
  });

  test('finds a dance after a repeat on the pages of a PDF', () => {
    const xml = piece([bar, bar + repeated, `<print new-system="yes"/>${bar}`, bar + repeated]);
    const line = (measure: number, top: number) => ({ measure, top, bottom: top + 0.04, left: 0.1, right: 0.9 });
    const layout = (text: string) => [
      {
        file: 1,
        page: 1,
        lines: [line(0, 0.2), line(2, 0.3)],
        text: [{ text, left: 0.1, top: 0.27, width: 0.1, height: 0.01 }],
      },
    ];
    const read = (text: string) => readMusicXml(bytes(xml), 'read.musicxml', layout(text)).score.movements;
    expect(read('Badinerie')?.map(({ measure, title }) => [measure, title])).toEqual([
      [0, undefined],
      [2, 'Badinerie'],
    ]);
    expect(read('dolce')).toBeUndefined();
  });

  test('finds none after a pickup, though the next measure is number 1', () => {
    const pickup = piece([note('A4', 1), bar, bar])
      .replace('<measure number="1">', '<measure number="0" implicit="yes">')
      .replace('<measure number="2">', '<measure number="1">');
    expect(pickup).toContain('<measure number="1">');
    expect(movements(pickup)).toBeUndefined();
  });

  test('starts a movement at the pickup where the numbers start again', () => {
    const again = piece([bar, bar, note('A4', 1), bar])
      .replace('<measure number="3">', '<measure number="0" implicit="yes">')
      .replace('<measure number="4">', '<measure number="1">');
    expect(movements(again)?.map(({ measure }) => measure)).toEqual([0, 2]);
  });

  test.each([
    ['a final bar line', final],
    ['a repeat', repeated],
    ['a double bar line', double],
  ])('leaves a short last bar with %s in the movement it closes', (_, line) => {
    const short = piece([note('A4', 1), bar, bar, note('A4', 3) + line, bar, bar])
      .replace('<measure number="4">', '<measure number="X1" implicit="yes">')
      .replace('<measure number="5">', '<measure number="1">')
      .replace('<measure number="6">', '<measure number="2">');
    expect(movements(short)?.map(({ measure }) => measure)).toEqual([0, 4]);
  });

  test('names the first movement from the movement title only when there is a second', () => {
    const titled = (measures: string[]) =>
      piece(measures).replace('<part-list>', '<movement-title>Allegro</movement-title><part-list>');
    expect(movements(titled([bar, bar + final, words('Adagio') + bar, bar]))?.[0].title).toBe('Allegro');
    expect(movements(titled([bar, bar]))).toBeUndefined();
  });

  test('takes a heading in small words for a direction, not a movement', () => {
    expect(movements(piece([bar, bar, words('Allegro', 9) + bar, bar]))).toBeUndefined();
  });
});

test('finds movements from the headings on the pages of a PDF, through its layout', () => {
  const bar = note('A4', 4);
  const xml = musicXml({
    title: 'Concerto',
    parts: [
      {
        name: 'Violin',
        measures: [
          bar,
          bar,
          bar,
          `${bar}<barline location="right"><bar-style>light-heavy</bar-style></barline>`,
          `<print new-system="yes"/>${bar}`,
          bar,
        ],
      },
    ],
  });
  const line = (measure: number, top: number) => ({ measure, top, bottom: top + 0.04, left: 0.1, right: 0.9 });
  const words = (text: string, top: number, height = 0.016) => ({ text, left: 0.1, top, width: 0.1, height });
  const layout = [
    {
      file: 1,
      page: 1,
      lines: [line(0, 0.2), line(4, 0.5)],
      text: [
        words('I.', 0.15),
        words('II.', 0.44),
        words('mf', 0.3, 0.01),
        words('p', 0.35, 0.01),
        words('3', 0.6, 0.01),
      ],
    },
  ];
  const found = readMusicXml(bytes(xml), 'read.musicxml', layout).score.movements;
  expect(found?.map(({ measure, title }) => [measure, title])).toEqual([
    [0, 'I.'],
    [4, 'II.'],
  ]);
});

test('takes the title and composer from the first page of a PDF when the music has none', () => {
  const xml = musicXml({ title: '', parts: [{ name: 'Violin', measures: [note('A4', 4)] }] });
  const layout = [
    {
      file: 1,
      page: 1,
      lines: [{ measure: 0, top: 0.2, bottom: 0.24, left: 0.1, right: 0.9 }],
      text: [
        { text: 'Sonatina in G', left: 0.4, top: 0.05, width: 0.2, height: 0.03 },
        { text: 'Anton Diabelli', left: 0.75, top: 0.1, width: 0.15, height: 0.012 },
      ],
    },
  ];
  const read = readMusicXml(bytes(xml), 'read.musicxml', layout);
  expect([read.title, read.composer]).toEqual(['Sonatina in G', 'Anton Diabelli']);
  const named = musicXml({ title: 'From the file', parts: [{ name: 'Violin', measures: [note('A4', 4)] }] });
  expect(readMusicXml(bytes(named), 'read.musicxml', layout).title).toBe('From the file');
});

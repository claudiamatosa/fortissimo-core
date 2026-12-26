import { measureAt } from './bars.ts';
import { endOf, isNote, itemsOf, split, VALUES } from './items.ts';
import { keyAtTick } from './movements.ts';
import { spell } from './spelling.ts';
import { fingerings, type Place, STRINGS, usualString } from './strings.ts';
import { bpmAt } from './tempo.ts';
import { TICKS_PER_QUARTER } from './ticks.ts';
import type { Finger, Jump, Mark, MeasureSign, Score, ScoreItem, Tuplet, ViolinString, WrittenNote } from './types.ts';
import { withViolin } from './violins.ts';

/** Where each mark goes in MusicXML. Those that end a note go on its last piece. */
const MARKS: Partial<Record<Mark, { group?: string; tag: string; atEnd?: boolean; xml?: string }>> = {
  staccato: { group: 'articulations', tag: 'staccato' },
  tenuto: { group: 'articulations', tag: 'tenuto' },
  accent: { group: 'articulations', tag: 'accent' },
  breath: { group: 'articulations', tag: 'breath-mark', atEnd: true },
  break: { group: 'articulations', tag: 'caesura', atEnd: true },
  'down-bow': { group: 'technical', tag: 'down-bow' },
  'up-bow': { group: 'technical', tag: 'up-bow' },
  trill: { group: 'ornaments', tag: 'trill-mark' },
  'short-trill': { group: 'ornaments', tag: 'inverted-mordent' },
  mordent: { group: 'ornaments', tag: 'mordent' },
  turn: { group: 'ornaments', tag: 'turn' },
  // Three strokes through the stem.
  tremolo: { group: 'ornaments', tag: 'tremolo', xml: '<tremolo type="single">3</tremolo>' },
  hold: { tag: 'fermata', atEnd: true },
};
const WORDS: Partial<Record<Mark, string>> = { pizz: 'pizz.', arco: 'arco' };

/** The usual words, and what they mean to programs that play the file. */
const JUMPS: Record<Jump, [words: string, sound: string]> = {
  'to-coda': ['To Coda', 'tocoda="coda"'],
  fine: ['Fine', 'fine="yes"'],
  dc: ['D.C.', 'dacapo="yes"'],
  ds: ['D.S.', 'dalsegno="segno"'],
  'dc-al-fine': ['D.C. al Fine', 'dacapo="yes"'],
  'dc-al-coda': ['D.C. al Coda', 'dacapo="yes"'],
  'ds-al-fine': ['D.S. al Fine', 'dalsegno="segno"'],
  'ds-al-coda': ['D.S. al Coda', 'dalsegno="segno"'],
};

/** What is written about how to play the notes. */
export interface Help {
  /** `unusual` numbers only the notes on another string than usual, such as a 4th finger in place of an open string. */
  fingers?: boolean | 'unusual';
  strings?: boolean;
  /** Writes strings as letters below the music, as they are shown and printed, and not as signs for other apps. */
  letters?: boolean;
  /** Writes the name of every note below the music, in the words that this gives. Only together with letters. */
  names?: (note: WrittenNote) => string;
}

/** Which of the words below a note is the name of it, and which is the string. */
export const VERSES = { name: '1', string: '2' };

interface Line {
  /** Directions around the note, and notations on its first and last pieces. */
  before: string;
  after: string;
  onFirst: string;
  onLast: string;
}

/** Who wrote the music, and where it comes from. */
interface About {
  composer?: string;
  rights?: string;
}

/** `names` are of the first violin and the second. A score with one violin has the first of them. */
export function toMusicXml(
  score: Score,
  title: string,
  names: string | [string, string],
  help: Help = {},
  { composer, rights }: About = {},
) {
  const [first, second] = Array.isArray(names) ? names : [names, names];
  const parts = [{ name: first, measures: measuresXml(withViolin(score, 1), help, true) }];
  if (score.other) parts.push({ name: second, measures: measuresXml(withViolin(score, 2), help, false) });
  const list = parts
    .map(({ name }, i) => `<score-part id="P${i + 1}"><part-name>${escapeXml(name)}</part-name></score-part>`)
    .join('');
  const identification =
    (composer ? `<creator type="composer">${escapeXml(composer)}</creator>` : '') +
    (rights ? `<rights>${escapeXml(rights)}</rights>` : '');
  const group = '<part-group type="start" number="1"><group-symbol>bracket</group-symbol>';
  return (
    '<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0">' +
    `<work><work-title>${escapeXml(title)}</work-title></work>${identification && `<identification>${identification}</identification>`}<part-list>` +
    (score.other
      ? `${group}<group-barline>yes</group-barline></part-group>${list}<part-group type="stop" number="1"/>`
      : list) +
    `</part-list>${parts.map(({ measures }, i) => `<part id="P${i + 1}">${measures}</part>`).join('')}</score-partwise>`
  );
}

/** The measures of the open violin. The tempo, and the signs above the music, are only over the `isTop` one. */
function measuresXml(score: Score, { fingers = true, strings = true, letters = false, names }: Help, isTop: boolean) {
  const bars: string[][] = Array.from({ length: Math.max(1, score.measures) }, () => []);
  const lines = linesOf(score.notes);
  const places = fingers || strings ? fingerings(score) : new Map<number, Place>();
  let onString: ViolinString | undefined;

  let tiedFrom = false;
  for (const item of itemsOf(score)) {
    const note = isNote(item) ? item : undefined;
    const line = lines.get(item.start);
    const place = note && places.get(note.start);
    const change = strings && place && place.string !== onString ? place.string : undefined;
    if (change) onString = change;
    // Played once, so the number is only where a tied note begins.
    const isUnusual = place && note && place.string !== usualString(note.midi);
    const finger = fingers && !tiedFrom && (fingers !== 'unusual' || isUnusual) ? place?.finger : undefined;
    const tuplet = (score.tuplets ?? []).find((t) => t.start <= item.start && item.start < t.end);
    // Inside a tuplet, each note and rest is written whole, as long as it is drawn.
    const pieces = tuplet
      ? [{ start: item.start, length: item.length }]
      : split(item.start, endOf(item), score, Boolean(note));
    pieces.forEach((piece, i) => {
      const isFirst = i === 0;
      const isLast = i === pieces.length - 1;
      const bar = bars[measureAt(score, piece.start)];
      if (isFirst && note)
        bar.push(directionsBefore(note), line?.before ?? '', gracesXml(note, keyAtTick(score, item.start).fifths));
      const ties = [(!isFirst || tiedFrom) && 'stop', (!isLast || note?.tied) && 'start'].filter(Boolean) as string[];
      const notations =
        (note ? ties.map((type) => `<tied type="${type}"/>`).join('') : '') +
        (isFirst && note ? graceSlurEnd(note) : '') +
        (isFirst ? (line?.onFirst ?? '') : '') +
        (isLast ? (line?.onLast ?? '') : '') +
        marksXml(item, isFirst, isLast, finger, letters ? undefined : change) +
        (tuplet && item.start === tuplet.start ? '<tuplet type="start" bracket="yes"/>' : '') +
        (tuplet && endOf(item) === tuplet.end ? '<tuplet type="stop"/>' : '');
      // The string is below every note, as only the drawing has lines of music. letters.ts leaves out those that repeat.
      const below =
        isFirst && note && !tiedFrom && letters
          ? [
              ...(names ? [[VERSES.name, names(note)]] : []),
              ...(strings && place ? [[VERSES.string, place.string]] : []),
            ]
          : [];
      bar.push(
        noteXml(piece.length, note, note ? ties : [], notations, keyAtTick(score, item.start).fifths, tuplet, below),
      );
      if (isLast && line) bar.push(line.after);
    });
    tiedFrom = Boolean(note?.tied);
  }

  const attributes =
    `<attributes><divisions>${TICKS_PER_QUARTER}</divisions><key><fifths>${score.key.fifths}</fifths></key>` +
    `<time><beats>${score.meters[0].beats}</beats><beat-type>${score.meters[0].beatType}</beat-type></time>` +
    '<clef><sign>G</sign><line>2</line></clef></attributes>' +
    (isTop ? speedXml(bpmAt(score, 0)) : '');
  // Each movement says its speed when they have speeds of their own.
  const hasSpeeds = score.movements?.some(({ bpm }) => bpm);

  return bars
    .map((notes, i) => {
      const { before, after } = signsXml(score, i, i === bars.length - 1, isTop);
      const meter = i > 0 && score.meters.find((m) => m.measure === i);
      const movement = score.movements?.find((m) => m.measure === i);
      const key = i > 0 && movement?.key ? `<key><fifths>${movement.key.fifths}</fifths></key>` : '';
      const time = meter ? `<time><beats>${meter.beats}</beats><beat-type>${meter.beatType}</beat-type></time>` : '';
      const changes = key || time ? `<attributes>${key}${time}</attributes>` : '';
      return (
        `<measure number="${i + 1}">${i > 0 && movement ? '<print new-system="yes"/>' : ''}${before.barline}` +
        `${i === 0 ? attributes : changes}${i > 0 && movement && isTop && hasSpeeds ? speedXml(bpmAt(score, i)) : ''}` +
        `${movement?.title && isTop ? headingXml(movement.title, i) : ''}` +
        `${before.signs}${notes.join('')}${after}</measure>`
      );
    })
    .join('');
}

const speedXml = (bpm: number) =>
  '<direction placement="above"><direction-type><metronome><beat-unit>quarter</beat-unit>' +
  `<per-minute>${Math.round(bpm)}</per-minute></metronome></direction-type></direction>`;

/** The title of a movement, above its first measure. The id tells it apart from other words. */
const headingXml = (title: string, measure: number) =>
  `<direction placement="above" id="movement-${measure}"><direction-type>` +
  `<words font-size="14" font-weight="bold">${escapeXml(title)}</words></direction-type></direction>`;

/** Slurs and hairpins, by the start of the note each end belongs to. Overlapping ones need different numbers. */
function linesOf(notes: WrittenNote[]) {
  const lines = new Map<number, Line>();
  const at = (start: number) => {
    const line = lines.get(start) ?? { before: '', after: '', onFirst: '', onLast: '' };
    lines.set(start, line);
    return line;
  };
  const numbering = () => {
    const busyUntil: number[] = [];
    return (start: number, end: number) => {
      const free = busyUntil.findIndex((until) => until < start);
      const index = free < 0 ? busyUntil.length : free;
      busyUntil[index] = end;
      return index + 1;
    };
  };
  const slurNumber = numbering();
  const wedgeNumber = numbering();
  for (const { start, spans } of notes) {
    for (const [span, end] of Object.entries(spans ?? {})) {
      if (span === 'slur') {
        const number = slurNumber(start, end);
        at(start).onFirst += `<slur type="start" number="${number}"/>`;
        at(end).onLast += `<slur type="stop" number="${number}"/>`;
      } else {
        const number = wedgeNumber(start, end);
        at(start).before += direction('below', `<wedge type="${span}" number="${number}"/>`);
        at(end).after += direction('below', `<wedge type="stop" number="${number}"/>`);
      }
    }
  }
  return lines;
}

/** Bar lines, endings, signs and jumps around one measure. */
function signsXml({ signs = {} }: Score, measure: number, isLast: boolean, isTop: boolean) {
  const has = (sign: MeasureSign, at = measure) => Boolean(signs[at]?.includes(sign));
  // Neighbouring measures with the same ending share one bracket.
  const endings = (['ending-1', 'ending-2'] as const).filter((e) => has(e));
  const ending = (type: 'start' | 'stop', neighbour: number) =>
    endings
      .filter((e) => !has(e, neighbour))
      .map((e) => `<ending number="${e.at(-1)}" type="${type}"/>`)
      .join('');
  const barline = (location: 'left' | 'right', content: string) =>
    content && `<barline location="${location}">${content}</barline>`;

  const opening = ending('start', measure - 1);
  const left = has('repeat-start')
    ? `<bar-style>heavy-light</bar-style>${opening}<repeat direction="forward"/>`
    : opening;
  const closing = ending('stop', measure + 1);
  const style = has('double-bar')
    ? 'light-light'
    : has('repeat-end') || has('final-bar') || isLast
      ? 'light-heavy'
      : undefined;
  const right =
    (style ? `<bar-style>${style}</bar-style>` : '') +
    closing +
    (has('repeat-end') ? '<repeat direction="backward"/>' : '');

  const marks = (['segno', 'coda'] as const)
    .filter((s) => has(s))
    .map((s) => direction('above', `<${s}/>`, `${s}="${s}"`))
    .join('');
  const jumps = Object.entries(JUMPS)
    .filter(([jump]) => has(jump as Jump))
    .map(([, [words, sound]]) => direction('above', `<words font-style="italic">${words}</words>`, sound))
    .join('');
  return {
    before: { barline: barline('left', left), signs: isTop ? marks : '' },
    after: (isTop ? jumps : '') + barline('right', right),
  };
}

const direction = (placement: 'above' | 'below', content: string, sound?: string) =>
  `<direction placement="${placement}"><direction-type>${content}</direction-type>${sound ? `<sound ${sound}/>` : ''}</direction>`;

function directionsBefore({ marks = [], loudness }: WrittenNote) {
  const words = marks.flatMap((mark) => WORDS[mark] ?? []);
  return (
    words.map((text) => direction('above', `<words font-style="italic">${text}</words>`)).join('') +
    (loudness ? direction('below', `<dynamics><${loudness}/></dynamics>`) : '')
  );
}

function marksXml(item: ScoreItem, isFirst: boolean, isLast: boolean, finger?: Finger, string?: ViolinString) {
  const groups = new Map<string, string>();
  const add = (group: string, xml: string) => groups.set(group, (groups.get(group) ?? '') + xml);
  for (const mark of item.marks ?? []) {
    const place = MARKS[mark];
    if (place && (place.atEnd ? isLast : isFirst)) add(place.group ?? '', place.xml ?? `<${place.tag}/>`);
  }
  if (isFirst && finger !== undefined) add('technical', `<fingering>${finger}</fingering>`);
  if (isFirst && string) add('technical', `<string>${STRINGS.indexOf(string) + 1}</string>`);
  return [...groups].map(([group, xml]) => (group ? `<${group}>${xml}</${group}>` : xml)).join('');
}

function noteXml(
  length: number,
  note: WrittenNote | undefined,
  ties: string[],
  notations: string,
  fifths: number,
  tuplet?: Tuplet,
  /** Written as the words of a song are, which keeps it clear of the next one. */
  below: string[][] = [],
) {
  // In a tuplet a note is drawn longer than it lasts: three triplet eighths take the time of two.
  const drawn = tuplet ? Math.round((length * tuplet.actual) / tuplet.normal) : length;
  const [, type, dotted] = VALUES.find(([value]) => value <= drawn) ?? VALUES.at(-1)!;
  const modification = tuplet
    ? `<time-modification><actual-notes>${tuplet.actual}</actual-notes><normal-notes>${tuplet.normal}</normal-notes></time-modification>`
    : '';
  return (
    `<note>${note ? pitchXml(note, fifths) : '<rest/>'}<duration>${length}</duration>` +
    `${ties.map((t) => `<tie type="${t}"/>`).join('')}<type>${type}</type>${dotted ? '<dot/>' : ''}${modification}` +
    `${notations && `<notations>${notations}</notations>`}` +
    `${below.map(([verse, text]) => `<lyric number="${verse}"><syllabic>single</syllabic><text>${escapeXml(text)}</text></lyric>`).join('')}</note>`
  );
}

/** Grace notes have no duration of their own: they take theirs from the note before. */
const gracesXml = ({ graces = [] }: WrittenNote, fifths: number) =>
  graces
    .map(
      (grace) =>
        `<note><grace${grace.slash ? ' slash="yes"' : ''}/>${pitchXml({ start: 0, length: 0, ...grace }, fifths)}<type>eighth</type>` +
        `${grace.slur ? `<notations><slur type="start" number="${GRACE_SLUR}"/></notations>` : ''}</note>`,
    )
    .join('');

/** The number of a slur from a grace note to its note. The others count up from 1, and never get this far. */
const GRACE_SLUR = 16;
const graceSlurEnd = ({ graces = [] }: WrittenNote) =>
  graces.some(({ slur }) => slur) ? `<slur type="stop" number="${GRACE_SLUR}"/>` : '';

function pitchXml({ midi, alter }: WrittenNote, fifths: number) {
  const spelling = spell(midi, fifths, alter);
  return (
    `<pitch><step>${'CDEFGAB'[spelling.letter]}</step>` +
    `${spelling.alter ? `<alter>${spelling.alter}</alter>` : ''}<octave>${spelling.octave}</octave></pitch>`
  );
}

/** Characters XML 1.0 can't hold, even escaped, such as those PDF.js reads from music fonts. */
// biome-ignore lint/suspicious/noControlCharactersInRegex: these are the characters to leave out.
const NOT_XML = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;

function escapeXml(text: string) {
  return text.replace(NOT_XML, '').replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

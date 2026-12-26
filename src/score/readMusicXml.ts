import { strFromU8, unzipSync } from 'fflate';
import { MAX_SECONDS } from '../audio/limits.ts';
import { EngineError } from '../engine/types.ts';
import { headingsFromLayout } from '../sheet/headingsFromLayout.ts';
import { titleFromLayout } from '../sheet/titleFromLayout.ts';
import type { PageLayout } from '../sheet/types.ts';
import { barFinder, totalLength } from './bars.ts';
import { findMovements, isHeading, isMovementName, type MovementClues, sameText } from './findMovements.ts';
import { type Instrument, instrumentOf } from './instruments.ts';
import { endOf } from './items.ts';
import { keyWith } from './keys.ts';
import { asMarked, DEFAULT_BPM, lasts, withSpeeds } from './movementSpeeds.ts';
import { keyAtTick } from './movements.ts';
import { spell } from './spelling.ts';
import { STRINGS } from './strings.ts';
import type { TempoAt } from './tempo.ts';
import { TICKS_PER_QUARTER, WHOLE } from './ticks.ts';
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
  Tuplet,
  ViolinString,
  WrittenNote,
} from './types.ts';
import { browserXml, type XmlParser } from './xml.ts';

const BEAT_TYPES: Meter['beatType'][] = [1, 2, 4, 8, 16, 32];

/** A note from the sheet music, in sixteenths from the first bar line. */
export interface PlacedNote {
  start: number;
  length: number;
  midi: number;
  /** The kind of instrument that plays it, where that isn't the piano. */
  instrument?: Instrument;
}

/** What a sheet-music file holds that the app can use. */
export interface SheetMusic {
  /** The violin part, as written. */
  score: Score;
  /** Every note of the other parts, for the backing: the piano, or the rest of an ensemble. Empty for a violin alone. */
  piano: PlacedNote[];
  title?: string;
  composer?: string;
  /** Where the speed changes after the start, in ticks, and to how many quarter notes a minute. */
  tempos?: TempoAt[];
}

const EXTENSIONS = /\.(musicxml|xml|mxl)$/i;
export const ACCEPTED_SHEET_MUSIC = [
  '.musicxml',
  '.xml',
  '.mxl',
  'application/vnd.recordare.musicxml+xml',
  'application/vnd.recordare.musicxml',
].join(',');
export const isSheetMusic = (name: string) => EXTENSIONS.test(name);

/** A file can be small and still hold more music than a person would play. */
const LARGEST_FILE = 20_000_000;
/** Grace notes before one note, as a saved song allows. */
const MOST_GRACES = 8;
const MOST_NOTES = 20_000;
const MOST_MEASURES = 3000;
/** Slower than this is more likely a mistake in the file than music. */
const SLOWEST_BPM = 20;
/** More changes of speed than any piece has. */
const MOST_TEMPOS = 200;

const STEPS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const LOUDNESSES: Loudness[] = ['pp', 'p', 'mp', 'mf', 'f', 'ff'];
/** What the app has a mark for. The shorter and stronger kinds are read as the plain ones. */
const MARKS: Record<string, Mark> = {
  staccato: 'staccato',
  staccatissimo: 'staccato',
  spiccato: 'staccato',
  accent: 'accent',
  'strong-accent': 'accent',
  tenuto: 'tenuto',
  fermata: 'hold',
  'breath-mark': 'breath',
  caesura: 'break',
  'trill-mark': 'trill',
  shake: 'trill',
  'inverted-mordent': 'short-trill',
  mordent: 'mordent',
  turn: 'turn',
  'inverted-turn': 'turn',
  'delayed-turn': 'turn',
  tremolo: 'tremolo',
  'down-bow': 'down-bow',
  'up-bow': 'up-bow',
};

/** How loud, for the ones the app has no sign for. */
const NEAREST_LOUDNESS: Record<string, Loudness> = {
  ppp: 'pp',
  pppp: 'pp',
  ppppp: 'pp',
  fff: 'ff',
  ffff: 'ff',
  fffff: 'ff',
};
/** A sudden loud note: read as an accent on the note, and for the ones that end soft, as soft from there. */
const SUDDEN: Record<string, Loudness | undefined> = {
  sf: undefined,
  sfz: undefined,
  sffz: undefined,
  fz: undefined,
  rf: undefined,
  rfz: undefined,
  fp: 'p',
  sfp: 'p',
};

const unreadable = (why: string) => new EngineError('unreadable', why);
/** The longest length or move the app reads, in the file's own divisions. Far beyond any real score. */
const LONGEST_MOVE = 10_000_000;

/** A length or move from the file: a plain number that is not negative and not absurdly large. */
function amount(element: Element | null | undefined) {
  const value = Number(element?.textContent ?? 0);
  if (!Number.isFinite(value) || value < 0 || value > LONGEST_MOVE) throw unreadable('length');
  return value;
}

/** The document of a MusicXML file, or `unreadable` when it is broken or something else. */
export function parseScore(text: string, parser: XmlParser): Document {
  const document = parser.parse(text);
  if (document.querySelector('parsererror') || document.documentElement.nodeName !== 'score-partwise')
    throw unreadable('not MusicXML');
  return document;
}

/** The parts of a score, and the one that is read as the violin. */
export function partsOf(document: Document) {
  const listed = new Map(
    [...document.querySelectorAll('part-list > score-part')].map((p) => [
      p.getAttribute('id'),
      {
        name: p.querySelector('part-name')?.textContent ?? '',
        sound: p.querySelector('instrument-sound')?.textContent?.trim(),
        program: numberIn(p.querySelector('midi-program')),
      },
    ]),
  );
  const parts = [...document.querySelectorAll('score-partwise > part')].map((part) => ({
    element: part,
    ...(listed.get(part.getAttribute('id')) ?? { name: '' }),
    staves: Number(part.querySelector('attributes > staves')?.textContent ?? 1),
  }));
  if (parts.length === 0) throw new EngineError('no-music');
  const isPiano = (p: { name: string; staves: number }) => /piano|keyboard|pno|klavier/i.test(p.name) || p.staves > 1;
  const violinPart =
    parts.find((p) => /viol|vln|vl\./i.test(p.name) && !/viola|cello/i.test(p.name)) ??
    parts.find((p) => !isPiano(p)) ??
    parts[0];
  return { parts, violinPart };
}

/**
 * Reads a MusicXML file, plain or compressed. The file may come from anyone: it is refused when it is too big, defines
 * entities, or holds more than the app could use.
 */
/**
 * `layout` is where the music and the words were on the pages of a PDF or a picture, for finding movements. `parser`
 * is only needed outside a browser.
 */
export function readMusicXml(
  file: ArrayBuffer,
  fileName: string,
  layout?: PageLayout[],
  parser: XmlParser = browserXml(),
): SheetMusic {
  if (file.byteLength > LARGEST_FILE) throw unreadable('too big');
  const text = /\.mxl$/i.test(fileName) ? unpack(new Uint8Array(file)) : new TextDecoder().decode(file);
  if (/<!ENTITY/i.test(text)) throw unreadable('entities');
  const document = parseScore(text, parser);
  const { parts, violinPart } = partsOf(document);

  const violin = readPart(violinPart.element);
  // Every other part is the backing: the piano, or the rest of an ensemble, each at the pitch it sounds.
  const piano = parts
    .filter((p) => p !== violinPart)
    .flatMap((p) => {
      const { all, keys } = readPart(p.element);
      const shift = shiftOf(p.element, keys, violin.keys);
      const instrument = instrumentOf(p);
      return all.map((n) => ({ ...n, midi: n.midi + shift(n.start), ...(instrument && { instrument }) }));
    })
    .filter(({ midi }) => midi >= 0 && midi <= 127)
    .sort((a, b) => a.start - b.start);
  if (violin.melody.length === 0) throw new EngineError('no-music');
  // Music read from a PDF or a picture has neither: the first page may show them.
  const printed = layout ? titleFromLayout(layout) : {};
  const title =
    document.querySelector('work > work-title')?.textContent?.trim() ||
    document.querySelector('movement-title')?.textContent?.trim() ||
    printed.title ||
    undefined;
  const composer =
    document.querySelector('identification > creator[type=composer]')?.textContent?.trim() || printed.composer;
  const clues = readClues(violinPart.element, title);
  const movements = findMovements(layout ? headingsFromLayout(layout, clues) : clues);
  const named = document.querySelector('movement-title')?.textContent?.trim();
  // A movement title names the first movement, when the work has a title of its own and there are others.
  if (movements.length && !movements[0].title && named && named !== title) movements[0].title = named;
  // The backing is rendered for the whole song, so it is limited like a recording. Slow titles don't count.
  const plain = movements.length ? asMarked({ ...violin.score, movements }, violin.marks) : violin;
  if (lasts(plain.score, plain.tempos) > MAX_SECONDS) throw new EngineError('too-long');
  const { score, tempos } = movements.length
    ? withSpeeds({ ...violin.score, movements }, violin.marks)
    : { score: violin.score, tempos: violin.tempos };
  return {
    score: withSpelling(score),
    piano,
    title,
    ...(composer && { composer }),
    ...(tempos.length > 0 && { tempos }),
  };
}

const numberIn = (element: Element | null) => Math.round(Number(element?.textContent) || 0);

/** The size of the words in most music, in points, for telling a heading from a direction. */
const WORDS_SIZE = 10;

const SECOND_ENDING = 'barline > ending[number="2"][type="start"]';
const isRepeated = (measure: Element) => measure.querySelector('barline > repeat[direction="backward"]') !== null;
/** A bar that closes something, with a repeat or a final or double bar line. */
const isClosing = (measure: Element) =>
  isRepeated(measure) ||
  ['light-heavy', 'light-light', 'heavy-heavy'].includes(
    measure.querySelector('barline[location="right"] > bar-style')?.textContent ?? '',
  );
/** A short bar before the first one. Files mark a short last bar in the same way, so one that closes isn't a pickup. */
const isPickup = (measure: Element) =>
  (measure.getAttribute('number') === '0' || measure.getAttribute('implicit') === 'yes') && !isClosing(measure);

/** Whether words above a measure name a movement, where the measure before it closes something. */
const isNameHere = (words: Element, title = '') => {
  const text = words.textContent ?? '';
  return (
    words.localName === 'words' &&
    !sameText(text, title) &&
    isMovementName(text, Number(words.getAttribute('font-size')) / WORDS_SIZE)
  );
};

/**
 * What a part shows about where movements start: lines of music, the bar lines before them, changes of key, time and
 * tempo, bar numbers that start again, and words above the first bar of a line. A file without lines of music has one
 * after every final or double bar line and at every heading, as printed music would.
 */
export function readClues(part: Element, title?: string): MovementClues {
  const measures = [...part.querySelectorAll(':scope > measure')];
  const clues: MovementClues = {
    measures: measures.length,
    lineStarts: [],
    endings: {},
    keyChanges: [],
    timeChanges: [],
    tempoChanges: [],
    numberRestarts: [],
    ...(title && { title }),
  };
  const headings = new Map<number, { heading: string; headingSize?: number; isName?: boolean }>();
  const printed = new Set<number>([0]);
  let minor = false;
  measures.forEach((measure, i) => {
    if (measure.querySelector('print[new-system="yes"], print[new-page="yes"]')) printed.add(i);
    const style = measure.querySelector('barline[location="right"] > bar-style')?.textContent;
    if (style === 'light-heavy' && !isRepeated(measure)) clues.endings[i] = 'final';
    else if (style === 'light-light' || style === 'heavy-heavy') clues.endings[i] = 'double';
    const key = measure.querySelector('attributes > key');
    if (key) {
      minor = key.querySelector('mode')?.textContent === 'minor' || (key.querySelector('mode') ? false : minor);
      const fifths = Math.max(-7, Math.min(7, numberIn(key.querySelector('fifths'))));
      clues.keyChanges.push({ measure: i, key: keyWith(fifths, minor) });
    }
    if (i > 0 && measure.querySelector('attributes > time')) clues.timeChanges.push(i);
    if (i > 0 && measure.querySelector('sound[tempo]')) clues.tempoChanges.push(i);
    if (i > 0 && measure.getAttribute('number') === '1') {
      const from = isPickup(measures[i - 1]) ? i - 1 : i;
      if (from > 0) clues.numberRestarts.push(from);
    }
    const texts = [...measure.querySelectorAll('direction words, direction rehearsal')];
    const usual = texts.find((w) => isHeading(w.textContent ?? ''));
    const isAfterClosing = i > 0 && isClosing(measures[i - 1]) && !measure.querySelector(SECOND_ENDING);
    const words = usual ?? (isAfterClosing ? texts.find((w) => isNameHere(w, title)) : undefined);
    if (words) {
      const size = Number(words.getAttribute('font-size'));
      headings.set(i, {
        heading: (words.textContent ?? '').trim(),
        ...(!usual && { isName: true }),
        ...(size > 0 && { headingSize: size / WORDS_SIZE }),
      });
    }
  });
  // A repeat ends a movement only if something new begins after it.
  const isNew = new Set([
    ...clues.keyChanges.map(({ measure }) => measure),
    ...clues.timeChanges,
    ...clues.tempoChanges,
    ...headings.keys(),
  ]);
  clues.repeats = measures.flatMap((measure, i) =>
    isRepeated(measure) && measures[i + 1] && !measures[i + 1].querySelector(SECOND_ENDING) ? [i] : [],
  );
  for (const i of clues.repeats) if (isNew.has(i + 1)) clues.endings[i] = 'repeat';
  const starts = new Set(printed);
  if (printed.size === 1) {
    for (const at of Object.keys(clues.endings)) starts.add(Number(at) + 1);
    for (const at of [...clues.numberRestarts, ...headings.keys()]) starts.add(at);
  }
  clues.lineStarts = [...starts]
    .filter((at) => at < measures.length)
    .sort((a, b) => a - b)
    .map((measure) => ({ measure, ...headings.get(measure) }));
  return clues;
}
const tonicOf = (fifths: number) => (((fifths * 7) % 12) + 12) % 12;

interface KeyAt {
  at: number;
  fifths: number;
}
const keyAt = (keys: KeyAt[], tick: number) => keys.findLast(({ at }) => at <= tick)?.fifths ?? keys[0]?.fifths ?? 0;

/**
 * How far a part sounds from where it is written at each moment, in semitones. A clarinet in B flat, say, is written
 * a tone above what is heard. Files say so. Scores read from pictures don't, and there a part in another key than the
 * violin is taken to be such an instrument, and moved down to the violin's key. That is asked measure by measure: on
 * a page where a staff was missed, the parts below it hold the notes of their neighbours.
 */
function shiftOf(part: Element, keys: KeyAt[], violinKeys: KeyAt[]): (tick: number) => number {
  const said = part.querySelector(':scope > measure > attributes > transpose');
  if (said) {
    const shift = numberIn(said.querySelector('chromatic')) + 12 * numberIn(said.querySelector('octave-change'));
    return () => Math.max(-36, Math.min(36, shift));
  }
  if (!keys.length) return () => 0;
  return (tick) => -((((tonicOf(keyAt(keys, tick)) - tonicOf(keyAt(violinKeys, tick))) % 12) + 12) % 12);
}

/**
 * The score file named in an .mxl's container, or the first one in it. Only that file is unpacked: an archive can
 * hold many files that each unpack to far more than they take.
 */
function unpack(zip: Uint8Array) {
  const only = (wanted: (name: string) => boolean) => {
    try {
      let found = 0;
      return unzipSync(zip, {
        filter: (f) => {
          if (!wanted(f.name) || f.originalSize > LARGEST_FILE) return false;
          if (++found > 1) throw new Error('more than one file');
          return true;
        },
      });
    } catch (error) {
      throw unreadable(String(error));
    }
  };
  const container = only((name) => name === 'META-INF/container.xml')['META-INF/container.xml'];
  const named = container && strFromU8(container).match(/full-path="([^"]+)"/)?.[1];
  const files = named
    ? only((name) => name === named)
    : only((name) => !name.startsWith('META-INF/') && /\.(xml|musicxml)$/i.test(name));
  const score = Object.values(files)[0];
  if (!score) throw unreadable('no score in the archive');
  return strFromU8(score);
}

interface Event {
  start: number;
  end: number;
  /** Missing for a rest. */
  midi?: number;
  alter?: Alter;
  /** For notes in a tuplet: how many share the time of how many. */
  ratio?: [actual: number, normal: number];
  /** Starts a tuplet bracket. */
  bracket?: true;
  graces?: Grace[];
  voice: string;
  staff: string;
  chord: boolean;
  tied: boolean;
  /** The note where a slur that begins here ends. */
  slurTo?: Event;
  marks: Mark[];
  finger?: Finger;
  string?: ViolinString;
  loudness?: Loudness;
}

/** Reads one part: every note, and the score of its top line. */
function readPart(part: Element) {
  const measures = [...part.querySelectorAll(':scope > measure')];
  if (measures.length > MOST_MEASURES) throw unreadable('too many measures');
  let divisions = 1;
  let beats = 4;
  let beatType = 4;
  let fifths = 0;
  let minor = false;
  let bpm: number | undefined;
  let barStart = 0;
  let keySeen = false;
  /** Every speed the part gives, with where. */
  const tempos: TempoAt[] = [];
  /** Every key signature, with the tick of the measure it is in. */
  const keys: KeyAt[] = [];
  const meters: Meter[] = [];
  /** Grace notes waiting for the next note in their voice. */
  const waiting = new Map<string, Grace[]>();
  /** Grace notes take no time, so they are counted apart from the notes: a file could hold nothing else. */
  let graceNotes = 0;
  let loudness: Loudness | undefined;
  /** Marks written before a note, as words or as a sign for how loud, that belong on the next note. */
  let coming: Mark[] = [];
  /** Signs for getting louder or softer that have begun, by number, and the ones that have ended. */
  const wedges = new Map<string, { kind: 'crescendo' | 'diminuendo'; from: number }>();
  const hairpins: { kind: 'crescendo' | 'diminuendo'; from: number; to: number }[] = [];
  const events: Event[] = [];
  /** Slurs waiting for their last note, by voice and number. */
  const slurs = new Map<string, Event>();
  /** Slurs that begin on a grace note, and so on the note it leads into. */
  const leading = new Map<string, string[]>();
  /** The place among the waiting grace notes where each of those slurs begins, by voice and number. */
  const graceSlurs = new Map<string, number>();
  const signs: Record<number, MeasureSign[]> = {};
  const sign = (index: number, value: MeasureSign) => {
    signs[index] ??= [];
    if (!signs[index].includes(value)) signs[index].push(value);
  };

  /** The ending that has started and not stopped, which is marked on every measure once it does. */
  let opened: { from: number; ending: MeasureSign } | undefined;
  const readEnding = (barline: Element, index: number) => {
    const ending = barline.querySelector('ending');
    if (!ending) return;
    const number = ending.getAttribute('number')?.trim();
    if (ending.getAttribute('type') === 'start') {
      opened = number === '1' || number === '2' ? { from: index, ending: `ending-${number}` } : undefined;
      if (opened) sign(index, opened.ending);
    } else if (opened) {
      for (let at = opened.from; at <= index; at++) sign(at, opened.ending);
      opened = undefined;
    }
  };

  measures.forEach((measure, index) => {
    let cursor = 0;
    let longest = 0;
    let lastStart = 0;
    const firstBarLength = () => (beats * WHOLE) / beatType;
    for (const child of measure.children) {
      switch (child.nodeName) {
        case 'attributes': {
          const given = child.querySelector('divisions');
          if (given) {
            divisions = amount(given);
            if (!Number.isInteger(divisions) || divisions < 1) throw unreadable('divisions');
          }
          const key = child.querySelector('key');
          if (key) keys.push({ at: barStart, fifths: numberIn(key.querySelector('fifths')) });
          // The first key is the key of the score. Later ones belong to movements, which readClues finds.
          if (key && !keySeen) {
            keySeen = true;
            fifths = Math.max(-7, Math.min(7, Math.round(Number(key.querySelector('fifths')?.textContent) || 0)));
            minor = key.querySelector('mode')?.textContent === 'minor';
          }
          const signature = child.querySelector('time');
          if (signature) {
            beats = Number(signature.querySelector('beats')?.textContent ?? beats);
            beatType = Number(signature.querySelector('beat-type')?.textContent ?? beatType);
            // Beat types other than whole, half, quarter, eighth, 16th or 32nd notes cannot be written.
            if (
              !BEAT_TYPES.includes(beatType as Meter['beatType']) ||
              !Number.isInteger(beats) ||
              beats < 1 ||
              beats > 32
            )
              throw new EngineError('time-signature');
            // A later time signature in the same measure replaces the earlier one.
            if (meters.at(-1)?.measure === index) meters.pop();
            const last = meters.at(-1);
            if (!last || last.beats !== beats || last.beatType !== beatType)
              meters.push({ measure: index, beats, beatType: beatType as Meter['beatType'] });
          }
          break;
        }
        case 'direction': {
          const tempo = Number(child.querySelector('sound')?.getAttribute('tempo'));
          const perMinute = Number(child.querySelector('metronome per-minute')?.textContent);
          bpm ??= tempo || perMinute || undefined;
          if (tempo || perMinute)
            tempos.push({ at: barStart + (cursor * TICKS_PER_QUARTER) / divisions, bpm: tempo || perMinute });
          const dynamic = child.querySelector('dynamics > *')?.nodeName;
          if (dynamic && LOUDNESSES.includes(dynamic as Loudness)) loudness = dynamic as Loudness;
          else if (dynamic && NEAREST_LOUDNESS[dynamic]) loudness = NEAREST_LOUDNESS[dynamic];
          else if (dynamic && dynamic in SUDDEN) {
            coming.push('accent');
            loudness = SUDDEN[dynamic] ?? loudness;
          }
          // Plucked, or with the bow again: in words, or in what the file says about the sound.
          const words = child.querySelector('words')?.textContent?.trim() ?? '';
          const plucked = child.querySelector('sound')?.getAttribute('pizzicato');
          if (/^pizz/i.test(words) || plucked === 'yes') coming.push('pizz');
          else if (/^arco/i.test(words) || plucked === 'no') coming.push('arco');
          // Getting louder or softer, from the next note to the last one before it ends.
          const at = barStart + (cursor * TICKS_PER_QUARTER) / divisions;
          for (const wedge of child.querySelectorAll('wedge')) {
            const type = wedge.getAttribute('type');
            const number = wedge.getAttribute('number') ?? '1';
            if (type === 'crescendo' || type === 'diminuendo') wedges.set(number, { kind: type, from: at });
            else if (type === 'stop' && wedges.has(number)) {
              hairpins.push({ ...wedges.get(number)!, to: at });
              wedges.delete(number);
            }
          }
          break;
        }
        case 'sound':
          bpm ??= Number(child.getAttribute('tempo')) || undefined;
          if (Number(child.getAttribute('tempo')))
            tempos.push({
              at: barStart + (cursor * TICKS_PER_QUARTER) / divisions,
              bpm: Number(child.getAttribute('tempo')),
            });
          break;
        case 'backup':
          cursor -= amount(child.querySelector('duration'));
          if (cursor < 0) throw unreadable('backup before the bar line');
          break;
        case 'forward':
          cursor += amount(child.querySelector('duration'));
          break;
        case 'barline':
          readEnding(child, index);
          readBarline(child, index, sign);
          break;
        case 'note': {
          const voice = child.querySelector(':scope > voice')?.textContent ?? '1';
          const staff = child.querySelector(':scope > staff')?.textContent ?? '1';
          const pitch = pitchOf(child.querySelector(':scope > pitch'));
          const midi = pitch?.midi;
          const grace = child.querySelector(':scope > grace');
          if (grace) {
            if (++graceNotes > MOST_NOTES) throw unreadable('too many notes');
            // Played before the next note in the same voice, taking no written time.
            if (pitch)
              // A song keeps at most eight before one note: the last eight of a longer run.
              waiting.set(
                `${staff}/${voice}`,
                [
                  ...(waiting.get(`${staff}/${voice}`) ?? []),
                  { ...pitch, ...(grace.getAttribute('slash') === 'yes' && { slash: true }) },
                ].slice(-MOST_GRACES),
              );
            leading.set(`${staff}/${voice}`, [
              ...(leading.get(`${staff}/${voice}`) ?? []),
              ...slurNumbers(child, 'start'),
            ]);
            // Which grace note each of those begins on, in case it ends on the note they lead into.
            const from = (waiting.get(`${staff}/${voice}`)?.length ?? 1) - 1;
            for (const number of slurNumbers(child, 'start')) graceSlurs.set(`${staff}/${voice}/${number}`, from);
            break;
          }
          const duration = amount(child.querySelector(':scope > duration'));
          const chord = Boolean(child.querySelector(':scope > chord'));
          const start = chord ? lastStart : cursor;
          if (!chord) cursor += duration;
          lastStart = start;
          longest = Math.max(longest, cursor);
          const isRest = Boolean(child.querySelector(':scope > rest'));
          if ((midi === undefined && !isRest) || duration <= 0) break;
          const toTicks = (d: number) => barStart + (d * TICKS_PER_QUARTER) / divisions;
          const { finger, string } = playedWith(child);
          const modification = child.querySelector(':scope > time-modification');
          const ratio = modification && ratioOf(modification);
          const graces = midi === undefined ? undefined : waiting.get(`${staff}/${voice}`);
          if (graces) waiting.delete(`${staff}/${voice}`);
          const event: Event = {
            start: toTicks(start),
            end: toTicks(start + duration),
            midi,
            alter: pitch?.alter,
            ...(ratio && { ratio }),
            ...(ratio && child.querySelector('notations > tuplet[type="start"]') && { bracket: true as const }),
            ...(graces && { graces }),
            voice,
            staff,
            chord,
            tied: Boolean(child.querySelector('notations > tied[type="start"], :scope > tie[type="start"]')),
            marks: [
              ...new Set([
                ...Object.entries(MARKS)
                  .filter(([name]) => child.querySelector(`notations ${name}`))
                  .map(([, mark]) => mark),
                ...(midi === undefined ? [] : coming),
              ]),
            ],
            ...(finger !== undefined && { finger }),
            ...(string && { string }),
            ...(loudness && { loudness }),
          };
          events.push(event);
          if (midi !== undefined) {
            const key = (number: string) => `${staff}/${voice}/${number}`;
            // One can end where the next begins, with the same number.
            for (const number of slurNumbers(child, 'stop')) {
              // From a grace note to the note it leads into: kept with the grace note, as it covers no other note.
              const grace = graceSlurs.get(key(number));
              if (grace !== undefined && leading.get(`${staff}/${voice}`)?.includes(number)) {
                if (graces?.[grace]) graces[grace] = { ...graces[grace], slur: true };
                leading.set(
                  `${staff}/${voice}`,
                  leading.get(`${staff}/${voice}`)!.filter((other) => other !== number),
                );
                continue;
              }
              const from = slurs.get(key(number));
              slurs.delete(key(number));
              // Of two that begin together, the shorter one, as that is a bow and the other a phrase.
              if (from && from.start < event.start) from.slurTo ??= event;
            }
            for (const number of [...(leading.get(`${staff}/${voice}`) ?? []), ...slurNumbers(child, 'start')])
              slurs.set(key(number), event);
            leading.delete(`${staff}/${voice}`);
            for (const name of [...graceSlurs.keys()])
              if (name.startsWith(`${staff}/${voice}/`)) graceSlurs.delete(name);
          }
          loudness = undefined;
          if (midi !== undefined) coming = [];
          if (events.length > MOST_NOTES) throw unreadable('too many notes');
          break;
        }
      }
    }
    // A short first measure is a pickup: its notes end at the first bar line.
    const length = (longest * TICKS_PER_QUARTER) / divisions;
    if (index === 0 && measure.getAttribute('implicit') === 'yes' && length < firstBarLength()) {
      const pad = firstBarLength() - length;
      for (const e of events) {
        e.start += pad;
        e.end += pad;
      }
    }
    barStart += firstBarLength();
  });

  const count = Math.max(1, measures.length);
  if (meters[0]?.measure !== 0) meters.unshift({ measure: 0, beats: 4, beatType: 4 });
  const bars = { meters, measures: count };
  // An overfull last bar would put notes after the end of the score.
  const end = totalLength(bars);
  const inside = events
    .filter((e) => Math.round(e.start) < end)
    .map((e) => ({ ...e, start: Math.round(e.start), end: Math.min(Math.round(e.end), end) }));
  const all = inside
    .flatMap(({ start, end, midi }) => (midi === undefined ? [] : [{ start, length: end - start, midi }]))
    .filter((n) => n.length > 0)
    .sort((a, b) => a.start - b.start || a.midi - b.midi);
  const line = topLine(inside);
  const tuplets = tupletsOf(line, bars);
  const inTuplet = (item: { start: number }) => tuplets.some((t) => t.start <= item.start && item.start < t.end);
  const notes: WrittenNote[] = withSlurEnds(
    line.flatMap(({ midi, ratio: _, bracket: __, ...item }) => (midi === undefined ? [] : [{ ...item, midi }])),
  );
  // Getting louder or softer: from the first note at the sign to the last one before it ends.
  for (const { kind, from, to } of hairpins) {
    const first = notes.find((n) => n.start >= from - 1);
    const last = notes.findLast((n) => n.start < to - 1);
    if (first && last && last.start > first.start) first.spans = { ...first.spans, [kind]: last.start };
  }
  // Rests inside a tuplet are listed: the gaps there cannot be worked out.
  const rests = line.flatMap(({ midi, start, length }) =>
    midi === undefined && inTuplet({ start }) ? [{ start, length }] : [],
  );
  const score: Score = {
    notes,
    ...(rests.length > 0 && { rests }),
    ...(Object.keys(signs).length > 0 && { signs }),
    key: keyOf(fifths, minor),
    meters,
    ...(tuplets.length > 0 && { tuplets }),
    bpm: bpm && bpm >= SLOWEST_BPM && bpm <= 400 ? bpm : DEFAULT_BPM,
    measures: count,
  };
  // The changes after the first speed, each a speed that can be played, and only where it really changes.
  // A file can go back within a measure, so they may be written out of order.
  const marks = tempos
    .filter(({ bpm: speed }) => speed >= SLOWEST_BPM && speed <= 400)
    .sort((a, b) => a.at - b.at)
    .slice(0, MOST_TEMPOS);
  const changes = marks
    .filter(({ at }) => at > 0)
    .filter(({ bpm: speed }, i, list) => speed !== (list[i - 1]?.bpm ?? score.bpm));
  return { score, all, melody: notes, keys, tempos: changes, marks };
}

/** The numbers of the slurs that begin or end on a note, which tell those that overlap apart. */
const slurNumbers = (note: Element, type: 'start' | 'stop') =>
  [...note.querySelectorAll(`:scope > notations > slur[type="${type}"]`)].map((s) => s.getAttribute('number') ?? '1');

/** The finger and string written with a note. An open string is the finger 0. */
function playedWith(note: Element): { finger?: Finger; string?: ViolinString } {
  // An empty number would be read as 0, which is an open string.
  const fingering = note.querySelector('technical > fingering')?.textContent?.trim();
  const digit = /^[0-4]$/.test(fingering ?? '') ? (Number(fingering) as Finger) : undefined;
  const finger = fingering ? digit : note.querySelector('technical > open-string') ? 0 : undefined;
  const string = STRINGS[Number(note.querySelector('technical > string')?.textContent) - 1];
  return { finger, string };
}

/** A pitch and the sign it is written with, which is missing where the app has none for it, such as a double sharp. */
function pitchOf(pitch: Element | null): { midi: number; alter?: Alter } | undefined {
  if (!pitch) return undefined;
  const step = STEPS[pitch.querySelector('step')?.textContent ?? ''];
  const octave = Number(pitch.querySelector('octave')?.textContent);
  if (step === undefined || !Number.isFinite(octave)) return undefined;
  const alter = Math.round(Number(pitch.querySelector('alter')?.textContent) || 0);
  const midi = 12 * (octave + 1) + step + alter;
  if (midi < 0 || midi > 127) return undefined;
  return { midi, ...(Math.abs(alter) <= 1 && { alter: alter as Alter }) };
}

/** Keeps how a note is written only where the key would give it another name, such as C sharp in D minor. */
function withSpelling(score: Score): Score {
  const spelt = <T extends { midi: number; alter?: Alter }>({ alter, ...note }: T, fifths: number) => ({
    ...note,
    ...(alter !== undefined && spell(note.midi, fifths).alter !== alter && { alter }),
  });
  const notes = score.notes.map((note) => {
    const { fifths } = keyAtTick(score, note.start);
    return { ...spelt(note, fifths), ...(note.graces && { graces: note.graces.map((g) => spelt(g, fifths)) }) };
  });
  return { ...score, notes };
}

function ratioOf(modification: Element): [number, number] | undefined {
  const actual = Number(modification.querySelector('actual-notes')?.textContent);
  const normal = Number(modification.querySelector('normal-notes')?.textContent);
  const fits = (n: number) => Number.isInteger(n) && n >= 1 && n <= 16;
  return fits(actual) && fits(normal) && actual !== normal ? [actual, normal] : undefined;
}

type LineItem = Omit<WrittenNote, 'midi'> & { midi?: number; ratio?: [number, number]; bracket?: true };

/**
 * Notes in a row that share one ratio make a tuplet. A new one starts at each bracket, at each bar line, and, without
 * brackets, once a tuplet is full: three triplet eighths take the time of two eighths.
 */
function tupletsOf(line: LineItem[], bars: Pick<Score, 'meters' | 'measures'>): Tuplet[] {
  const tuplets: Tuplet[] = [];
  const measureAt = barFinder(bars);
  /** The shortest note of the last tuplet, as drawn. */
  let shortest = Infinity;
  for (const item of line) {
    const last = tuplets.at(-1);
    const [actual, normal] = item.ratio ?? [];
    if (!actual || !normal) continue;
    if (measureAt(item.start) !== measureAt(endOf(item) - 1)) throw unreadable('tuplet across a bar line');
    const drawn = (item.length * actual) / normal;
    const goesOn =
      last &&
      !item.bracket &&
      last.end === item.start &&
      last.actual === actual &&
      last.normal === normal &&
      measureAt(last.start) === measureAt(item.start) &&
      last.end - last.start < normal * Math.min(shortest, drawn);
    if (goesOn) {
      last.end = endOf(item);
      shortest = Math.min(shortest, drawn);
    } else {
      tuplets.push({ start: item.start, end: endOf(item), actual, normal });
      shortest = drawn;
    }
  }
  return tuplets;
}

/** Slurs end on a note of the line that is kept: the one they ended on, or the last before it. */
const withSlurEnds = (notes: WrittenNote[]) =>
  notes.map(({ spans, ...note }) => {
    const last = spans && notes.findLast((n) => n.start <= spans.slur!);
    return last && last.start > note.start ? { ...note, spans: { slur: last.start } } : note;
  });

/** The highest note of each chord in the first voice of the first staff, and its rests, without overlaps. */
function topLine(events: Event[]): LineItem[] {
  const first = events.find((e) => e.staff === '1' && e.midi !== undefined);
  const line = events.filter((e) => e.staff === '1' && e.voice === (first?.voice ?? '1'));
  const tops = new Map<number, Event>();
  for (const e of line) {
    const now = tops.get(e.start);
    if (!now || (e.midi !== undefined && (now.midi === undefined || now.midi < e.midi))) tops.set(e.start, e);
  }
  // Grace notes and slurs belong to the whole chord, so they go on the note that is kept.
  for (const e of line) {
    const top = tops.get(e.start);
    if (e.graces && top && !top.graces) tops.set(e.start, { ...top, graces: e.graces });
    const kept = tops.get(e.start);
    if (e.slurTo && kept?.midi !== undefined && !kept.slurTo) tops.set(e.start, { ...kept, slurTo: e.slurTo });
  }
  const items = [...tops.values()].sort((a, b) => a.start - b.start);
  const written: LineItem[] = [];
  items.forEach((e, i) => {
    const end = Math.min(e.end, items[i + 1]?.start ?? Infinity);
    if (end <= e.start) return;
    written.push({
      start: e.start,
      length: end - e.start,
      ...(e.midi !== undefined && { midi: e.midi, alter: e.alter }),
      ...(e.ratio && { ratio: e.ratio }),
      ...(e.bracket && { bracket: e.bracket }),
      ...(e.graces && { graces: e.graces }),
      ...(e.tied && { tied: true }),
      ...(e.marks.length > 0 && { marks: e.marks }),
      ...(e.finger !== undefined && { finger: e.finger }),
      ...(e.string && { string: e.string }),
      ...(e.loudness && { loudness: e.loudness }),
      ...(e.slurTo && { spans: { slur: Math.round(e.slurTo.start) } }),
    });
  });
  return written;
}

function readBarline(barline: Element, index: number, sign: (index: number, value: MeasureSign) => void) {
  const repeat = barline.querySelector('repeat')?.getAttribute('direction');
  if (repeat === 'forward') sign(index, 'repeat-start');
  if (repeat === 'backward') sign(index, 'repeat-end');
  const style = barline.querySelector('bar-style')?.textContent;
  if (style === 'light-heavy' && repeat !== 'backward') sign(index, 'final-bar');
  if (style === 'light-light') sign(index, 'double-bar');
}

function keyOf(fifths: number, minor: boolean): Key {
  const major = (((fifths * 7) % 12) + 12) % 12;
  return {
    tonic: minor ? (major + 9) % 12 : major,
    minor,
    fifths,
    scale: [0, 2, 4, 5, 7, 9, 11].map((step) => (major + step) % 12),
  };
}

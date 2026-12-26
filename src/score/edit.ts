import { barLength, barStart, measureAt, meterAt, totalLength } from './bars.ts';
import { EDIT_VALUES, endOf, isNote } from './items.ts';
import { keyAt, keyAtTick, nextPart, partStart } from './movements.ts';
import { canFinger, canPlayOn } from './strings.ts';
import { bpmAt } from './tempo.ts';
import type {
  Alter,
  Finger,
  Key,
  Loudness,
  Mark,
  MeasureSign,
  Meter,
  Movement,
  Score,
  ScoreItem,
  Span,
  Tuplet,
  ViolinString,
  WrittenNote,
  WrittenRest,
} from './types.ts';
import { inBoth, lineOf, openViolin, withViolin } from './violins.ts';

/** A changed score. Bars always stay full, so one change can cost other notes some of their time. */
export interface Edit {
  score: Score;
  /** Where the changed note or rest starts now. */
  at: number;
  removed: number;
  shortened: number;
  /** Where places in the score have gone, when measures came or went. Missing where nothing is left of them. */
  moved?: (at: number) => number | undefined;
}

/** Choosing one of these replaces the others in its group. */
const OPPOSITES: Mark[][] = [
  ['down-bow', 'up-bow'],
  ['pizz', 'arco'],
  ['breath', 'break'],
  // One ornament on a note.
  ['trill', 'short-trill', 'mordent', 'turn', 'tremolo'],
];

/** A measure has one closing bar line, one ending and one instruction to jump. */
const ONE_PER_MEASURE: MeasureSign[][] = [
  ['repeat-end', 'double-bar', 'final-bar'],
  ['ending-1', 'ending-2'],
  ['to-coda', 'fine', 'dc', 'ds', 'dc-al-fine', 'dc-al-coda', 'ds-al-fine', 'ds-al-coda'],
];

export const REST_MARKS: ReadonlySet<Mark> = new Set<Mark>(['hold', 'break']);

/** The tuplet a position is in, if any. */
export const tupletAt = ({ tuplets = [] }: Pick<Score, 'tuplets'>, position: number) =>
  tuplets.find((t) => t.start <= position && position < t.end);

/** Notes and rests in a tuplet keep their place and length, so the tuplet still adds up. */
export const isFixed = (score: Score, item: ScoreItem) => Boolean(tupletAt(score, item.start));

/** Writes an item into the score, taking its time from whatever was there. `old` is what it replaces. */
export function place(score: Score, item: ScoreItem, old?: ScoreItem): Edit {
  const total = totalLength(score);
  const fitted = fitTuplet(score, { ...item, start: Math.max(0, Math.min(total - 1, item.start)) }, old);
  const { start } = fitted;
  const placed = { ...fitted, length: Math.min(fitted.length, total - start) };
  const end = endOf(placed);
  // A tuplet is cut into only as a whole: the change takes all of its time, as if it were one note.
  const tuplets = score.tuplets ?? [];
  // Only an item that takes the place of one in the tuplet stays inside it.
  const slots = [...score.notes, ...(score.rests ?? [])];
  const within = tuplets.find(
    (t) =>
      t.start <= start &&
      end <= t.end &&
      ((old && t.start <= old.start && old.start < t.end) ||
        slots.some((other) => other.start === start && other.length === placed.length)),
  );
  const cut = tuplets.filter((t) => t !== within && t.start < end && t.end > start);
  const isCut = (other: ScoreItem) => cut.some((t) => t.start <= other.start && other.start < t.end);
  /** Where notes that slurs may point to have gone. */
  const moved = new Map<number, number>(old && isNote(old) && isNote(placed) ? [[old.start, start]] : []);
  let removed = 0;
  let shortened = 0;

  const makeRoom = <T extends ScoreItem>(other: T): T[] => {
    if (other.start === old?.start) return [];
    if (isCut(other)) {
      removed += Number(isNote(other));
      return [];
    }
    if (endOf(other) <= start || other.start >= end) return [other];
    const note = Number(isNote(other));
    if (other.start >= start && endOf(other) <= end) {
      removed += note;
      return [];
    }
    shortened += note;
    if (other.start < start) return [{ ...other, length: start - other.start }];
    moved.set(other.start, end);
    return [{ ...other, start: end, length: endOf(other) - end }];
  };
  const notes = score.notes.flatMap(makeRoom);
  const rests = (score.rests ?? []).flatMap(makeRoom);
  if (isNote(placed)) notes.push(placed);
  else rests.push(placed);
  const kept = tuplets.filter((t) => !cut.includes(t));
  const { tuplets: _, ...rest } = score;
  return {
    score: { ...rest, notes: tidy(notes, moved), rests: sorted(rests), ...(kept.length > 0 && { tuplets: kept }) },
    at: start,
    removed,
    shortened,
  };
}

/**
 * Inside a tuplet, a new note or rest takes exactly the place of the one it lands on, so the tuplet still adds up. One
 * that comes from outside the tuplet takes all of its time, from its start.
 */
function fitTuplet<T extends ScoreItem>(score: Score, item: T, old?: ScoreItem): T {
  const tuplet = tupletAt(score, item.start);
  if (!tuplet || (old && tupletAt(score, old.start) === tuplet)) return item;
  const slot = [...score.notes, ...(score.rests ?? [])].find(
    (other) => tuplet.start <= other.start && other.start <= item.start && item.start < endOf(other),
  );
  if (!old && slot) return { ...item, start: slot.start, length: slot.length };
  return { ...item, start: tuplet.start };
}

/**
 * Turns a tuplet back into plain notes, each as long as it is drawn: three triplet eighths become three eighths. For a
 * tuplet that was read wrongly. The bar makes room as when a note gets longer.
 */
export function removeTuplet(score: Score, tuplet: Tuplet): Edit {
  const drawn = (ticks: number) => Math.round((ticks * tuplet.actual) / tuplet.normal);
  const inside = (item: ScoreItem) => tuplet.start <= item.start && item.start < tuplet.end;
  const end = Math.min(totalLength(score), tuplet.start + drawn(tuplet.end - tuplet.start));
  // Other tuplets in the time the notes now take go as a whole, as in place.
  const cut = (score.tuplets ?? []).filter((t) => t !== tuplet && t.start < end && t.end > tuplet.end);
  const isCut = (item: ScoreItem) => cut.some((t) => t.start <= item.start && item.start < t.end);
  /** Where notes that slurs may point to have gone. */
  const moved = new Map<number, number>();
  let removed = 0;
  let shortened = 0;

  const rewrite = <T extends ScoreItem>(item: T): T[] => {
    if (inside(item)) {
      const start = tuplet.start + drawn(item.start - tuplet.start);
      if (start >= end) {
        removed += Number(isNote(item));
        return [];
      }
      if (isNote(item)) moved.set(item.start, start);
      return [{ ...item, start, length: Math.min(drawn(item.length), end - start) }];
    }
    if (isCut(item) || (item.start >= tuplet.end && endOf(item) <= end)) {
      removed += Number(isNote(item));
      return [];
    }
    if (item.start < tuplet.end || item.start >= end) return [item];
    // Starts in the time the notes now take, and lasts past it.
    shortened += Number(isNote(item));
    moved.set(item.start, end);
    return [{ ...item, start: end, length: endOf(item) - end }];
  };
  const notes = score.notes.flatMap(rewrite);
  const rests = (score.rests ?? []).flatMap(rewrite);
  const kept = (score.tuplets ?? []).filter((t) => t !== tuplet && !cut.includes(t));
  const { tuplets: _, ...rest } = score;
  return {
    score: { ...rest, notes: tidy(notes, moved), rests: sorted(rests), ...(kept.length > 0 && { tuplets: kept }) },
    at: tuplet.start,
    removed,
    shortened,
  };
}

/** Lengths that a triplet can share out, as each part is half as long when it is drawn. */
const SHARED: ReadonlySet<number> = new Set([3840, 1920, 960, 480]);

export function canStartTriplet(score: Score, item: ScoreItem) {
  if (!SHARED.has(item.length) || isFixed(score, item)) return false;
  const measure = measureAt(score, item.start);
  return endOf(item) <= barStart(score, measure) + barLength(meterAt(score, measure));
}

/** Shares the time of a note or rest between three: itself, then two rests to write notes over. */
export function startTriplet(score: Score, item: ScoreItem): Edit {
  if (!canStartTriplet(score, item)) return unchanged(score, item);
  const { start } = item;
  const length = item.length / 3;
  const others = (items: ScoreItem[] = []) => items.filter((i) => i.start !== start);
  const first = { ...item, length };
  const rests = [...others(score.rests), ...[1, 2].map((i) => ({ start: start + i * length, length }))];
  const notes = others(score.notes) as WrittenNote[];
  if (isNote(first)) notes.push(first);
  else rests.push(first);
  const tuplet = { start, end: endOf(item), actual: 3, normal: 2 };
  return {
    ...unchanged(score, item),
    score: {
      ...score,
      notes: tidy(notes, new Map()),
      rests: sorted(rests),
      tuplets: [...(score.tuplets ?? []), tuplet].sort((a, b) => a.start - b.start),
    },
  };
}

export const setLength = (score: Score, item: ScoreItem, length: number) =>
  isFixed(score, item) ? unchanged(score, item) : place(score, { ...item, length }, item);

export function moveTo(score: Score, item: ScoreItem, start: number) {
  if (isFixed(score, item)) return unchanged(score, item);
  const latest = totalLength(score) - item.length;
  return place(score, { ...item, start: Math.max(0, Math.min(latest, start)) }, item);
}

export const remove = (score: Score, item: ScoreItem) => place(score, { start: item.start, length: item.length }, item);

/** The note at another pitch. A finger is for one pitch, and a string stays for as long as it can play the note. */
export function atPitch({ finger: _, string, ...note }: WrittenNote, pitch: { midi: number; alter: Alter }) {
  return { ...note, ...pitch, ...(string && canPlayOn(string, pitch.midi) && { string }) };
}

export const setPitch = (score: Score, note: WrittenNote, pitch: { midi: number; alter: Alter }) =>
  place(score, atPitch(note, pitch), note);

export function toggleMark(score: Score, item: ScoreItem, mark: Mark): Edit {
  const { marks = [] } = item;
  const opposites = OPPOSITES.find((group) => group.includes(mark)) ?? [mark];
  const others = marks.filter((m) => !opposites.includes(m));
  const next = marks.includes(mark) ? others : [...others, mark];
  return change(score, item, { marks: next.length ? next : undefined });
}

/** Without a finger, it is worked out again. A string that the finger can't play the note on goes. */
export function setFinger(score: Score, note: WrittenNote, finger: Finger | undefined) {
  const { string } = note;
  const keeps =
    string && (finger === undefined || canFinger(string, note, keyAtTick(score, note.start).fifths, finger));
  return change(score, note, { finger, string: keeps ? string : undefined });
}

/** Without a string, it is worked out again. The finger follows from the string. */
export const setString = (score: Score, note: WrittenNote, string: ViolinString | undefined) =>
  change(score, note, { string, finger: undefined });

const isPlayedLike = (a: WrittenNote, b: WrittenNote) => a.string === b.string && a.finger === b.finger;

/**
 * Plays every later note of the same pitch as this one is played now. Those that someone chose another string or finger
 * for stay as they are, apart from any that were like this one `before` it changed.
 */
export function playLaterLike(score: Score, note: WrittenNote, before: WrittenNote = note): Edit {
  const { string, finger } = note;
  const notes = score.notes.map((later) => {
    if (later.start <= note.start || later.midi !== note.midi || isPlayedLike(later, note)) return later;
    const isFree = later.string === undefined && later.finger === undefined;
    if (!isFree && !isPlayedLike(later, before)) return later;
    const { string: _, finger: __, ...bare } = later;
    return { ...bare, ...(finger !== undefined && { finger }), ...(string && { string }) };
  });
  const changed = notes.some((n, i) => n !== score.notes[i]);
  return { ...unchanged(score, note), score: changed ? { ...score, notes } : score };
}

export const setLoudness = (score: Score, note: WrittenNote, loudness: Loudness) =>
  change(score, note, { loudness: note.loudness === loudness ? undefined : loudness });

export function canTie({ notes }: Score, note: WrittenNote) {
  const next = notes.find((n) => n.start === endOf(note));
  return next?.midi === note.midi;
}

export const toggleTie = (score: Score, note: WrittenNote) =>
  change(score, note, { tied: note.tied ? undefined : true });

export function toggleSpan(score: Score, note: WrittenNote, span: Span): Edit {
  const others = { ...note.spans };
  delete others[span];
  if (note.spans?.[span] !== undefined) return change(score, note, { spans: others });
  const next = score.notes.find((n) => n.start > note.start);
  if (!next) return unchanged(score, note);
  if (span === 'crescendo') delete others.diminuendo;
  if (span === 'diminuendo') delete others.crescendo;
  return change(score, note, { spans: { ...others, [span]: next.start } });
}

/** Ends a symbol on the note nearest to `start`, at least one note after the symbol begins. */
export function endSpanAt(score: Score, note: WrittenNote, span: Span, start: number): Edit {
  const after = score.notes.filter((n) => n.start > note.start);
  if (!after.length) return unchanged(score, note);
  const end = after.reduce((a, b) => (Math.abs(b.start - start) < Math.abs(a.start - start) ? b : a)).start;
  return end === note.spans?.[span]
    ? unchanged(score, note)
    : change(score, note, { spans: { ...note.spans, [span]: end } });
}

export function moveSpanEnd(score: Score, note: WrittenNote, span: Span, by: 1 | -1): Edit {
  const now = score.notes.findIndex((n) => n.start === note.spans?.[span]);
  const next = score.notes[now + by];
  return next && next.start > note.start ? endSpanAt(score, note, span, next.start) : unchanged(score, note);
}

/** Starts a symbol on the note nearest to `start`, at least one note before the symbol ends. */
export function startSpanAt(score: Score, note: WrittenNote, span: Span, start: number): Edit {
  const end = note.spans?.[span];
  const before = end === undefined ? [] : score.notes.filter((n) => n.start < end);
  if (!before.length) return unchanged(score, note);
  const next = before.reduce((a, b) => (Math.abs(b.start - start) < Math.abs(a.start - start) ? b : a));
  if (next.start === note.start) return unchanged(score, note);
  const { [span]: _, ...left } = note.spans!;
  const { spans: _all, ...bare } = note;
  const taken = { ...next.spans };
  if (span === 'crescendo') delete taken.diminuendo;
  if (span === 'diminuendo') delete taken.crescendo;
  const notes = score.notes.map((n) => {
    if (n.start === note.start) return Object.keys(left).length ? { ...bare, spans: left } : bare;
    return n.start === next.start ? { ...n, spans: { ...taken, [span]: end } } : n;
  });
  return { ...unchanged(score, next), score: { ...score, notes } };
}

export function moveSpanStart(score: Score, note: WrittenNote, span: Span, by: 1 | -1): Edit {
  const next = score.notes[score.notes.findIndex((n) => n.start === note.start) + by];
  return next && next.start < note.spans![span]! ? startSpanAt(score, note, span, next.start) : unchanged(score, note);
}

export const measureOf = (score: Score, { start }: ScoreItem) => measureAt(score, start);

/** Adds or removes a symbol on the measure an item is in. */
export function toggleSign(score: Score, item: ScoreItem, sign: MeasureSign): Edit {
  const measure = measureOf(score, item);
  const { [measure]: now = [], ...signs } = score.signs ?? {};
  const rivals = ONE_PER_MEASURE.find((group) => group.includes(sign)) ?? [sign];
  const others = now.filter((s) => !rivals.includes(s));
  const next = now.includes(sign) ? others : [...others, sign];
  return { ...unchanged(score, item), score: { ...score, signs: next.length ? { ...signs, [measure]: next } : signs } };
}

/** The next longer or shorter length that can be written as one note. */
export function nextLength(length: number, by: 1 | -1) {
  const lengths = EDIT_VALUES.map(([value]) => value);
  return by > 0 ? lengths.findLast((l) => l > length) : lengths.find((l) => l < length);
}

/** The same note with its dot added or taken away, if it can have one. */
export function dotted(length: number) {
  const found = EDIT_VALUES.find(([value]) => value === length);
  if (!found) return undefined;
  const other = found[2] ? (length * 2) / 3 : length * 1.5;
  return EDIT_VALUES.some(([value]) => value === other) ? other : undefined;
}

const unchanged = (score: Score, { start }: ScoreItem): Edit => ({ score, at: start, removed: 0, shortened: 0 });

function change(score: Score, item: ScoreItem, changes: Partial<WrittenNote>): Edit {
  const next = { ...item, ...changes };
  for (const key of Object.keys(changes) as (keyof typeof next)[]) if (next[key] === undefined) delete next[key];
  return place(score, next, item);
}

const sorted = <T extends WrittenRest>(items: T[]) => items.sort((a, b) => a.start - b.start);

/** Puts notes in order, and drops ties and slurs that no longer lead anywhere. */
function tidy(notes: WrittenNote[], moved: Map<number, number>) {
  const ordered = sorted(notes);
  return ordered.map((note, i) => {
    const { tied, spans, ...rest } = note;
    if (!tied && !spans) return note;
    const next = ordered[i + 1];
    const kept = Object.entries(spans ?? {}).flatMap(([span, end]) => {
      const last = ordered.findLast((n) => n.start <= (moved.get(end) ?? end));
      return last && last.start > note.start ? [[span, last.start]] : [];
    });
    return {
      ...rest,
      ...(tied && next?.start === endOf(note) && next.midi === note.midi && { tied }),
      ...(kept.length > 0 && { spans: Object.fromEntries(kept) }),
    };
  });
}

/** Makes room in time at `from`, or takes away what is up to `until`. Bar lines have to be at both. */
function shift(score: Score, from: number, until: number, by: number): Pick<Edit, 'removed' | 'shortened'> & Score {
  const cost = { removed: 0, shortened: 0 };
  const next = inBoth(score, (one) => {
    const { removed, shortened, ...shifted } = shiftLine(one, from, until, by);
    cost.removed += removed;
    cost.shortened += shortened;
    return shifted;
  });
  return { ...next, ...cost };
}

function shiftLine(score: Score, from: number, until: number, by: number): Pick<Edit, 'removed' | 'shortened'> & Score {
  let removed = 0;
  let shortened = 0;
  /** Where notes that slurs may point to have gone. */
  const moved = new Map<number, number>();
  const move = <T extends ScoreItem>(item: T): T[] => {
    const end = endOf(item);
    if (item.start >= until) {
      moved.set(item.start, item.start + by);
      return [{ ...item, start: item.start + by }];
    }
    if (item.start >= from) {
      removed += Number(isNote(item));
      moved.set(item.start, from - 1);
      return [];
    }
    if (end <= from) return [item];
    shortened += Number(isNote(item));
    return [{ ...item, length: (until > from && end > until ? end + by : from) - item.start }];
  };
  const notes = score.notes.flatMap(move);
  const rests = score.rests?.flatMap(move);
  const tuplets = score.tuplets?.flatMap((t) => {
    if (t.start >= until) return [{ ...t, start: t.start + by, end: t.end + by }];
    return t.start >= from ? [] : [t];
  });
  return {
    ...score,
    notes: tidy(notes, moved),
    ...(rests && { rests }),
    ...(tuplets && { tuplets }),
    removed,
    shortened,
  };
}

const withoutUndefined = (signs: [number, MeasureSign[]][]) =>
  Object.fromEntries(signs.filter(([, list]) => list.length > 0));
const signsIn = (score: Score) =>
  Object.entries(score.signs ?? {}).map(([measure, signs]) => [Number(measure), signs] as const);

/** Puts an empty measure after another one, which a note over the bar line between them is cut short for. */
export function addMeasure(score: Score, after = score.measures - 1): Edit {
  const at = barStart(score, after + 1);
  const length = barLength(meterAt(score, after));
  const { removed, shortened, ...next } = shift(score, at, at, length);
  const later = (measure: number) => (measure > after ? measure + 1 : measure);
  return {
    score: {
      ...next,
      measures: score.measures + 1,
      meters: score.meters.map((m) => ({ ...m, measure: later(m.measure) })),
      ...(score.signs && { signs: withoutUndefined(signsIn(score).map(([m, signs]) => [later(m), signs])) }),
      ...(score.movements && { movements: score.movements.map((m) => ({ ...m, measure: later(m.measure) })) }),
    },
    at,
    removed,
    shortened,
    moved: (place) => (place >= at ? place + length : place),
  };
}

/** Takes a measure away with everything in it. A score keeps at least one. */
export function removeMeasure(score: Score, measure: number): Edit {
  const from = barStart(score, measure);
  if (score.measures < 2) return { score, at: from, removed: 0, shortened: 0 };
  const until = barStart(score, measure + 1);
  const { removed, shortened, ...next } = shift(score, from, until, from - until);
  const earlier = (m: number) => (m > measure ? m - 1 : m);
  const meters = score.meters
    .map((m) => ({ ...m, measure: earlier(m.measure) }))
    // The time signature of the measure after it, where both began one.
    .filter((m, i, all) => all[i + 1]?.measure !== m.measure && m.measure < score.measures - 1);
  return {
    score: {
      ...next,
      measures: score.measures - 1,
      meters,
      ...(score.signs && {
        signs: withoutUndefined(
          signsIn(score)
            .filter(([m]) => m !== measure)
            .map(([m, signs]) => [earlier(m), signs]),
        ),
      }),
      ...(score.movements && { movements: movementsWithout(score.movements, measure, score.measures - 1) }),
    },
    at: Math.min(from, barStart({ meters }, score.measures - 2)),
    removed,
    shortened,
    moved: (place) => (place < from ? place : place < until ? undefined : place + from - until),
  };
}

/** Notes keep how they sound, and are written as the new key does. */
export const setKey = (score: Score, key: Key): Score =>
  inBoth(score, (one) => ({ ...one, key, notes: one.notes.map(unwritten) }));

/** A note as the key writes it: without its own sharp or flat, so that it keeps how it sounds in another key. */
const unwritten = ({ alter: _, ...note }: WrittenNote): WrittenNote => ({
  ...note,
  ...(note.graces && { graces: note.graces.map(({ alter: __, ...grace }) => grace) }),
});

export const setTempo = (score: Score, bpm: number): Score => ({ ...score, bpm });

/** The speed of the part a measure is in, or of the whole score without movements. */
export function setTempoFrom(score: Score, measure: number, bpm: number): Score {
  const { movements } = score;
  if (!movements?.length) return setTempo(score, bpm);
  const first = partStart(score, measure);
  const until = nextPart(score, measure);
  const old = bpmAt(score, first);
  const onScore = first === 0 && !movements.find((m) => m.measure === 0)?.bpm;
  const changed = movements.map((m) => {
    if (m.measure === first) return onScore ? m : { ...m, bpm };
    // The part after keeps the speed it had from this one.
    return m.measure === until && !m.bpm ? { ...m, bpm: old } : m;
  });
  return { ...score, ...(onScore && { bpm }), movements: changed };
}

type Signature = Pick<Meter, 'beats' | 'beatType'>;

/** Not when a tuplet would go over a bar line, as it can only be written inside one measure. */
export const canSetMeter = ({ tuplets = [], other }: Score, meter: Signature) =>
  [...tuplets, ...(other?.tuplets ?? [])].every((t) => fitsIn(t, meter));

const fitsIn = ({ start, end }: { start: number; end: number }, meter: Signature) =>
  Math.floor(start / barLength(meter)) === Math.floor((end - 1) / barLength(meter));

/**
 * The music from a measure on, as a score of its own. A note that is held over the bar line before it begins again, as
 * it has to make sense after another beginning.
 */
export const scoreFrom = (score: Score, measure: number): Score => inBoth(score, (one) => lineFrom(one, measure));

function lineFrom(score: Score, measure: number): Score {
  const at = barStart(score, measure);
  const { removed: _, shortened: __, ...rest } = shift(score, 0, at, -at);
  const held = score.notes.find((n) => n.start < at && endOf(n) > at);
  const again = held && {
    start: 0,
    length: endOf(held) - at,
    midi: held.midi,
    ...(held.alter !== undefined && { alter: held.alter }),
    ...(held.tied && { tied: true }),
  };
  return {
    ...rest,
    notes: again ? tidy([again, ...rest.notes], new Map()) : rest.notes,
    measures: Math.max(1, score.measures - measure),
    meters: [
      { ...meterAt(score, measure), measure: 0 },
      ...score.meters.filter((m) => m.measure > measure).map((m) => ({ ...m, measure: m.measure - measure })),
    ],
    ...(score.signs && {
      signs: withoutUndefined(
        signsIn(score)
          .filter(([m]) => m >= measure)
          .map(([m, signs]) => [m - measure, signs]),
      ),
    }),
  };
}

/** The music before a measure, which has to be at least the second. */
export function scoreUntil(score: Score, measure: number): Score {
  const at = barStart(score, measure);
  const { removed: _, shortened: __, ...rest } = shift(score, at, Math.max(at, totalLength(score)), 0);
  return {
    ...rest,
    measures: Math.min(measure, score.measures),
    meters: score.meters.filter((m) => m.measure < measure),
    ...(score.signs && { signs: withoutUndefined(signsIn(score).flatMap(([m, s]) => (m < measure ? [[m, s]] : []))) }),
  };
}

const cutTuplet = ({ tuplets = [] }: Score, meter: Signature) => tuplets.find((t) => !fitsIn(t, meter));

/** The same music in another time signature. Triplets that a bar line would cut become plain notes. */
export function fitMeter(score: Score, meter: Signature): Score {
  const isSame = (m: Signature) => m.beats === meter.beats && m.beatType === meter.beatType;
  if (score.meters.every(isSame)) return score;
  return inBoth(score, (one) => {
    let next = one;
    for (let cut = cutTuplet(next, meter); cut; cut = cutTuplet(next, meter)) next = removeTuplet(next, cut).score;
    return setMeter(next, meter);
  });
}

/** Puts other music in the place of everything from a measure on, in the key and tempo of the score. */
export function withScoreFrom(score: Score, measure: number, music: Score): Score {
  const violin = openViolin(score);
  const { other: after, ...open } = withViolin(music, violin);
  const { other: before, ...own } = score;
  const next = withLineFrom(own, measure, open);
  if (!before) return next;
  // Music from before there were two violins has nothing for the second one.
  const empty = { notes: [], rests: undefined, tuplets: undefined };
  const beside = withLineFrom({ ...own, ...empty, ...before }, measure, { ...open, ...empty, ...after });
  return { ...next, other: { violin: before.violin, ...lineOf(beside) } };
}

function withLineFrom(score: Score, measure: number, other: Score): Score {
  const at = barStart(score, measure);
  const { removed: _, shortened: __, ...before } = shift(score, at, Math.max(at, totalLength(score)), 0);
  const { tonic, minor } = score.key;
  const after = other.key.tonic === tonic && other.key.minor === minor ? other : setKey(other, score.key);
  const later = <T extends ScoreItem>(item: T): T => ({ ...item, start: item.start + at });
  const notes = after.notes.map((note) => ({
    ...later(note),
    ...(note.spans && {
      spans: Object.fromEntries(Object.entries(note.spans).map(([span, end]) => [span, end! + at])),
    }),
  }));
  const last = measure > 0 ? meterAt(score, measure - 1) : undefined;
  const [first, ...meters] = after.meters;
  const goesOn = last?.beats === first.beats && last.beatType === first.beatType;
  const { tuplets: ___, ...rest } = before;
  const tuplets = [
    ...(before.tuplets ?? []),
    ...(after.tuplets ?? []).map((t) => ({ ...t, start: t.start + at, end: t.end + at })),
  ];
  return {
    ...rest,
    notes: [...before.notes, ...notes],
    rests: [...(before.rests ?? []), ...(after.rests ?? []).map(later)],
    ...(tuplets.length > 0 && { tuplets }),
    signs: withoutUndefined([
      ...signsIn(score).flatMap(([m, signs]): [number, MeasureSign[]][] => (m < measure ? [[m, signs]] : [])),
      ...signsIn(after).map(([m, signs]): [number, MeasureSign[]] => [m + measure, signs]),
    ]),
    measures: measure + after.measures,
    ...(score.movements && { movements: score.movements.filter((m) => m.measure < measure) }),
    meters: [
      ...score.meters.filter((m) => m.measure < measure),
      ...(goesOn ? [] : [{ ...first, measure }]),
      ...meters.map((m) => ({ ...m, measure: m.measure + measure })),
    ],
  };
}

/** These are at the beginning of a measure, and the others at the end. */
const AT_START: ReadonlySet<MeasureSign> = new Set<MeasureSign>([
  'repeat-start',
  'ending-1',
  'ending-2',
  'segno',
  'coda',
]);

/** Notes stay where they are in time, and the bar lines move. */
export function setMeter(score: Score, { beats, beatType }: Signature): Score {
  if (!canSetMeter(score, { beats, beatType })) return score;
  const length = barLength({ beats, beatType });
  const signs: Record<number, MeasureSign[]> = {};
  for (const [measure, list] of signsIn(score))
    for (const sign of list) {
      const at = AT_START.has(sign) ? barStart(score, measure) : barStart(score, measure + 1) - 1;
      const next = Math.floor(at / length);
      signs[next] = [...(signs[next] ?? []), sign];
    }
  // A movement starts where its first bar did, which is at the start of a bar unless the old bars were longer.
  const movements = score.movements
    ?.map((m) => ({ ...m, measure: Math.floor(barStart(score, m.measure) / length) }))
    .filter((m, i, all) => all[i + 1]?.measure !== m.measure);
  return {
    ...score,
    meters: [{ measure: 0, beats, beatType }],
    measures: Math.ceil(totalLength(score) / length),
    ...(score.signs && { signs }),
    ...(movements && { movements }),
  };
}

/** The movements after a measure is taken away: one that started on it starts on the next, unless another one does. */
function movementsWithout(movements: Movement[], measure: number, measures: number) {
  const moved = movements
    .map((m) => ({ ...m, measure: m.measure > measure ? m.measure - 1 : m.measure }))
    .filter((m, i, all) => m.measure < measures && all[i + 1]?.measure !== m.measure);
  return moved;
}

const sameKey = (a: Key, b: Key) => a.fifths === b.fifths && a.minor === b.minor;

/** The score with these movements. An empty list says there are none. A movement keeps its key only where it changes the key before. */
function withMovements(score: Score, movements: Movement[]): Score {
  const { movements: _, ...rest } = score;
  let before = score.key;
  const tidy = movements.map(({ key, ...movement }) => {
    const changes = key && !sameKey(key, before);
    if (key) before = key;
    return changes ? { ...movement, key } : movement;
  });
  return score.movements ? { ...rest, movements: tidy } : rest;
}

/** Notes from one measure up to another, written as their key writes them. */
function unwrittenIn(score: Score, first: number, until: number): Score {
  const from = barStart(score, first);
  const to = barStart(score, until);
  return inBoth(score, (one) => ({
    ...one,
    notes: one.notes.map((note) => (note.start >= from && note.start < to ? unwritten(note) : note)),
  }));
}

/** A new movement from a measure, on a new line. It has no name yet, and the key it already had. */
export function startMovement(score: Score, measure: number): Score {
  const movements = score.movements ?? [];
  if (measure < 0 || measure >= score.measures || movements.some((m) => m.measure === measure)) return score;
  return { ...score, movements: [...movements, { measure }].sort((a, b) => a.measure - b.measure) };
}

/** Names the movement that starts at a measure. Without a name, it has no heading. */
export function nameMovement(score: Score, measure: number, title: string): Score {
  const name = title.trim();
  const movements = (score.movements ?? []).map((movement) => {
    if (movement.measure !== measure) return movement;
    const { title: _, ...rest } = movement;
    return name ? { ...rest, title: name } : rest;
  });
  return withMovements(score, movements);
}

/** Makes a movement a part of the one before. Its notes keep how they sound, in the key before. */
export function joinMovement(score: Score, measure: number): Score {
  const movements = score.movements ?? [];
  const i = movements.findIndex((m) => m.measure === measure);
  if (i < 0) return score;
  const { key, bpm } = movements[i];
  const after = movements[i + 1];
  // The movement after keeps the key and the speed it had from this one.
  const kept = { ...(key && { key }), ...(bpm && { bpm }) };
  const rest = movements.flatMap((m, j) => (j === i ? [] : [j === i + 1 ? { ...kept, ...m } : m]));
  const joined = withMovements(score, rest);
  return key ? unwrittenIn(joined, measure, after?.measure ?? score.measures) : joined;
}

/** The key of the part a measure is in, or of the whole score without movements. Notes keep how they sound. */
export function setKeyFrom(score: Score, measure: number, key: Key): Score {
  const movements = score.movements ?? [];
  if (!movements.length) return setKey(score, key);
  const first = partStart(score, measure);
  const until = nextPart(score, measure) ?? score.measures;
  const old = keyAt(score, first);
  // The piece has the key of its first bars, unless the movement there has one of its own.
  const onScore = first === 0 && !movements.find((m) => m.measure === 0)?.key;
  const changed = movements.map((m) => {
    if (m.measure === first) return onScore ? m : { ...m, key };
    // The part after keeps the key it had from this one.
    return m.measure === until && !m.key ? { ...m, key: old } : m;
  });
  const keyed = onScore ? { ...score, key } : score;
  return unwrittenIn(withMovements(keyed, changed), first, until);
}

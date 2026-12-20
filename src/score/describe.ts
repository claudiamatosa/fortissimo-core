import { barStart } from './bars.ts';
import { isNote } from './items.ts';
import type {
  Finger,
  Loudness,
  Mark,
  MeasureSign,
  Score,
  ScoreItem,
  Span,
  ViolinString,
  WrittenNote,
} from './types.ts';

export type SymbolName = Mark | Loudness | Span | `finger-${Finger}` | `string-${ViolinString}` | 'tie';

/** What one change did, and where it is in the score afterwards, in ticks. */
export type ScoreChange = { at: number } & (
  | { kind: 'pitch'; from: WrittenNote; to: WrittenNote }
  | { kind: 'length' | 'moved' | 'added' | 'deleted'; item: ScoreItem }
  | { kind: 'symbol'; symbol: SymbolName; on: boolean }
  /** A slur or hairpin begins or ends somewhere else. */
  | { kind: 'ends'; span: Span }
  | { kind: 'sign'; sign: MeasureSign; on: boolean }
  | { kind: 'tuplet'; actual: number; on: boolean }
  | { kind: 'movement'; how: 'started' | 'named' | 'joined' }
  | { kind: 'other' }
);

type Parts = Pick<Score, 'notes' | 'rests' | 'signs' | 'tuplets'> & Partial<Pick<Score, 'movements' | 'measures'>>;

const itemsIn = ({ notes, rests = [] }: Parts) =>
  new Map<number, ScoreItem>([...rests, ...notes].map((i) => [i.start, i]));
const alike = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** The symbols on a note or rest, apart from where slurs and hairpins end. */
function symbolsOf(item: ScoreItem): SymbolName[] {
  const marks = item.marks ?? [];
  if (!isNote(item)) return marks;
  return [
    ...marks,
    ...(item.finger === undefined ? [] : [`finger-${item.finger}` as const]),
    ...(item.string ? [`string-${item.string}` as const] : []),
    ...(item.loudness ? [item.loudness] : []),
    ...(Object.keys(item.spans ?? {}) as Span[]),
    ...(item.tied ? ['tie' as const] : []),
  ];
}

/** Finds what one change did, from the scores before and after. What it cost the notes around it is left out. */
export function describeChange(before: Parts, after: Score): ScoreChange {
  return (
    changedMovement(before, after) ??
    changedSign(before, after) ??
    changedTuplet(before, after) ??
    changedPlace(before, after) ??
    changedItem(before, after) ?? { kind: 'other', at: firstDifference(before, after) }
  );
}

/** A movement that was started, named or joined. Not when measures came or went, which moves them all. */
function changedMovement(before: Parts, after: Score): ScoreChange | undefined {
  if (before.measures !== undefined && before.measures !== after.measures) return undefined;
  const [was, is] = [before.movements ?? [], after.movements ?? []];
  const at = (measure: number) => barStart(after, measure);
  const started = is.find((m) => !was.some((w) => w.measure === m.measure));
  if (started) return { kind: 'movement', at: at(started.measure), how: 'started' };
  const joined = was.find((w) => !is.some((m) => m.measure === w.measure));
  if (joined) return { kind: 'movement', at: at(joined.measure), how: 'joined' };
  const named = is.find((m) => was.find((w) => w.measure === m.measure)?.title !== m.title);
  return named && { kind: 'movement', at: at(named.measure), how: 'named' };
}

function changedSign(before: Parts, after: Score): ScoreChange | undefined {
  const measures = new Set([...Object.keys(before.signs ?? {}), ...Object.keys(after.signs ?? {})].map(Number));
  for (const measure of measures) {
    const was = before.signs?.[measure] ?? [];
    const is = after.signs?.[measure] ?? [];
    const at = barStart(after, measure);
    const added = is.find((sign) => !was.includes(sign));
    if (added) return { kind: 'sign', at, sign: added, on: true };
    const removed = was.find((sign) => !is.includes(sign));
    if (removed) return { kind: 'sign', at, sign: removed, on: false };
  }
  return undefined;
}

/** Only where the notes are still there. A change that writes over a tuplet is about what was written. */
function changedTuplet(before: Parts, after: Score): ScoreChange | undefined {
  const [was, is] = [before.tuplets ?? [], after.tuplets ?? []];
  const added = is.find((t) => !was.some(({ start }) => start === t.start));
  if (added) return { kind: 'tuplet', at: added.start, actual: added.actual, on: true };
  const removed = was.find((t) => !is.some(({ start }) => start === t.start));
  if (!removed) return undefined;
  const first = itemsIn(before).get(removed.start);
  const now = itemsIn(after).get(removed.start);
  const drawn = first && (first.length * removed.actual) / removed.normal;
  return now && Math.abs(now.length - drawn!) < 1 && alike({ ...first, length: 0 }, { ...now, length: 0 })
    ? { kind: 'tuplet', at: removed.start, actual: removed.actual, on: false }
    : undefined;
}

/** Something that went from one start to another, came or went. */
function changedPlace(before: Parts, after: Score): ScoreChange | undefined {
  const [was, is] = [itemsIn(before), itemsIn(after)];
  const isNew = (item: ScoreItem) => {
    const old = was.get(item.start);
    return !old || isNote(old) !== isNote(item) || (isNote(old) && isNote(item) && old.midi !== item.midi);
  };
  const left = [...was.values()].filter((item) => {
    const now = is.get(item.start);
    return !now || isNote(now) !== isNote(item);
  });
  const came = [...is.values()].filter(isNew);
  const sameAs = (a: ScoreItem) => (b: ScoreItem) =>
    a.start !== b.start && alike({ ...a, start: 0, spans: 0, tied: 0 }, { ...b, start: 0, spans: 0, tied: 0 });
  // A moved note leaves its place, so it is told apart from one that only has a new pitch.
  const moved = came.find((item) => left.some(sameAs(item)));
  if (moved) return { kind: 'moved', at: moved.start, item: moved };
  const deleted = left.find((item) => {
    const now = is.get(item.start);
    return isNote(item) && now && !isNote(now) && now.length === item.length;
  });
  if (deleted) return { kind: 'deleted', at: deleted.start, item: deleted };
  // What another note was cut short to make room for also starts somewhere new, but ends where it did.
  const ends = new Set([...was.values()].map((item) => item.start + item.length));
  const wasCut = (item: ScoreItem) =>
    ends.has(item.start + item.length) &&
    left.some(
      (l) =>
        l.start + l.length === item.start + item.length &&
        l.start < item.start &&
        isNote(l) === isNote(item) &&
        (!isNote(l) || l.midi === (item as WrittenNote).midi),
    );
  const added = came.find((item) => !was.has(item.start) && !wasCut(item)) ?? came.find((item) => !isNote(item));
  return added && { kind: 'added', at: added.start, item: added };
}

/** A note or rest that stayed where it is. */
function changedItem(before: Parts, after: Score): ScoreChange | undefined {
  const is = itemsIn(after);
  const pairs = [...itemsIn(before).values()].flatMap((was) => {
    const now = is.get(was.start);
    return now ? [[was, now] as const] : [];
  });
  for (const [was, now] of pairs)
    if (isNote(was) && isNote(now) && (was.midi !== now.midi || was.alter !== now.alter))
      return { kind: 'pitch', at: now.start, from: was, to: now };
  // What got longer took the time of others, which may also have got shorter.
  const changed = pairs
    .filter(([was, now]) => was.length !== now.length)
    .map(([was, now]) => ({ now, by: now.length - was.length }));
  const longest = changed.sort((a, b) => b.by - a.by)[0];
  if (longest) return { kind: 'length', at: longest.now.start, item: longest.now };
  return changedSymbol(pairs);
}

function changedSymbol(pairs: (readonly [ScoreItem, ScoreItem])[]): ScoreChange | undefined {
  const added = pairs.flatMap(([was, now]) =>
    symbolsOf(now)
      .filter((s) => !symbolsOf(was).includes(s))
      .map((symbol) => ({ at: now.start, symbol })),
  );
  const removed = pairs.flatMap(([was, now]) =>
    symbolsOf(was)
      .filter((s) => !symbolsOf(now).includes(s))
      .map((symbol) => ({ at: now.start, symbol })),
  );
  if (added[0]) {
    const { at, symbol } = added[0];
    // On another note before this change.
    if (removed.some((r) => r.symbol === symbol)) return { kind: 'ends', at, span: symbol as Span };
    return { kind: 'symbol', at, symbol, on: true };
  }
  if (removed[0]) return { kind: 'symbol', ...removed[0], on: false };
  for (const [was, now] of pairs) {
    if (!isNote(was) || !isNote(now)) continue;
    const span = (Object.keys(now.spans ?? {}) as Span[]).find((s) => now.spans![s] !== was.spans?.[s]);
    if (span) return { kind: 'ends', at: now.start, span };
  }
  return undefined;
}

function firstDifference(before: Parts, after: Parts) {
  const was = itemsIn(before);
  const different = [...itemsIn(after).values()].filter((item) => !alike(item, was.get(item.start)));
  return different.length ? Math.min(...different.map(({ start }) => start)) : 0;
}

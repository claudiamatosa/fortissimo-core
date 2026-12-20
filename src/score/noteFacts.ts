import { tupletAt } from './edit.ts';
import { isNote } from './items.ts';
import { fingerings, type Place } from './strings.ts';
import type { Grace, Loudness, Mark, Score, ScoreItem, Span } from './types.ts';

/** Everything the score says about one note or rest, for naming it in words. */
export interface NoteFacts {
  item: ScoreItem;
  /** `actual` of the tuplet the item is in, such as 3 for a triplet. */
  tuplet?: number;
  /** Missing for rests, and for notes with no fingering, such as those too low for a violin. */
  place?: Place;
  graces: Grace[];
  marks: Mark[];
  loudness?: Loudness;
  /** Spans beginning on this note. */
  begins: Span[];
  /** Spans whose last note this is. */
  ends: Span[];
  tied: boolean;
  /** Held over from a note tied to it, so it isn't played again. */
  heldFrom: boolean;
}

/** What is worked out once for a whole line of notes, so that each note is quick to describe. */
export interface LineContext {
  /** From `fingerings`. */
  places: Map<number, Place>;
  /** The spans that end on each note, by where it starts. */
  ends: Map<number, Span[]>;
  /** Where the notes held over from a tied note start. */
  held: Set<number>;
}

/** The fingering of the open violin, where each of its spans ends and which notes are held over, in one pass. */
export function lineContext(score: Score): LineContext {
  const ends = new Map<number, Span[]>();
  const held = new Set<number>();
  score.notes.forEach(({ spans = {}, tied, midi }, i) => {
    for (const [span, end] of Object.entries(spans) as [Span, number][])
      ends.set(end, [...(ends.get(end) ?? []), span]);
    const next = score.notes[i + 1];
    if (tied && next?.midi === midi) held.add(next.start);
  });
  return { places: fingerings(score), ends, held };
}

/** What one item of the open violin says. `line` comes from `lineContext`, worked out once for the whole line. */
export function noteFacts(score: Score, item: ScoreItem, { places, ends: endsAt, held }: LineContext): NoteFacts {
  const tuplet = tupletAt(score, item.start)?.actual;
  const marks = item.marks ?? [];
  if (!isNote(item))
    return { item, ...(tuplet && { tuplet }), graces: [], marks, begins: [], ends: [], tied: false, heldFrom: false };
  const place = places.get(item.start);
  const ends = endsAt.get(item.start) ?? [];
  return {
    item,
    ...(tuplet && { tuplet }),
    ...(place && { place }),
    graces: item.graces ?? [],
    marks,
    ...(item.loudness && { loudness: item.loudness }),
    begins: Object.keys(item.spans ?? {}) as Span[],
    ends,
    tied: Boolean(item.tied),
    heldFrom: held.has(item.start),
  };
}

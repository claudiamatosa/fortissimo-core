import type { Score, Violin, ViolinLine } from './types.ts';

/** Only what one violin has, without what isn't there. */
export const lineOf = ({ notes, rests, tuplets }: ViolinLine): ViolinLine => ({
  notes,
  ...(rests && { rests }),
  ...(tuplets && { tuplets }),
});

/** The score with another line of notes, and without a violin beside it. */
function withLine(score: Score, line: ViolinLine): Score {
  const { notes: _, rests: __, tuplets: ___, other: ____, ...page } = score;
  return { ...page, ...lineOf(line) };
}

/** The violin whose notes are in the score itself. */
export const openViolin = ({ other }: Pick<Score, 'other'>): Violin => (other?.violin === 1 ? 2 : 1);

/** The same music with a violin open, and the other one beside it. With only one violin, that one is open. */
export function withViolin(score: Score, violin: Violin): Score {
  const { other } = score;
  if (other?.violin !== violin) return score;
  return { ...withLine(score, other), other: { violin: openViolin(score), ...lineOf(score) } };
}

export const addSecond = (score: Score): Score => (score.other ? score : { ...score, other: { violin: 2, notes: [] } });

export function removeSecond(score: Score): Score {
  if (!score.other) return score;
  const { other: _, ...first } = withViolin(score, 1);
  return first;
}

/** Marks and recordings say which violin they belong to. Those of the first one say nothing, as in songs with one. */
export interface OfViolin {
  violin?: 2;
}

export const isOf =
  (violin: Violin) =>
  (item: OfViolin): boolean =>
    (item.violin ?? 1) === violin;

/** The same thing for another violin. */
export function forViolin<T extends OfViolin>(item: T, violin: Violin): T {
  const { violin: _, ...rest } = item;
  return { ...rest, ...(violin === 2 && { violin }) } as T;
}

/** Changes the notes of both violins in the same way. What they share comes from the open one. */
export function inBoth(score: Score, change: (one: Score) => Score): Score {
  const { other, ...open } = score;
  if (!other) return change(score);
  return { ...change(open), other: { violin: other.violin, ...lineOf(change(withLine(score, other))) } };
}

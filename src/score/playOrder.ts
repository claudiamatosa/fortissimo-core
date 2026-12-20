import { movementRanges } from './movements.ts';
import type { Jump, MeasureSign, Score } from './types.ts';

const GOING_BACK: Jump[] = ['dc', 'ds', 'dc-al-fine', 'dc-al-coda', 'ds-al-fine', 'ds-al-coda'];

/**
 * The measures a musician would play, in order, counted from 0. Each repeat and each jump back happens once, inside its
 * own movement: D.C. goes back to the start of the movement, and D.S. to the sign in it.
 */
export function playOrder(score: Pick<Score, 'measures' | 'signs' | 'movements'>): number[] {
  const { signs = {} } = score;
  return movementRanges(score).flatMap(({ first, last }) => {
    const own = Object.fromEntries(
      Object.entries(signs)
        .filter(([at]) => Number(at) >= first && Number(at) <= last)
        .map(([at, those]) => [Number(at) - first, those]),
    );
    return orderOf(last - first + 1, own).map((measure) => measure + first);
  });
}

/** The order for one movement, or for a piece without movements, with its measures counted from 0. */
function orderOf(measures: number, signs: Record<number, MeasureSign[]>): number[] {
  const has = (at: number, sign: MeasureSign) => Boolean(signs[at]?.includes(sign));
  const find = (sign: MeasureSign) => Array.from({ length: measures }, (_, i) => i).find((i) => has(i, sign));
  const order: number[] = [];
  let repeatFrom = 0;
  const repeated = new Set<number>();
  /** The jump that has been taken. Afterwards repeats are skipped, as is usual. */
  let jump: Jump | undefined;

  for (let at = 0; at < measures; ) {
    if (has(at, 'repeat-start')) repeatFrom = at;
    if (has(at, 'ending-1') && (jump || repeated.has(repeatFrom))) {
      while (has(at, 'ending-1')) at++;
      repeatFrom = at;
      continue;
    }
    order.push(at);
    if (has(at, 'repeat-end') && !jump) {
      if (!repeated.has(repeatFrom)) {
        repeated.add(repeatFrom);
        at = repeatFrom;
        continue;
      }
      repeatFrom = at + 1;
    }
    if (jump && !jump.endsWith('coda') && has(at, 'fine')) break;
    if (jump?.endsWith('coda') && has(at, 'to-coda')) {
      const coda = find('coda');
      if (coda !== undefined && coda > at) {
        at = coda;
        continue;
      }
    }
    const back = jump ? undefined : GOING_BACK.find((j) => has(at, j));
    if (back) {
      jump = back;
      at = back.startsWith('ds') ? (find('segno') ?? 0) : 0;
      continue;
    }
    at++;
  }
  return order;
}

import { MAX_SECONDS } from '../audio/limits.ts';
import type { FailureReason } from '../engine/types.ts';
import { DEFAULT_BPM } from '../score/movementSpeeds.ts';

/** The most that is read at once: the limits of homr-web, checked early so that nobody waits for the models first. */
export const SHEET_LIMITS = { fileBytes: 200 * 1024 ** 2, files: 200 };

/**
 * Music longer than this can't become a song, so reading stops as soon as the pages read so far add up to more. Music
 * read from pages has no tempo, so the check at the end uses 96 a minute too.
 */
export const MOST_QUARTERS = (MAX_SECONDS * DEFAULT_BPM) / 60;

/**
 * Whether to stop reading, as homr-web reports each page: the music so far is too long, and there are pages left. After
 * the last page nothing is saved by stopping, and the check at the end gives the precise reason, such as a time
 * signature that was misread.
 */
export const isTooLongToRead = ({ done, total, quarters = 0 }: { done: number; total: number; quarters?: number }) =>
  quarters > MOST_QUARTERS && done < total;

/** Whether the notes may be wrong because a page was too small or too blurred, from the warnings of homr-web. */
export const isHardToRead = (warnings: readonly { kind: string }[]) =>
  warnings.some(({ kind }) => kind === 'low-resolution');

const REASONS: Record<string, FailureReason> = {
  'no-music': 'no-music',
  unreadable: 'unreadable',
  'too-large': 'too-large',
  model: 'reading-download',
  memory: 'failed',
};

/** The failure reason for a kind of error from homr-web. A kind this doesn't know is `failed`. */
export const failureOfReadError = (kind: string | undefined): FailureReason =>
  (kind !== undefined && Object.hasOwn(REASONS, kind) && REASONS[kind]) || 'failed';

import type { Stereo } from '../audio/types.ts';
import type { BeatGrid, SungNote } from '../score/types.ts';

export const STEPS = ['tools', 'separate', 'notes', 'score'] as const;
/** The steps of reading sheet music from PDFs and pictures. */
export const SHEET_STEPS = ['readingTools', 'pages', 'reading', 'writing'] as const;
export type Step = (typeof STEPS)[number] | (typeof SHEET_STEPS)[number];

export interface Progress {
  step: Step;
  /** 0 to 1 within the step. */
  fraction: number;
  /** Pages being read, once known. */
  pages?: number;
}

/** Something worth telling the person waiting. The words are in en.json. */
export interface LogEntry {
  id: 'log.opened' | 'log.tools' | 'log.separated' | 'log.notes' | 'log.beat' | 'log.openedSheet' | 'log.readingTools';
  values?: Record<string, string | number>;
}

export interface Update extends Progress {
  log?: LogEntry;
}

export interface Analysis {
  melody: SungNote[];
  grid: BeatGrid;
  backing: Stereo;
}

export type FailureReason =
  | 'unsupported'
  | 'download'
  | 'no-melody'
  | 'no-music'
  | 'time-signature'
  | 'no-beat'
  | 'unreadable'
  | 'too-long'
  | 'not-practice'
  | 'newer-practice'
  | 'sound'
  | 'reading-download'
  | 'too-large'
  | 'closed'
  | 'failed';

export class EngineError extends Error {
  override name = 'EngineError';

  constructor(
    readonly reason: FailureReason,
    detail?: string,
  ) {
    super(detail ?? reason);
  }
}

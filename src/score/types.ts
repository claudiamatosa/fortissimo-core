/** A sung note, timed in seconds. */
export interface SungNote {
  start: number;
  end: number;
  midi: number;
}

export type Mark =
  | 'hold'
  | 'breath'
  | 'break'
  | 'staccato'
  | 'tenuto'
  | 'accent'
  | 'down-bow'
  | 'up-bow'
  | 'trill'
  /** A few quick notes at the start: up and back, down and back, or around the note. */
  | 'short-trill'
  | 'mordent'
  | 'turn'
  /** The note again and again, with quick bows. */
  | 'tremolo'
  | 'pizz'
  | 'arco';

export type Finger = 0 | 1 | 2 | 3 | 4;

/** The four strings, from the lowest. */
export type ViolinString = 'G' | 'D' | 'A' | 'E';

export type Loudness = 'pp' | 'p' | 'mp' | 'mf' | 'f' | 'ff';

/** Symbols that cover several notes. */
export type Span = 'slur' | 'crescendo' | 'diminuendo';

/** Flat, natural or sharp. */
export type Alter = -1 | 0 | 1;

/** A note played quickly just before a written note, taking its time from the note before. */
export interface Grace {
  midi: number;
  alter?: Alter;
  /** Played as short as possible: an acciaccatura, drawn with a slash. */
  slash?: boolean;
  /** A slur begins here and ends on the note these lead into, so they are played in one bow. */
  slur?: boolean;
}

/** A written note. Positions and lengths are in ticks (see ticks.ts) from the first bar line. */
export interface WrittenNote {
  start: number;
  length: number;
  midi: number;
  /** How to spell the pitch, when the key's usual spelling is not wanted. */
  alter?: Alter;
  /** Joined to the next note, which has the same pitch. */
  tied?: boolean;
  marks?: Mark[];
  finger?: Finger;
  /** Chosen by someone or written in the sheet music. Without one, strings.ts works it out. */
  string?: ViolinString;
  loudness?: Loudness;
  /** For each symbol that begins here, the start of the last note it covers. */
  spans?: Partial<Record<Span, number>>;
  /** Grace notes before this one, in the order they are played. */
  graces?: Grace[];
}

/** A rest someone placed. Other silences are written as rests without being listed. */
export interface WrittenRest {
  start: number;
  length: number;
  marks?: Mark[];
}

export type ScoreItem = WrittenNote | WrittenRest;

/** Words at the end of a measure that send the player somewhere else. */
export type Jump = 'to-coda' | 'fine' | 'dc' | 'ds' | 'dc-al-fine' | 'dc-al-coda' | 'ds-al-fine' | 'ds-al-coda';

/** Symbols that belong to a whole measure and say what order to play in. */
export type MeasureSign =
  | 'repeat-start'
  | 'repeat-end'
  | 'ending-1'
  | 'ending-2'
  | 'double-bar'
  | 'final-bar'
  | 'segno'
  | 'coda'
  | Jump;

export interface BeatGrid {
  /** Every beat in seconds, starting on the first bar line. */
  beats: number[];
  beatsPerBar: number;
  bpm: number;
}

export interface Key {
  /** Pitch class of the home note, 0 for C. */
  tonic: number;
  minor: boolean;
  fifths: number;
  /** Pitch classes in the scale. */
  scale: number[];
}

/** A time signature, from a measure on. Measures count from 0. */
export interface Meter {
  measure: number;
  beats: number;
  beatType: 1 | 2 | 4 | 8 | 16 | 32;
}

/** Notes and rests that share out time differently, such as 3 in the time of 2. Never crosses a bar line. */
export interface Tuplet {
  start: number;
  end: number;
  actual: number;
  normal: number;
}

export type Difficulty = 'Beginner' | 'Intermediate' | 'Expert';

/** The first is above the second. */
export type Violin = 1 | 2;

/** What only one violin has. Everything else in a score is shared. */
export interface ViolinLine {
  notes: WrittenNote[];
  rests?: WrittenRest[];
  /** Sorted, and never two at one time. */
  tuplets?: Tuplet[];
}

/**
 * Where a movement of a piece starts, as the original marks it: "I.", "2. Adagio", "Var. I". Each starts on a new line,
 * under its title when there is one.
 */
export interface Movement {
  /** Counted from 0. The first movement may start after measure 0, when there is an introduction without a heading. */
  measure: number;
  /** As written in the original, such as "II", "2. Adagio" or "Var. I". Missing when only the break was found. */
  title?: string;
  /** The key from this measure on. Missing when it is the key of the movement before. */
  key?: Key;
  /** Quarter notes a minute from this measure on. Missing when it is the speed of the movement before. */
  bpm?: number;
}

export interface Score extends ViolinLine {
  /** By measure, counted from 0. */
  signs?: Record<number, MeasureSign[]>;
  key: Key;
  /** Sorted, the first at measure 0. */
  meters: Meter[];
  /** Quarter notes a minute, from the start to the first movement with a speed of its own. */
  bpm: number;
  measures: number;
  /**
   * The violin that isn't open, in a score with two. The notes of the open one are in the score itself, so that what
   * changes or reads one line of notes works on that one. See violins.ts.
   */
  other?: ViolinLine & { violin: Violin };
  /** Sorted, never two at one measure. Missing or empty: one piece without movements. `key` is the key at measure 0. */
  movements?: Movement[];
}

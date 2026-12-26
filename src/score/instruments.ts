/** The kinds of instrument that the backing has a sound for, besides the piano that plays everything else. */
export const INSTRUMENTS = ['strings', 'winds'] as const;
export type Instrument = (typeof INSTRUMENTS)[number];

/** Bowed instruments with a name that can't be anything else, even a "violino piccolo". */
const SURELY_STRINGS = /viol(?!ão|ao)|cello|\b(vln?|vla|vc|vlc)\b/i;
const WINDS =
  /flute|flauto|flauti|fl[öo]te|piccolo|recorder|obo[ei]|hautbois|clarin|klarin|bassoon|basson|fagott|horn|\bcorn[oi]\b|\bcors?\b|cornet|trumpet|trompet|tromb|posaun|tuba|sax|euphonium|wind|brass|\b(fl|ob|cl|fg|bsn|hn|tpt|tbn)\b/i;
const OTHER_BASSES = /drum|guitar|electric|voice|vocal|sing/i;
const STRINGS =
  /string|streich|\barch[io]\b|cordes|fiddle|gamba|\b(contra|kontra|double )?b[aä]ss(o|i|e|es)?\b|\bcb\b/i;

/** The MIDI programs of basses that are plucked or made by a synthesiser, and of voices. */
const isOtherBass = (program = 0) => (program >= 33 && program <= 40) || (program >= 53 && program <= 55);

function byProgram(program: number): Instrument | undefined {
  // Violin, viola, cello, double bass and tremolo, then the string ensembles. Those in between are plucked or drums.
  if ((program >= 41 && program <= 45) || (program >= 49 && program <= 52)) return 'strings';
  if (program >= 57 && program <= 80) return 'winds';
  return undefined;
}

/**
 * The kind of instrument that plays a part, or nothing where the piano does. A file says it in up to three ways:
 * `sound` is a name from the MusicXML list, such as "strings.cello", and `program` is a MIDI program, counted from 1.
 * The program comes last, because many files leave it at the piano. Only a bass isn't known by its name alone.
 */
export function instrumentOf(part: { name: string; sound?: string; program?: number }): Instrument | undefined {
  if (part.sound) {
    if (/^strings\.(?!harp)/.test(part.sound)) return 'strings';
    return /^(wind|brass)\./.test(part.sound) ? 'winds' : undefined;
  }
  if (SURELY_STRINGS.test(part.name)) return 'strings';
  if (WINDS.test(part.name)) return 'winds';
  if (STRINGS.test(part.name) && !OTHER_BASSES.test(part.name) && !isOtherBass(part.program)) return 'strings';
  return part.program ? byProgram(part.program) : undefined;
}

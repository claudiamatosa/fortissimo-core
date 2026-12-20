import { barLength, barStart, clickLength, measureAt, meterAt, totalLength } from './bars.ts';
import { endOf, itemsOf, soundingNotes } from './items.ts';
import { keyAtTick } from './movements.ts';
import { playOrder } from './playOrder.ts';
import { secondsAt, tickAt } from './rhythm.ts';
import { SIXTEENTH, TICKS_PER_QUARTER } from './ticks.ts';
import type { BeatGrid, Loudness, Score, WrittenNote } from './types.ts';
import { withViolin } from './violins.ts';

/** A note as it sounds, in seconds. */
export interface TimedNote {
  start: number;
  end: number;
  midi: number;
  /** Under a slur with the note before, so it is played in the same bow, with no new start. */
  slurred?: boolean;
  /** How loud it begins and ends, where that isn't 1, which is medium loud. Between the two it changes evenly. */
  level?: number;
  levelEnd?: number;
  /** Begins with more weight. */
  accent?: boolean;
  /** Plucked, not bowed. */
  plucked?: boolean;
}

export interface Click {
  time: number;
  strong: boolean;
}

/** A stretch of the recording, and when it is heard. All in seconds. */
export interface Cut {
  from: number;
  to: number;
  at: number;
}

/** A score in the order and time it is played, ready for the violin, the clicks and the recordings. */
export interface Performance {
  /** Of the open violin. */
  notes: TimedNote[];
  /** Of the violin beside it, in a score with two. */
  other?: TimedNote[];
  clicks: Click[];
  cuts: Cut[];
  duration: number;
  /** The written position, in sixteenths, heard at a time. */
  writtenAt: (seconds: number) => number;
  /** When a written position is first heard. */
  timeOf: (position: number) => number;
}

/** A hold lasts as long again, up to two beats. A break is one beat of silence. */
const LONGEST_HOLD = 8 * SIXTEENTH;
const BREAK = 4 * SIXTEENTH;

interface Part extends Cut {
  /** Written positions. A pause stays where it is. */
  start: number;
  end: number;
  /** After a pause without silence, so a note that goes on in it is not played again. */
  goesOn?: boolean;
}

interface Pause {
  at: number;
  hold: number;
  silence: number;
}

/** Whether playing the score as written would leave the recording behind. */
export const leavesRecording = (score: Score) =>
  pausesOf(score).length > 0 || playOrder(score).some((measure, i) => measure !== i);

/** Plays the recording's way, straight through, unless the recording should follow the score. */
export function perform(score: Score, grid: BeatGrid, duration: number, followScore: boolean): Performance {
  const { parts, pauses, length } =
    followScore && leavesRecording(score)
      ? arrange(score, grid, duration)
      : { parts: [whole(grid, duration)], pauses: [], length: duration };

  const clicks: Click[] = [];
  // A score in the recording's own beat keeps the recording's clicks, as it always had. Others click per bar.
  const [first] = score.meters;
  const clicksFromGrid = score.meters.length === 1 && first.beatType === 4 && first.beats === grid.beatsPerBar;
  for (const part of parts) {
    const time = (position: number) => part.at + secondsAt(grid, position) - part.from;
    if (clicksFromGrid)
      grid.beats.forEach((second, beat) => {
        if (second >= part.from && second < part.to)
          clicks.push({ time: part.at + second - part.from, strong: beat % grid.beatsPerBar === 0 });
      });
    else clicks.push(...clicksIn(score, part).map((at) => ({ time: time(at.position), strong: at.strong })));
  }

  return {
    notes: play(score.notes, parts, pauses, grid, (at) => keyAtTick(score, at).scale),
    ...(score.other && { other: play(score.other.notes, parts, pauses, grid, (at) => keyAtTick(score, at).scale) }),
    clicks,
    cuts: parts.map(({ from, to, at }) => ({ from, to, at })),
    duration: length,
    writtenAt: (seconds) => {
      const part = parts.findLast((p) => p.at <= seconds) ?? parts[0];
      const position = tickAt(grid, part.from + seconds - part.at);
      // During a pause, stay on the note being held.
      return Math.min(position, part.end - 0.01);
    },
    timeOf: (position) => {
      const part = parts.find((p) => p.start <= position && position < p.end) ?? parts[0];
      return Math.max(0, part.at + secondsAt(grid, position) - part.from);
    },
  };
}

/** One line of notes as it sounds. */
function play(
  written: WrittenNote[],
  parts: Part[],
  pauses: Pause[],
  grid: BeatGrid,
  scaleAt: (position: number) => number[],
) {
  const notes: TimedNote[] = [];
  const sounding = withMarks(withGraces(soundingNotes(written)), scaleAt);
  /** How a sound is played, where that isn't the plain way. */
  const manner = ({ level = 1, levelEnd = level, accent, plucked }: Sound) => ({
    ...((level !== 1 || levelEnd !== 1) && { level, levelEnd }),
    ...(accent && { accent }),
    ...(plucked && { plucked }),
  });
  for (const [i, part] of parts.entries()) {
    // After a jump, the note before is another one, so grace notes there take their time from their own note.
    const isJump = parts[i - 1]?.end !== part.start;
    const time = (position: number) => part.at + secondsAt(grid, position) - part.from;
    for (const note of sounding) {
      const end = Math.min(endOf(note), part.end);
      if (end <= part.start || note.start >= part.end) continue;
      const held = end === part.end ? (pauses.find((p) => p.at === end)?.hold ?? 0) : 0;
      const until = time(end) + held;
      // The other violin held its note, and this one is longer.
      if (part.goesOn && note.start < part.start) {
        notes.at(-1)!.end = until;
        continue;
      }
      let from = Math.max(note.start, part.start);
      if (isJump && note.start === part.start && note.graces) {
        const each = Math.min(note.graces[0].length, note.length / 3 / note.graces.length);
        for (const grace of note.graces) {
          notes.push({
            start: time(from),
            end: time(from + each),
            midi: grace.midi,
            ...(grace.slurred && { slurred: true }),
            ...manner(grace),
          });
          from += each;
        }
      }
      // After a jump or a silence there is nothing to join to.
      const joins = note.slurred && notes.length > 0 && Math.abs(notes.at(-1)!.end - time(from)) < 0.001;
      notes.push({ start: time(from), end: until, midi: note.midi, ...(joins && { slurred: true }), ...manner(note) });
    }
  }
  return notes;
}

const whole = (grid: BeatGrid, duration: number): Part => ({
  from: 0,
  to: duration,
  at: 0,
  start: tickAt(grid, 0),
  end: Infinity,
});

/** In both violins, as they would drift apart otherwise. Two at one time are one, as long as the longer. */
function pausesOf(score: Score): Pause[] {
  const beside = score.other ? itemsOf(withViolin(score, score.other.violin)) : [];
  const pauses = new Map<number, Pause>();
  for (const item of [...itemsOf(score), ...beside]) {
    const hold = item.marks?.includes('hold') ? Math.min(LONGEST_HOLD, item.length) : 0;
    const silence = item.marks?.includes('break') ? BREAK : 0;
    const at = endOf(item);
    const now = pauses.get(at);
    if (hold || silence)
      pauses.set(at, { at, hold: Math.max(hold, now?.hold ?? 0), silence: Math.max(silence, now?.silence ?? 0) });
  }
  return [...pauses.values()].sort((a, b) => a.at - b.at);
}

/** Lays stretches of the recording end to end, cutting at every jump and pause. */
function arrange(score: Score, grid: BeatGrid, duration: number) {
  const beat = 60 / grid.bpm / TICKS_PER_QUARTER;
  const pauses = pausesOf(score).map((p) => ({ at: p.at, hold: p.hold * beat, silence: p.silence * beat }));
  const order = playOrder(score);
  const parts: Part[] = [];
  let length = 0;
  const add = (start: number, end: number, from: number, to: number, goesOn = false) => {
    if (to <= from) return;
    parts.push({ start, end, from, to, at: length, ...(goesOn && { goesOn }) });
    length += to - from;
  };

  // Anything before the first measure is still heard once.
  if (order[0] === 0) add(tickAt(grid, 0), 0, 0, Math.max(0, secondsAt(grid, 0)));
  for (let i = 0; i < order.length; ) {
    let last = i;
    while (order[last + 1] === order[last] + 1) last++;
    const end = barStart(score, order[last] + 1);
    let start = barStart(score, order[i]);
    let goesOn = false;
    for (const pause of [...pauses.filter((p) => p.at > start && p.at <= end), undefined]) {
      const stop = pause?.at ?? end;
      add(start, stop, Math.max(0, secondsAt(grid, start)), Math.min(duration, secondsAt(grid, stop)), goesOn);
      if (pause) length += pause.hold + pause.silence;
      start = stop;
      goesOn = pause?.silence === 0;
    }
    i = last + 1;
  }
  // The recording may ring on after the last measure.
  const finish = totalLength(score);
  if (order.at(-1) === score.measures - 1) add(finish, Infinity, secondsAt(grid, finish), duration);
  return { parts, pauses, length };
}

/** The clicks of each bar a part of the score covers, from that bar's time signature. */
function clicksIn(score: Score, part: Part) {
  const clicks: { position: number; strong: boolean }[] = [];
  const end = Math.min(part.end, totalLength(score));
  if (end <= part.start) return clicks;
  for (let measure = measureAt(score, Math.max(0, part.start)); measure <= measureAt(score, end - 1); measure++) {
    const meter = meterAt(score, measure);
    const start = barStart(score, measure);
    for (let position = start; position < start + barLength(meter); position += clickLength(meter))
      if (position >= part.start && position < end) clicks.push({ position, strong: position === start });
  }
  return clicks;
}

/** A 32nd, in ticks: the time a grace note takes from the note before it. An acciaccatura takes half. */
const GRACE = 120;

interface Sound {
  start: number;
  length: number;
  midi: number;
  /** Under a slur with the sound before. */
  slurred?: boolean;
  level?: number;
  levelEnd?: number;
  accent?: boolean;
  plucked?: boolean;
  /** What the marks on the note ask for, until withMarks has done it. */
  short?: boolean;
  breath?: boolean;
  trill?: boolean;
  /** A few quick notes at the start, counted in steps of the key from the note: 1 is the next one up. */
  figure?: number[];
  tremolo?: boolean;
  /** The grace notes just before this one, for when the music jumps straight to it. */
  graces?: Sound[];
}

/** Notes as they sound, with grace notes just before their note, taking their time from the note before. */
/** How loud each sign is, with medium loud as 1. */
const LEVELS: Record<Loudness, number> = { pp: 0.4, p: 0.55, mp: 0.75, mf: 1, f: 1.3, ff: 1.6 };
/** How far a sign for getting louder or softer goes, when no sign after it says how loud. */
const ONE_STEP = 1.3;

type Manner = Pick<
  Sound,
  'level' | 'levelEnd' | 'accent' | 'plucked' | 'short' | 'breath' | 'trill' | 'figure' | 'tremolo'
>;

/** The quick notes of each ornament before its note is held: up and back, down and back, or around it. */
const FIGURES = { 'short-trill': [0, 1], mordent: [0, -1], turn: [1, 0, -1] } as const;

/**
 * How each note is played, from the signs on it and before it: how loud, getting louder or softer, with an accent,
 * plucked, short, with a breath after it, or as a trill. Bow directions and fingers change nothing that is heard here.
 */
function mannerOf(notes: WrittenNote[]): Map<number, Manner> {
  const out = new Map<number, Manner>();
  let level = 1;
  let plucked = false;
  let changing: { from: number; until: number; start: number; target: number } | undefined;
  for (const note of notes) {
    const marks = note.marks ?? [];
    if (note.loudness) {
      level = LEVELS[note.loudness];
      changing = undefined;
    }
    if (marks.includes('pizz')) plucked = true;
    if (marks.includes('arco')) plucked = false;
    const kind =
      note.spans?.crescendo !== undefined
        ? 'crescendo'
        : note.spans?.diminuendo !== undefined
          ? 'diminuendo'
          : undefined;
    if (kind) {
      const lastStart = note.spans![kind]!;
      const last = notes.findLast((n) => n.start <= lastStart) ?? note;
      const next = notes.find((n) => n.start > lastStart)?.loudness;
      // It leads to the sign after it, when that one is in the same direction.
      const marked = next && LEVELS[next] > level === (kind === 'crescendo') ? LEVELS[next] : undefined;
      const step = kind === 'crescendo' ? Math.min(LEVELS.ff, level * ONE_STEP) : Math.max(LEVELS.pp, level / ONE_STEP);
      changing = { from: note.start, until: endOf(last), start: level, target: marked ?? step };
    }
    const at = (tick: number) => {
      if (!changing) return level;
      const { from, until, start, target } = changing;
      return start + (target - start) * Math.min(1, Math.max(0, (tick - from) / (until - from)));
    };
    out.set(note.start, {
      level: at(note.start),
      levelEnd: at(endOf(note)),
      ...(marks.includes('accent') && { accent: true }),
      ...(plucked && { plucked: true }),
      ...(marks.includes('staccato') && { short: true }),
      ...(marks.includes('breath') && { breath: true }),
      ...(marks.includes('trill') && { trill: true }),
      ...(marks.includes('tremolo') && { tremolo: true }),
      ...(marks.includes('short-trill') && { figure: [...FIGURES['short-trill']] }),
      ...(marks.includes('mordent') && { figure: [...FIGURES.mordent] }),
      ...(marks.includes('turn') && { figure: [...FIGURES.turn] }),
    });
    if (changing && endOf(note) >= changing.until) {
      level = changing.target;
      changing = undefined;
    }
  }
  return out;
}

/** The most sounds one trill or tremolo is played as: eight bars of four. After that, its last sound is held. */
const MOST_TURNS = 256;

/** Makes the sounds short, leaves a breath, and turns trills and other ornaments into their notes. */
function withMarks(sounds: Sound[], scaleAt: (position: number) => number[]): Sound[] {
  return sounds.flatMap((sound) => {
    // The next note of the key above or below, in the key of the movement the note is in.
    const scale = scaleAt(sound.start);
    const up = (midi: number) => midi + (scale.includes((midi + 1) % 12) ? 1 : 2);
    const down = (midi: number) => midi - (scale.includes((((midi - 1) % 12) + 12) % 12) ? 1 : 2);
    const stepped = (midi: number, steps: number) => (steps > 0 ? up(midi) : steps < 0 ? down(midi) : midi);
    const { short, breath, trill, figure, tremolo, ...plain } = sound;
    if (short) plain.length = Math.max(GRACE / 2, plain.length / 2);
    else if (breath) plain.length -= Math.min(SIXTEENTH, plain.length / 4);
    const { graces: _graces, ...rest } = plain;
    const end = plain.start + plain.length;
    /** Quick sounds from the start of the note, each a 32nd, and the last one to the end of it. */
    const quick = (pitches: number[], joined: boolean) =>
      pitches.map((midi, i) => {
        const start = plain.start + i * GRACE;
        return {
          ...(i === 0
            ? plain
            : { ...rest, accent: undefined, ...(joined ? { slurred: true } : { slurred: undefined }) }),
          start,
          length: i === pitches.length - 1 ? end - start : GRACE,
          midi,
        };
      });
    // A note from a file can be tied on for a very long time, so an ornament is only so many sounds.
    const turns = Math.min(MOST_TURNS, Math.floor(plain.length / GRACE));
    if (plain.plucked) return [plain];
    // The note again and again, each with a bow of its own.
    if (tremolo && turns >= 2) return quick(Array(turns).fill(plain.midi), false);
    // Between the note and the next one up in the key, ending on the note.
    if (trill && turns >= 4)
      return quick(
        Array.from({ length: turns % 2 ? turns : turns - 1 }, (_, i) => (i % 2 ? up(plain.midi) : plain.midi)),
        true,
      );
    // A few quick notes, and then the note for the time that is left: at least as long as they took.
    if (figure && turns >= figure.length * 2)
      return quick([...figure.map((steps) => stepped(plain.midi, steps)), plain.midi], true);
    return [plain];
  });
}

function withGraces(notes: WrittenNote[]): Sound[] {
  const out: Sound[] = [];
  const manners = mannerOf(notes);
  // The start of the last note under the slur that is open, if any.
  let slurUntil = -1;
  for (const note of notes) {
    const underSlur = note.start <= slurUntil;
    slurUntil = Math.max(slurUntil, note.spans?.slur ?? -1);
    // A slur from a grace note covers the grace notes after it, and the note they lead into.
    const graceSlur = (note.graces ?? []).findIndex(({ slur }) => slur);
    const graces = note.graces ?? [];
    let { start, length } = note;
    let leading: Sound[] | undefined;
    if (graces.length) {
      const before = out.at(-1);
      const touching = before && endOf(before) === note.start;
      const each = graces[0].slash ? GRACE / 2 : GRACE;
      const silence = note.start - (before ? endOf(before) : 0);
      // From the note before, or the silence before; with neither, as at the start, from the note itself.
      const fromNote = !touching && silence <= 0;
      const room = touching ? before.length / 3 : fromNote ? note.length / 3 : silence;
      const graceLength = Math.min(each, room / graces.length);
      const from = fromNote ? note.start : note.start - graceLength * graces.length;
      if (touching) before.length = from - before.start;
      const { level, plucked } = manners.get(note.start) ?? {};
      const sounds = graces.map(({ midi }, i) => ({
        start: from + i * graceLength,
        length: graceLength,
        midi,
        ...(level !== undefined && { level }),
        ...(plucked && { plucked }),
        ...(((underSlur && touching) || (graceSlur >= 0 && i > graceSlur)) && { slurred: true }),
      }));
      out.push(...sounds);
      if (!fromNote) leading = sounds;
      if (fromNote) {
        start += graceLength * graces.length;
        length -= graceLength * graces.length;
      }
    }
    out.push({
      start,
      length,
      midi: note.midi,
      ...manners.get(note.start),
      ...((underSlur || graceSlur >= 0) && { slurred: true }),
      ...(leading && { graces: leading }),
    });
  }
  return out;
}

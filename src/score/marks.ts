import { forViolin, isOf, type OfViolin } from './violins.ts';

/** A place on the drawn music, in pixels. */
export interface Spot {
  x: number;
  y: number;
}

export type PencilColour = 'red' | 'blue';

/**
 * A point of a mark over the notes: a place in time in ticks, a height in staff line gaps from the top line, and gaps
 * to the right of that place, for what is before the first note of a line of music or after the last.
 */
export type TimedPoint = [at: number, height: number, right: number];
/** Gaps to the right of the note a mark belongs to, and down from the top line of the staff. */
export type Offset = [right: number, down: number];

/** Something written with the pencil. */
export type PencilMark = { id: number; colour: PencilColour } & OfViolin &
  (
    | /** Stretches with the notes it is over, such as a circle. */ { kind: 'over'; lines: TimedPoint[][] }
    /** Keeps its shape beside one note, such as writing below the staff. */
    | { kind: 'beside'; at: number; lines: Offset[][] }
    /** Typed. `by` is where the words begin, at the height of their middle. */
    | { kind: 'words'; at: number; by: Offset; text: string }
  );

/** One line of music as it was drawn, in pixels. */
export interface StaffRow extends OfViolin {
  /** In ticks. */
  start: number;
  end: number;
  left: number;
  right: number;
  /** The top line of the staff, and the distance between lines. */
  top: number;
  gap: number;
  /** Notes and rests in order. `y` is the middle of what was drawn. */
  notes: { start: number; x: number; y: number }[];
}

/** A mark as it is drawn. Over two lines of music, it has parts in both. */
export interface DrawnMark {
  lines: Spot[][];
  words?: { x: number; y: number; size: number; text: string };
  /** How wide the pencil is. */
  width: number;
}

/** In staff line gaps. */
const PENCIL = 0.24;
const LETTERS = 2.4;
/** About how wide a letter is, for its size. */
const LETTER = 0.5;
const STAFF = 4;
/** How much of the staff a mark covers before it counts as over the notes. */
const OVERLAP = 0.5;
/** How far a line can be from the points that are left out of it. */
const SMOOTH = 0.06;

const round = (n: number) => Math.round(n * 100) / 100;

/** The line of music that is closest to a height. */
export function rowNear(rows: StaffRow[], y: number): StaffRow | undefined {
  const away = ({ top, gap }: StaffRow) => Math.max(top - y, y - top - STAFF * gap, 0);
  return rows.reduce<StaffRow | undefined>((best, row) => (best && away(best) <= away(row) ? best : row), undefined);
}

const rowOf = (rows: StaffRow[], at: number) => rows.find((row) => row.start <= at && at < row.end);

/** Places in time that were drawn, and the two ends of the line of music if it has no notes. */
const placesIn = ({ notes, start, left }: StaffRow) => (notes.length ? notes : [{ start, x: left, y: 0 }]);

function timeAt(row: StaffRow, x: number): [at: number, right: number] {
  const places = placesIn(row);
  const next = places.findIndex((place) => place.x > x);
  if (next === 0) return [places[0].start, round((x - places[0].x) / row.gap)];
  const from = places.at(next < 0 ? -1 : next - 1)!;
  if (next < 0) return [from.start, round((x - from.x) / row.gap)];
  const to = places[next];
  return [Math.round(from.start + ((x - from.x) / (to.x - from.x)) * (to.start - from.start)), 0];
}

function xOf(row: StaffRow, at: number) {
  const places = placesIn(row);
  const next = places.findIndex((place) => place.start > at);
  if (next === 0) return places[0].x;
  const from = places.at(next < 0 ? -1 : next - 1)!;
  const to = next < 0 ? { start: row.end, x: row.right } : places[next];
  return from.x + ((at - from.start) / (to.start - from.start)) * (to.x - from.x);
}

const boundsOf = (points: Spot[]) => ({
  left: Math.min(...points.map((p) => p.x)),
  right: Math.max(...points.map((p) => p.x)),
  top: Math.min(...points.map((p) => p.y)),
  bottom: Math.max(...points.map((p) => p.y)),
});

const nearest = (row: StaffRow, x: number) =>
  placesIn(row).reduce((best, place) => (Math.abs(place.x - x) < Math.abs(best.x - x) ? place : best));

/** Leaves out points that hardly change a line, as a mouse gives hundreds. */
function simplify(points: Spot[], most: number): Spot[] {
  if (points.length < 3) return points;
  const [first, last] = [points[0], points.at(-1)!];
  let furthest = 0;
  let by = 0;
  points.forEach((point, i) => {
    const away = distanceTo(point, first, last);
    if (away > by) [furthest, by] = [i, away];
  });
  if (by <= most) return [first, last];
  return [...simplify(points.slice(0, furthest + 1), most), ...simplify(points.slice(furthest), most).slice(1)];
}

/** From a point to the line between two others. */
function distanceTo(point: Spot, from: Spot, to: Spot) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const along = ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1);
  const share = Math.max(0, Math.min(1, along));
  return Math.hypot(point.x - from.x - share * dx, point.y - from.y - share * dy);
}

/** A mark belongs to the violin it is written on. */
const markOn = ({ violin }: StaffRow, mark: PencilMark) => forViolin(mark, violin ?? 1);

/** Attaches drawn lines to the music. It has no number until it is kept. */
export function markFrom(drawn: Spot[][], rows: StaffRow[], colour: PencilColour): PencilMark | undefined {
  const bounds = boundsOf(drawn.flat());
  const row = rowNear(rows, (bounds.top + bounds.bottom) / 2);
  if (!row) return undefined;
  const lines = drawn.map((line) => simplify(line, SMOOTH * row.gap));
  const down = (y: number) => round((y - row.top) / row.gap);
  const across = row.notes.filter(({ x }) => x >= bounds.left && x <= bounds.right);
  const around = across.filter(({ y }) => y >= bounds.top && y <= bounds.bottom);
  const overlap = Math.min(STAFF, down(bounds.bottom)) - Math.max(0, down(bounds.top));
  if (across.length > 1 && (overlap >= OVERLAP || around.length > 1)) {
    const timed = ({ x, y }: Spot): TimedPoint => {
      const [at, right] = timeAt(row, x);
      return [at, down(y), right];
    };
    return markOn(row, { id: 0, colour, kind: 'over', lines: lines.map((line) => line.map(timed)) });
  }
  const note = across.length === 1 ? across[0] : nearest(row, bounds.left);
  const offset = ({ x, y }: Spot): Offset => [round((x - note.x) / row.gap), down(y)];
  return markOn(row, { id: 0, colour, kind: 'beside', at: note.start, lines: lines.map((line) => line.map(offset)) });
}

/** Marks after measures came or went. Those that moved are new, and those with nothing left go. */
export function moveMarks(marks: PencilMark[], moved: (at: number) => number | undefined): PencilMark[] {
  return marks.flatMap((mark): PencilMark[] => {
    if (mark.kind !== 'over') {
      const at = moved(mark.at);
      if (at === undefined) return [];
      return [at === mark.at ? mark : { ...mark, id: 0, at }];
    }
    const lines = mark.lines
      .map((line) =>
        line.flatMap(([at, ...rest]): TimedPoint[] => {
          const next = moved(at);
          return next === undefined ? [] : [[next, ...rest]];
        }),
      )
      .filter((line) => line.length > 0);
    if (!lines.length) return [];
    return [JSON.stringify(lines) === JSON.stringify(mark.lines) ? mark : { ...mark, id: 0, lines }];
  });
}

/** Attaches words to the note nearest to where they begin. */
export function wordsAt(spot: Spot, text: string, rows: StaffRow[], colour: PencilColour): PencilMark | undefined {
  const row = rowNear(rows, spot.y);
  if (!row) return undefined;
  const note = nearest(row, spot.x);
  const by: Offset = [round((spot.x - note.x) / row.gap), round((spot.y - row.top) / row.gap)];
  return markOn(row, { id: 0, colour, kind: 'words', at: note.start, by, text });
}

/** Where words go for a note that was chosen with the keyboard: below the staff and the names of the strings. */
export const belowNote = (row: StaffRow, at: number): Spot => ({ x: xOf(row, at), y: row.top + 8.5 * row.gap });

/** The size of words beside a line of music. */
export const wordSize = ({ gap }: StaffRow) => LETTERS * gap;

/** Where a mark is in the music as it is drawn now, at most `edge` pixels from the left. */
export function drawMark(mark: PencilMark, staves: StaffRow[], edge: number): DrawnMark | undefined {
  const rows = staves.filter(isOf(mark.violin ?? 1));
  if (mark.kind === 'over') return drawOver(mark.lines, rows);
  const row = rowOf(rows, mark.at);
  if (!row) return undefined;
  const { top, gap } = row;
  const from = xOf(row, mark.at);
  const spot = ([right, down]: Offset): Spot => ({ x: from + right * gap, y: top + down * gap });
  const width = PENCIL * gap;
  /** Back inside the page, from whichever side it is over. */
  const inside = (left: number, right: number) => Math.max(-left, Math.min(0, edge - right));
  if (mark.kind === 'words') {
    const { x, y } = spot(mark.by);
    const size = wordSize(row);
    const by = inside(x, x + wordsWidth(mark.text, size));
    return { lines: [], words: { x: x + by, y, size, text: mark.text }, width };
  }
  const lines = mark.lines.map((line) => line.map(spot));
  const { left, right } = boundsOf(lines.flat());
  const by = inside(left, right);
  return { lines: lines.map((line) => line.map(({ x, y }) => ({ x: x + by, y }))), width };
}

function drawOver(lines: TimedPoint[][], rows: StaffRow[]): DrawnMark | undefined {
  const parts: Spot[][] = [];
  let gap = 0;
  for (const line of lines) {
    let before: StaffRow | undefined;
    for (const [at, height, right] of line) {
      const row = rowOf(rows, at);
      if (row) {
        gap = row.gap;
        const spot = { x: xOf(row, at) + right * gap, y: row.top + height * gap };
        // Cut where the next line of music begins, as a slur is.
        if (row === before) parts.at(-1)!.push(spot);
        else parts.push([spot]);
      }
      before = row;
    }
  }
  return parts.length ? { lines: parts, width: PENCIL * gap } : undefined;
}

const wordsWidth = (text: string, size: number) => [...text].length * LETTER * size;

/** Whether a point is on a mark, or close to it. */
export function touches({ lines, words }: DrawnMark, spot: Spot, reach: number) {
  if (words) {
    const { x, y, size, text } = words;
    const isAcross = spot.x >= x - reach && spot.x <= x + wordsWidth(text, size) + reach;
    return isAcross && Math.abs(spot.y - y) <= size / 2 + reach;
  }
  return lines.some((line) => line.some((to, i) => distanceTo(spot, line[Math.max(0, i - 1)], to) <= reach));
}

/** In staff line gaps: how close a line is to the last one to belong to the same mark, such as the letters of a word. */
const SAME_MARK = 5;

export function isBeside(drawn: Spot[][], line: Spot[], { gap }: StaffRow) {
  const [a, b] = [boundsOf(drawn.flat()), boundsOf(line)];
  const reach = SAME_MARK * gap;
  const isClose = (from: number, to: number, start: number, end: number) => start <= to + reach && end >= from - reach;
  return isClose(a.left, a.right, b.left, b.right) && isClose(a.top, a.bottom, b.top, b.bottom);
}

/** A smooth line through points, for an SVG path. One point is a dot. */
export function pathOf(line: Spot[]) {
  const at = ({ x, y }: Spot) => `${round(x)} ${round(y)}`;
  const [first, ...rest] = line;
  if (!rest.length) return `M${at(first)}h0.01`;
  const middles = rest.slice(0, -1).map((point, i) => {
    const next = rest[i + 1];
    return `Q${at(point)} ${at({ x: (point.x + next.x) / 2, y: (point.y + next.y) / 2 })}`;
  });
  return `M${at(first)}${middles.join('')}L${at(rest.at(-1)!)}`;
}

import { describe, expect, test } from 'vitest';
import {
  drawMark,
  isBeside,
  markFrom,
  moveMarks,
  type PencilMark,
  pathOf,
  rowNear,
  type Spot,
  type StaffRow,
  touches,
  wordsAt,
} from './marks.ts';

const Q = 960;
/** Lines of music with crotchets `apart` pixels from each other, `each` notes on every line. */
const music = ({ each = 8, apart = 50, gap = 10, notes = 16 } = {}): StaffRow[] =>
  Array.from({ length: Math.ceil(notes / each) }, (_, r) => ({
    start: r * each * Q,
    end: (r + 1) * each * Q,
    left: 0,
    right: each * apart + 50,
    top: 100 + r * 200,
    gap,
    notes: Array.from({ length: each }, (_, i) => ({ start: (r * each + i) * Q, x: 50 + i * apart, y: 120 + r * 200 })),
  }));
const WIDE = music();
const ring = (left: number, right: number, top: number, bottom: number): Spot[] => [
  { x: left, y: (top + bottom) / 2 },
  { x: (left + right) / 2, y: top },
  { x: right, y: (top + bottom) / 2 },
  { x: (left + right) / 2, y: bottom },
  { x: left, y: (top + bottom) / 2 },
];
const xs = (lines: Spot[][]) => lines.flat().map((p) => Math.round(p.x));
const edges = (lines: Spot[][]) => [Math.min(...xs(lines)), Math.max(...xs(lines))];

describe('over the notes', () => {
  // Around the notes at 100, 150 and 200.
  const circle = markFrom([ring(85, 215, 90, 150)], WIDE, 'red')!;

  test('comes back exactly where it was drawn', () => {
    expect(circle).toMatchObject({ kind: 'over', colour: 'red' });
    const [line] = drawMark(circle, WIDE, 500)!.lines;
    ring(85, 215, 90, 150).forEach((point, i) => {
      expect(line[i].x).toBeCloseTo(point.x, 0);
      expect(line[i].y).toBeCloseTo(point.y, 0);
    });
  });

  test('stretches with the notes', () => {
    const [left, right] = edges(drawMark(circle, music({ apart: 100 }), 900)!.lines);
    // Those notes are now at 150, 250 and 350.
    expect([left, right]).toEqual([120, 380]);
  });

  test('grows with the music', () => {
    const big = drawMark(circle, music({ gap: 20 }), 900)!;
    expect(Math.max(...big.lines.flat().map((p) => p.y))).toBe(200);
    expect(big.width).toBe(2 * drawMark(circle, WIDE, 900)!.width);
  });

  test('is cut where the notes go on to another line of music', () => {
    const rows = music({ each: 3 });
    const { lines } = drawMark(circle, rows, 900)!;
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(new Set(line.map(({ y }) => rowNear(rows, y)!.start)).size).toBe(1);
  });

  test('keeps what is before the first note and after the last', () => {
    const wide = markFrom([ring(20, 440, 90, 150)], WIDE, 'blue')!;
    expect(edges(drawMark(wide, WIDE, 500)!.lines)).toEqual([20, 440]);
  });

  test('includes notes below the staff', () => {
    const low = WIDE.map((row) => ({ ...row, notes: row.notes.map((n) => ({ ...n, y: row.top + 60 })) }));
    expect(markFrom([ring(85, 215, 145, 175)], low, 'red')!.kind).toBe('over');
    expect(markFrom([ring(85, 215, 145, 175)], WIDE, 'red')!.kind).toBe('beside');
  });
});

describe('beside the notes', () => {
  const below = markFrom([ring(100, 220, 160, 180)], WIDE, 'blue')!;

  test('keeps its shape beside the note where it begins', () => {
    expect(below).toMatchObject({ kind: 'beside', at: Q });
    expect(edges(drawMark(below, music({ apart: 100 }), 900)!.lines)).toEqual([150, 270]);
  });

  test('keeps the shape of a ring around one note', () => {
    const one = markFrom([ring(130, 170, 90, 150)], WIDE, 'red')!;
    expect(one).toMatchObject({ kind: 'beside', at: 2 * Q });
    expect(edges(drawMark(one, music({ apart: 100 }), 900)!.lines)).toEqual([230, 270]);
  });

  test('stays on the page', () => {
    expect(edges(drawMark(below, WIDE, 200)!.lines)).toEqual([80, 200]);
    // Wider than the page: the beginning is what can be read.
    expect(edges(drawMark(below, WIDE, 50)!.lines)[0]).toBe(0);
  });

  test('goes to the line of music with its note', () => {
    const { lines } = drawMark(below, music({ each: 1 }), 900)!;
    expect(lines[0][0].y).toBeCloseTo(370, 0);
  });

  test('is left out where that part of the music is not shown', () => {
    expect(drawMark(below, WIDE.slice(1), 900)).toBeUndefined();
    expect(drawMark(markFrom([ring(85, 215, 90, 150)], WIDE, 'red')!, WIDE.slice(1), 900)).toBeUndefined();
  });
});

test('puts words beside the nearest note, as large as the music', () => {
  const words = wordsAt({ x: 110, y: 370 }, 'light bow', WIDE, 'red')!;
  expect(words).toEqual({ id: 0, colour: 'red', kind: 'words', at: 9 * Q, by: [1, 7], text: 'light bow' });
  expect(drawMark(words, WIDE, 900)!.words).toEqual({ x: 110, y: 370, size: 24, text: 'light bow' });
});

test('has nothing to attach to without music', () => {
  expect(markFrom([ring(0, 10, 0, 10)], [], 'red')).toBeUndefined();
  expect(wordsAt({ x: 0, y: 0 }, 'a', [], 'red')).toBeUndefined();
});

test('finds marks that are close to a point', () => {
  const line = drawMark(
    markFrom(
      [
        [
          { x: 60, y: 160 },
          { x: 160, y: 160 },
        ],
      ],
      WIDE,
      'red',
    )!,
    WIDE,
    900,
  )!;
  expect(touches(line, { x: 110, y: 165 }, 8)).toBe(true);
  expect(touches(line, { x: 110, y: 175 }, 8)).toBe(false);
  const words = drawMark(wordsAt({ x: 100, y: 170 }, 'soft', WIDE, 'red')!, WIDE, 900)!;
  expect(touches(words, { x: 130, y: 175 }, 8)).toBe(true);
  expect(touches(words, { x: 260, y: 175 }, 8)).toBe(false);
});

test('takes lines for one mark only when they are close', () => {
  const letter = [ring(100, 110, 160, 170)];
  expect(isBeside(letter, ring(125, 135, 160, 170), WIDE[0])).toBe(true);
  expect(isBeside(letter, ring(300, 310, 160, 170), WIDE[0])).toBe(false);
  expect(isBeside(letter, ring(100, 110, 330, 340), WIDE[0])).toBe(false);
});

test('leaves out points that change nothing', () => {
  const straight = Array.from({ length: 200 }, (_, i) => ({ x: 100 + i / 10, y: 170 }));
  const mark = markFrom([straight], WIDE, 'red')!;
  expect(mark.kind === 'beside' && mark.lines[0]).toHaveLength(2);
});

test('writes paths, also for a dot', () => {
  expect(pathOf([{ x: 1, y: 2 }])).toBe('M1 2h0.01');
  expect(
    pathOf([
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 10 },
    ]),
  ).toBe('M0 0Q10 0 15 5L20 10');
});

test('moves marks with their measures, and lets go of those without one', () => {
  const marks: PencilMark[] = [
    { id: 1, colour: 'red', kind: 'words', at: 0, by: [0, 7], text: 'a' },
    { id: 2, colour: 'red', kind: 'beside', at: 9 * Q, lines: [[[0, 7]]] },
    {
      id: 3,
      colour: 'red',
      kind: 'over',
      lines: [
        [
          [3 * Q, 1, 0],
          [5 * Q, 1, 0],
          [9 * Q, 1, 0],
        ],
      ],
    },
    { id: 4, colour: 'red', kind: 'words', at: 5 * Q, by: [0, 7], text: 'b' },
    { id: 5, colour: 'red', kind: 'over', lines: [[[5 * Q, 1, 0]]] },
  ];
  // Without the second measure.
  const moved = moveMarks(marks, (at) => (at < 4 * Q ? at : at < 8 * Q ? undefined : at - 4 * Q));
  expect(moved).toEqual([
    marks[0],
    { ...marks[1], id: 0, at: 5 * Q },
    {
      ...marks[2],
      id: 0,
      lines: [
        [
          [3 * Q, 1, 0],
          [5 * Q, 1, 0],
        ],
      ],
    },
  ]);
});

test('belongs to the violin it is written on, and is only drawn on that staff', () => {
  const second = WIDE.map((row) => ({ ...row, top: row.top + 100, violin: 2 as const }));
  const both = WIDE.flatMap((row, i) => [row, second[i]]);
  const words = wordsAt({ x: 100, y: 220 }, 'soft', both, 'red')!;
  expect(words).toMatchObject({ violin: 2, at: Q });
  expect(drawMark(words, both, 500)!.words).toMatchObject({ y: 220 });
  expect(drawMark(words, WIDE, 500)).toBeUndefined();
  expect(wordsAt({ x: 100, y: 120 }, 'soft', both, 'red')).not.toHaveProperty('violin');
  expect(markFrom([ring(85, 215, 190, 250)], both, 'red')).toMatchObject({ kind: 'over', violin: 2 });
});

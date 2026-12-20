import { describe, expect, test, vi } from 'vitest';
import { phrasesOf, type Word, wordsOnPages } from './recognise.ts';
import type { PageLayout, Strip } from './types.ts';

const word = (text: string, left: number, top = 10, width = 60, height = 20, confidence = 90): Word => ({
  text,
  left,
  top,
  width,
  height,
  confidence,
});

describe('phrasesOf', () => {
  test('joins words close together on a row, and keeps words far apart separate', () => {
    const words = [
      word('Violin', 20),
      word('Henri', 1300),
      word('Eccles', 1370),
      word('(1670-1742)', 1440, 10, 120),
      word('Allegro', 20, 100),
      word('moderato', 90, 102),
    ];
    expect(phrasesOf(words).map(({ text }) => text)).toEqual([
      'Violin',
      'Henri Eccles (1670-1742)',
      'Allegro moderato',
    ]);
    const [, composer] = phrasesOf(words);
    expect(composer).toMatchObject({ left: 1300, top: 10, width: 260, height: 20 });
  });

  test('keeps the words of a row in reading order when some sit a little higher', () => {
    const words = [word('Henri', 1300, 12), word('Eccles', 1370, 9), word('Sonata', 600, 200)];
    expect(phrasesOf(words).map(({ text }) => text)).toEqual(['Henri Eccles', 'Sonata']);
  });

  test('leaves out words read with little confidence, which are mostly notes taken for letters', () => {
    expect(phrasesOf([word('Grave', 20), word('Yy', 400, 10, 30, 20, 30)]).map(({ text }) => text)).toEqual(['Grave']);
  });
});

const strip = (measure: number, top: number, bottom: number): Strip => ({
  measure,
  top,
  bottom,
  width: 1000,
  height: 100,
  data: new Uint8ClampedArray(4),
});
const page = (strips?: Strip[], text: PageLayout['text'] = []): PageLayout => ({
  file: 1,
  page: 1,
  lines: [{ measure: 0, top: 0.2, bottom: 0.25, left: 0.1, right: 0.9 }],
  text,
  ...(strips && { strips }),
});

describe('wordsOnPages', () => {
  test('puts the words of each strip on its page, as shares of the page, and lets go of the pictures', async () => {
    const read = vi.fn(async () => [[word('Sonata', 400, 20, 200, 40)], [word('Courante', 100, 50, 150, 30)]]);
    const [first, second] = await wordsOnPages(
      [page([strip(0, 0, 0.2)]), page([strip(16, 0.4, 0.5)])],
      read,
      new AbortController().signal,
    );
    expect(read).toHaveBeenCalledTimes(1);
    expect(first.strips).toBeUndefined();
    expect(first.recognised).toBe(true);
    const [sonata] = first.text;
    expect(sonata.text).toBe('Sonata');
    expect(sonata.left).toBeCloseTo(0.4);
    expect(sonata.top).toBeCloseTo(0.04);
    expect(sonata.width).toBeCloseTo(0.2);
    expect(sonata.height).toBeCloseTo(0.08);
    expect(second.text[0].top).toBeCloseTo(0.45);
  });

  test('reads nothing when no page has strips', async () => {
    const read = vi.fn();
    const layout = [page(undefined, [{ text: 'Sonata', left: 0.4, top: 0.05, width: 0.2, height: 0.03 }])];
    expect(await wordsOnPages(layout, read, new AbortController().signal)).toEqual(layout);
    expect(read).not.toHaveBeenCalled();
  });

  test('carries on without words when text recognition fails, as the music is read already', async () => {
    const [only] = await wordsOnPages(
      [page([strip(0, 0, 0.2)])],
      async () => {
        throw new Error('No connection');
      },
      new AbortController().signal,
    );
    expect(only.text).toEqual([]);
    expect(only.strips).toBeUndefined();
  });

  test('stops when the reading is stopped', async () => {
    const controller = new AbortController();
    const read = async () => {
      controller.abort(new DOMException('Stopped', 'AbortError'));
      throw new Error('Ended');
    };
    await expect(wordsOnPages([page([strip(0, 0, 0.2)])], read, controller.signal)).rejects.toThrow('Stopped');
  });
});

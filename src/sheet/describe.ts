import { EngineError } from '../engine/types.ts';
import { readMusicXml } from '../score/readMusicXml.ts';
import { readSheet } from '../score/readScore.ts';
import type { Movement } from '../score/types.ts';
import { browserXml, type XmlParser } from '../score/xml.ts';
import type { PageLayout } from './types.ts';

/** What is known about a piece of sheet music besides its notes. */
export interface SheetFacts {
  title?: string;
  composer?: string;
  /** Empty for a piece in one movement. */
  movements: Movement[];
}

/**
 * The title, the composer and the movements of music read from pages. `layout` is where the music and the words were
 * on those pages. Fails as reading the file does (`no-music`, `too-long`, `unreadable`), and with `unreadable` when the
 * violin part is not one a song could keep.
 */
export function describeSheet(
  musicXml: string,
  layout: PageLayout[] | undefined,
  parser: XmlParser = browserXml(),
): SheetFacts {
  const bytes = new TextEncoder().encode(musicXml);
  const music = readMusicXml(bytes.buffer as ArrayBuffer, 'read.musicxml', layout, parser);
  try {
    readSheet(JSON.parse(JSON.stringify(music.score)));
  } catch (error) {
    throw new EngineError('unreadable', String(error));
  }
  return {
    ...(music.title && { title: music.title }),
    ...(music.composer && { composer: music.composer }),
    movements: music.score.movements ?? [],
  };
}

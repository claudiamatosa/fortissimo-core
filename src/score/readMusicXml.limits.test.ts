import { strToU8, zipSync } from 'fflate';
import { expect, test } from 'vitest';
import { readMusicXml } from './readMusicXml.ts';

const bytes = (data: Uint8Array) =>
  data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer;
const note = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>4</duration></note>';
const score = (inside: string) =>
  `<score-partwise><part-list><score-part id="P1"><part-name>Violin</part-name></score-part></part-list><part id="P1">` +
  `<measure number="1"><attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time></attributes>${inside}</measure></part></score-partwise>`;

/** Changes the size that an archive claims for its file, in both places where it is written. */
function claimSize(zip: Uint8Array, size: number) {
  const view = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  for (let at = 0; at < zip.length - 4; at++) {
    if (view.getUint32(at, true) === 0x04034b50) view.setUint32(at + 22, size, true);
    if (view.getUint32(at, true) === 0x02014b50) view.setUint32(at + 24, size, true);
  }
  return zip;
}

test('refuses an archive whose file is larger than it claims', () => {
  // 60 MB of spaces compress to a few kilobytes, and the archive says they are 100 bytes.
  const large = score(note).replace('<part id', `${' '.repeat(60_000_000)}<part id`);
  const zip = claimSize(zipSync({ 'score.xml': strToU8(large) }, { level: 9 }), 100);
  expect(zip.length).toBeLessThan(1_000_000);
  expect(() => readMusicXml(bytes(zip), 'bomb.mxl')).toThrow(expect.objectContaining({ reason: 'unreadable' }));
});

test('refuses more grace notes than a piece could have', () => {
  // Grace notes take no time, so without a limit of their own a file could hold hundreds of thousands of them.
  const grace =
    '<note><grace/><pitch><step>D</step><octave>5</octave></pitch><notations><slur type="start" number="1"/></notations></note>';
  const file = (count: number) => bytes(strToU8(score(grace.repeat(count) + note)));
  expect(() => readMusicXml(file(20_001), 'graces.musicxml')).toThrow(
    expect.objectContaining({ reason: 'unreadable', message: 'too many notes' }),
  );
  expect(readMusicXml(file(200), 'graces.musicxml').score.notes).toHaveLength(1);
  // The XML parser of the tests takes seconds for 20,000 notes on a busy computer.
}, 60_000);

test('counts how long music lasts by where speeds are, not by the order they are written in', () => {
  const whole = '<note><pitch><step>C</step><octave>5</octave></pitch><duration>128</duration></note>';
  const back = (duration: number) => `<backup><duration>${duration}</duration></backup>`;
  // The slow last quarter of the first measure is written before the speed near the start.
  const first = `<sound tempo="400"/>${whole}${back(1)}<sound tempo="20"/>${back(126)}<sound tempo="390"/>${back(1)}${whole}`;
  const next = `<measure number="2"><sound tempo="390"/>${whole}</measure>`;
  // 40 measures of 128 quarters at 390 a minute are more than ten minutes.
  const xml = score(first)
    .replace('<beats>4</beats><beat-type>4<', '<beats>32</beats><beat-type>1<')
    .replace('</part>', `${next.repeat(39)}</part>`);
  expect(() => readMusicXml(bytes(strToU8(xml)), 'long.musicxml')).toThrow(
    expect.objectContaining({ reason: 'too-long' }),
  );
});

test('gives the changes of speed in order', () => {
  const back = '<backup><duration>2</duration></backup>';
  const xml = score(
    `<sound tempo="60"/>${note}<backup><duration>1</duration></backup><sound tempo="120"/>${back}<sound tempo="90"/>`,
  );
  expect(readMusicXml(bytes(strToU8(xml)), 'back.musicxml').tempos).toEqual([
    { at: 960, bpm: 90 },
    { at: 3 * 960, bpm: 120 },
  ]);
});

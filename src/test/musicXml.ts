import { readFileSync } from 'node:fs';
import { zipSync } from 'fflate';

/** Builds short MusicXML scores for tests. Each measure is written as it would appear in the file. */
export function musicXml({
  parts,
  title = 'Test',
}: {
  parts: { name: string; measures: string[]; attributes?: string }[];
  title?: string;
}) {
  const list = parts.map((p, i) => `<score-part id="P${i + 1}"><part-name>${p.name}</part-name></score-part>`).join('');
  const body = parts
    .map(
      (p, i) =>
        `<part id="P${i + 1}">${p.measures
          .map((m, j) => `<measure number="${j + 1}">${j === 0 ? (p.attributes ?? ATTRIBUTES) : ''}${m}</measure>`)
          .join('')}</part>`,
    )
    .join('');
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>${title}</work-title></work><part-list>${list}</part-list>${body}</score-partwise>`;
}

/** Four quarters to a bar, one division to a quarter, in C. */
export const ATTRIBUTES =
  '<attributes><divisions>1</divisions><key><fifths>0</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>';

/** A note: `pitch` like "C5" or "F#4", `extra` for anything inside <note> after the type. */
export function note(pitch: string | null, duration: number, extra = '', { chord = false, voice = 1, staff = 0 } = {}) {
  const body = pitch === null ? '<rest/>' : pitchXml(pitch);
  return `<note>${chord ? '<chord/>' : ''}${body}<duration>${duration}</duration><voice>${voice}</voice>${staff ? `<staff>${staff}</staff>` : ''}${extra}</note>`;
}

function pitchXml(pitch: string) {
  const [, step, accidental, octave] = pitch.match(/^([A-G])([#b]?)(\d)$/)!;
  const alter = accidental === '#' ? '<alter>1</alter>' : accidental === 'b' ? '<alter>-1</alter>' : '';
  return `<pitch><step>${step}</step>${alter}<octave>${octave}</octave></pitch>`;
}

export const bytes = (text: string) => new TextEncoder().encode(text).buffer as ArrayBuffer;

/** A compressed .mxl file holding `score` under the given path. */
export function mxl(score: string, path = 'score.musicxml') {
  const container = `<?xml version="1.0"?><container><rootfiles><rootfile full-path="${path}"/></rootfiles></container>`;
  const zip = zipSync({
    'META-INF/container.xml': new TextEncoder().encode(container),
    [path]: new TextEncoder().encode(score),
  });
  return zip.buffer as ArrayBuffer;
}

/** "Ode to Joy" for violin and piano, 16 bars in D major at 96 beats a minute. */
export const odeToJoy = (violinOnly = false) =>
  bytes(readFileSync(`src/test/fixtures/ode-to-joy${violinOnly ? '-violin' : ''}.musicxml`, 'utf8'));

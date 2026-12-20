import { parseScore, partsOf } from '../score/readMusicXml.ts';
import { browserXml, type XmlParser } from '../score/xml.ts';
import type { SheetFacts } from './describe.ts';

const DECLARATION = '<?xml version="1.0" encoding="UTF-8"?>\n';

/**
 * MusicXML as it was read, every part kept, with the title, the composer and the movement headings written into it.
 * A heading goes above the first measure of its movement in the violin part, in the size that reading looks for, so
 * that reading the result finds the same title, composer and titled movements. A movement without a title only starts
 * a new line: what made it a movement was on the page, and is not in the file.
 */
export function annotateSheet(musicXml: string, facts: SheetFacts, parser: XmlParser = browserXml()): string {
  const document = parseScore(musicXml, parser);
  const root = document.documentElement;
  const make = (name: string, text?: string) => {
    const element = document.createElementNS(root.namespaceURI, name);
    if (text !== undefined) element.textContent = text;
    return element;
  };
  const childOf = (parent: Element, name: string) => [...parent.children].find((child) => child.nodeName === name);

  if (facts.title) {
    const work = childOf(root, 'work') ?? root.insertBefore(make('work'), root.firstChild);
    const title = childOf(work, 'work-title') ?? work.appendChild(make('work-title'));
    title.textContent = facts.title;
  }
  if (facts.composer) {
    const before = ['defaults', 'credit', 'part-list'].map((name) => childOf(root, name)).find(Boolean) ?? null;
    const identification = childOf(root, 'identification') ?? root.insertBefore(make('identification'), before);
    const isComposer = (child: Element) => child.nodeName === 'creator' && child.getAttribute('type') === 'composer';
    let creator = [...identification.children].find(isComposer);
    if (!creator) {
      creator = identification.insertBefore(make('creator'), identification.firstChild);
      creator.setAttribute('type', 'composer');
    }
    creator.textContent = facts.composer;
  }

  const measures = [...partsOf(document).violinPart.element.children].filter((child) => child.nodeName === 'measure');
  for (const { measure, title } of facts.movements) {
    const at = measures[measure];
    if (!at) continue;
    if (measure > 0 && !childOf(at, 'print')) {
      at.insertBefore(make('print'), at.firstChild).setAttribute('new-system', 'yes');
    }
    const written = [...at.querySelectorAll('direction words')].some((words) => words.textContent?.trim() === title);
    if (!title || written) continue;
    const direction = make('direction');
    direction.setAttribute('placement', 'above');
    direction.setAttribute('id', `movement-${measure}`);
    const words = direction.appendChild(make('direction-type')).appendChild(make('words', title));
    words.setAttribute('font-size', '14');
    words.setAttribute('font-weight', 'bold');
    // After what opens the measure: the line break, a bar line on the left and the key and time.
    const opening = [...at.children].findLast((child) => ['print', 'barline', 'attributes'].includes(child.nodeName));
    const isOpening = opening && [...at.children].indexOf(opening) <= 2;
    at.insertBefore(direction, isOpening ? opening.nextSibling : at.firstChild);
  }

  const text = parser.serialize(document);
  return text.startsWith('<?xml') ? text : DECLARATION + text;
}

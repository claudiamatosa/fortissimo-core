import { JSDOM } from 'jsdom';
import type { XmlParser } from '../score/xml.ts';

/** An XML parser as a server would pass one: made from jsdom, with no global of a browser. */
export function serverXml(): XmlParser {
  const { window } = new JSDOM('');
  return {
    parse: (text) => new window.DOMParser().parseFromString(text, 'application/xml'),
    serialize: (document) => new window.XMLSerializer().serializeToString(document),
  };
}

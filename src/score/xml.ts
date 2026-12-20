/**
 * Reads and writes XML. A browser has one built in; a server passes one from a library. The parser must report broken
 * XML with a `parsererror` element, as browsers do: jsdom does, linkedom doesn't.
 */
export interface XmlParser {
  parse(text: string): Document;
  serialize(document: Document): string;
}

/** The XML parser of a browser. */
export const browserXml = (): XmlParser => ({
  parse: (text) => new DOMParser().parseFromString(text, 'application/xml'),
  serialize: (document) => new XMLSerializer().serializeToString(document),
});

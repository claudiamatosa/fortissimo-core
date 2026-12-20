/** Reading sheet music from PDFs and pictures, which homr-web does in the browser. */

/** Progress: model bytes while the reading tools download, then pages read. The total is 0 until it is known. */
export interface SheetUpdate {
  step: 'tools' | 'pages';
  done: number;
  total: number;
}

/** Where a line of music is on its page, as shares of the page from its top left, with the first measure on it. */
export interface LineLayout {
  /** Counted from 0 through the whole piece, as in the MusicXML. */
  measure: number;
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** A piece of a PDF's text, with its place as shares of the page from its top left. */
export interface TextItem {
  text: string;
  left: number;
  top: number;
  width: number;
  height: number;
}

/** The part of a picture page above a line of music, where a title or a heading may be printed. */
export interface Strip {
  /** The measure that starts the line below. */
  measure: number;
  /** Where the strip is, as shares of the page from its top. It spans the whole width. */
  top: number;
  bottom: number;
  /** RGBA, as ImageData has it. */
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** Where the music and the words are on one page. A copy of homr-web's type, so that core stays apart from it. */
export interface PageLayout {
  file: number;
  page: number;
  lines: LineLayout[];
  /** The words of a PDF page, or those recognised in the strips of a picture. */
  text: TextItem[];
  /** For pictures and scans: where a title or a heading may be, until its words are recognised. */
  strips?: Strip[];
  /** The words were recognised in pictures, so their sizes say little. */
  recognised?: boolean;
}

export interface SheetReading {
  musicXml: string;
  /** A page had staff lines so close together that some notes may come out wrong. */
  hardToRead: boolean;
  /** Where the music and the words are on each page that was read. */
  layout?: PageLayout[];
}

export interface SheetReader {
  /** Reads the files, in order, as one piece. Fails with an EngineError, or with the signal's reason when stopped. */
  read(files: File[], onUpdate: (update: SheetUpdate) => void, signal: AbortSignal): Promise<SheetReading>;
}

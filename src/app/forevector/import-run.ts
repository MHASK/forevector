/**
 * Forevector: the order Home imports files in, as Figma's file browser does. Each file is read
 * into a document in a tab of its own; where Home shows a place on a team server or in a bucket,
 * the document is uploaded there, and elsewhere it stays the file it was read from, listed in
 * Recents. The first file stays open, as Figma opens what it imported; the rest close once they
 * can be found again. A file that cannot be read is reported by its name and the rest go on.
 *
 * The work itself is handed in, so the order can be tested without the editor.
 */

/** A file to import: picked or dropped in the browser, or a path on the desktop. */
export interface ImportSource {
  name: string
  file?: File
  /** The browser's handle to the file, which lets it be opened again from Recents. */
  handle?: FileSystemFileHandle
  /** The file's path on the desktop. */
  path?: string
}

/** A file of a kind no reader opens, reported without trying to read it. */
export class UnreadableImportError extends Error {
  constructor(name: string) {
    super(`Unsupported document format: ${name}`)
    this.name = 'UnreadableImportError'
  }
}

export interface ImportSteps<Document> {
  /** Whether a file of this name is one the app reads. */
  readable(name: string): boolean
  /** Reads the file into a document in a tab; `keepSource` saves it back to that file. */
  open(source: ImportSource, keepSource: boolean): Promise<Document>
  /** Uploads the document to the place Home shows; throws when it did not finish. */
  upload(document: Document): Promise<void>
  /** Lists a document kept as its own file in Recents. */
  remember(source: ImportSource, document: Document): Promise<void>
  /** Closes a document's tab, once it can be found again. */
  close(document: Document): Promise<void>
  /** Brings the first document's tab in front. */
  focus(document: Document): void
  /** `done` of `total` files are through; `name` is the one now read, empty at the end. */
  progress(done: number, total: number, name: string): void
  failed(name: string, error: unknown): void
}

/**
 * Imports `sources` in order and resolves with the first document that opened. `uploads` says
 * whether Home shows a place to upload to; otherwise each file stays where it is.
 */
export async function runImport<Document>(
  sources: readonly ImportSource[],
  uploads: boolean,
  steps: ImportSteps<Document>
): Promise<Document | null> {
  const total = sources.length
  let first: Document | null = null
  for (const [index, source] of sources.entries()) {
    steps.progress(index, total, source.name)
    if (!steps.readable(source.name)) {
      steps.failed(source.name, new UnreadableImportError(source.name))
      continue
    }
    try {
      const document = await steps.open(source, !uploads)
      first ??= document
      // A failed upload leaves the tab open, so nothing read is lost.
      if (uploads) await steps.upload(document)
      else await steps.remember(source, document)
      // A file dropped without a handle or a path is found again only in its tab.
      const findable = uploads || source.handle !== undefined || source.path !== undefined
      if (document !== first && findable) await steps.close(document)
    } catch (error) {
      steps.failed(source.name, error)
    }
  }
  steps.progress(total, total, '')
  if (first !== null) steps.focus(first)
  return first
}

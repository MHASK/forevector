/**
 * Forevector: lines the confirmation before closing a tab or quitting adds about a document, as
 * where its saved work went: on a branch, the file on disk changes only when it is merged
 * (`versions/app/index.ts`). The confirmation is upstream's and asks as it did: nothing here
 * brings up a new one.
 */
type CloseNote = (document: object) => string | null

const notes = new Set<CloseNote>()

/** Adds a line the close confirmation shows for the documents `note` speaks of; returns the stop. */
export function addCloseNote(note: CloseNote): () => void {
  notes.add(note)
  return () => notes.delete(note)
}

/** What the close confirmation adds for `document`, or null. */
export function closeNoteOf(document: object): string | null {
  const lines = [...notes].map((note) => note(document)).filter((line) => line !== null)
  return lines.length > 0 ? lines.join(' ') : null
}

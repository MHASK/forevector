const LEADING_MARK = /^\s*(#{1,6}\s+|[-*+]\s+|>\s*)/
const INLINE_MARKS = /\*\*|__|`/g

/**
 * The one line under "Ready — restart to update": the release notes' first line with
 * its Markdown marks taken off, or null when the notes are empty.
 */
export function releaseHeadline(notes: string): string | null {
  for (const raw of notes.split(/\r?\n/)) {
    const line = raw.replace(LEADING_MARK, '').replaceAll(INLINE_MARKS, '').trim()
    if (line) return line
  }
  return null
}

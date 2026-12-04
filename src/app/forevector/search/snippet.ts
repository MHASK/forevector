import { findTextRanges, searchNeedle } from '@open-pencil/core'

/**
 * Forevector: how a search result shows what matched: a text layer's words from just before its
 * first match, and the matching characters marked.
 */

/** Characters kept before a text's first match, so the match shows in a narrow row. */
const SNIPPET_LEAD = 12
/** Characters a snippet keeps at most; the row cuts it shorter. */
const SNIPPET_LENGTH = 160

export interface TextPart {
  text: string
  hit: boolean
}

/** `text` cut into the runs that match `query` and the runs between them. */
export function highlightParts(text: string, query: string): TextPart[] {
  const parts: TextPart[] = []
  let at = 0
  for (const [start, end] of findTextRanges(text, searchNeedle(query))) {
    if (start > at) parts.push({ text: text.slice(at, start), hit: false })
    parts.push({ text: text.slice(start, end), hit: true })
    at = end
  }
  if (at < text.length) parts.push({ text: text.slice(at), hit: false })
  return parts
}

/** A text's words on one line, from a little before the first match of `query`. */
export function matchSnippet(text: string, query: string): string {
  const words = text.trim().replace(/\s+/g, ' ')
  const first = findTextRanges(words, searchNeedle(query)).at(0)
  if (!first || first[0] <= SNIPPET_LEAD) return words.slice(0, SNIPPET_LENGTH)
  // Starts at a word: past the space after the cut, when one comes before the match.
  let from = first[0] - SNIPPET_LEAD
  const space = words.indexOf(' ', from)
  if (space !== -1 && space < first[0]) from = space + 1
  return `…${words.slice(from, from + SNIPPET_LENGTH)}`
}

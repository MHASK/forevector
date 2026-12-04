/**
 * Forevector: which letters of a suggestion's name the typed text matched, as Aura's composer
 * marks them (aura-shell `components/ui/composerSuggestions.tsx`, `matchedLetters` and `Marked`):
 * the first run that holds the query whole, else each letter in order. The matched letters stay
 * full strength and the rest dim, so the eye lands on why the row is there.
 */

/** Indexes of `text` the query matched; empty when it isn't in `text`. */
export function matchedLetters(text: string, query: string): number[] {
  if (!query) return []
  const lower = text.toLowerCase()
  const wanted = query.toLowerCase()
  const at = lower.indexOf(wanted)
  if (at !== -1) return Array.from({ length: wanted.length }, (_, index) => at + index)
  const found: number[] = []
  let from = 0
  for (const letter of wanted) {
    const index = lower.indexOf(letter, from)
    if (index === -1) return []
    found.push(index)
    from = index + 1
  }
  return found
}

/** One stretch of a name, matched or not. */
export interface MarkedRun {
  text: string
  matched: boolean
}

/** The name in stretches of matched and unmatched letters; one plain stretch when none matched. */
export function markedRuns(text: string, query: string): MarkedRun[] {
  const hits = new Set(matchedLetters(text, query))
  if (hits.size === 0) return [{ text, matched: true }]
  const runs: MarkedRun[] = []
  for (let index = 0; index < text.length; index++) {
    const matched = hits.has(index)
    const last = runs.at(-1)
    if (last?.matched === matched) last.text += text[index]
    else runs.push({ text: text[index], matched })
  }
  return runs
}

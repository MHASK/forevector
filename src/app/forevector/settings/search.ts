import { compact } from 'es-toolkit'

/** Lower case without accents, so "réglages" finds "Reglages" and "Ü" finds "u". */
function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase()
}

/**
 * Forevector: whether a Settings page answers a search, as Aura's sidebar search does: every word
 * typed appears in the page's name or in the words for what it holds. An empty search matches all.
 */
export function matchesSettingsSearch(query: string, texts: readonly string[]): boolean {
  const words = compact(fold(query).split(/\s+/u))
  if (words.length === 0) return true
  const haystack = fold(texts.join(' '))
  return words.every((word) => haystack.includes(word))
}

/**
 * Forevector: the reaction picker's emoji (user, 2026-12-04: comment-mode parity, "reactions"):
 * finding them by name, the skin tone this device picked, and the ones it uses most, which stay
 * on this device and never go into the file.
 */
import { useLocalStorage } from '@vueuse/core'
import { compact, uniq } from 'es-toolkit'
import { computed } from 'vue'

import { EMOJI_GROUPS, STARTING_EMOJI, type EmojiEntry } from './emoji-data'

/** The skin tones after the default yellow: Fitzpatrick types 1-2 to 6. */
export const SKIN_TONES = [
  '',
  '\u{1F3FB}',
  '\u{1F3FC}',
  '\u{1F3FD}',
  '\u{1F3FE}',
  '\u{1F3FF}'
] as const

/** How many emoji "Frequently used" keeps and shows: two rows of the picker. */
const FREQUENT_LIMIT = 16
const VARIATION_SELECTOR = '\u{FE0F}'

const ALL = EMOJI_GROUPS.flatMap((group) => group.emoji)
const BY_CHAR = new Map(ALL.map((entry) => [entry.char, entry]))
const TONE_MARKS = new RegExp(`[${SKIN_TONES.slice(1).join('')}]`, 'gu')

/** The skin tone this device picked, by its place in `SKIN_TONES`. */
export const emojiSkinTone = useLocalStorage('forevector:comments:emoji-tone', 0)

/**
 * The emoji in a skin tone, where it takes one: the tone follows its first character, in place
 * of the variation selector a symbol such as ✌️ carries.
 */
export function withSkinTone(entry: EmojiEntry, tone: number): string {
  const mark = SKIN_TONES[tone]
  if (!entry.tone || !mark) return entry.char
  const first = String.fromCodePoint(entry.char.codePointAt(0) ?? 0)
  const rest = entry.char.slice(first.length)
  const tail = rest.startsWith(VARIATION_SELECTOR) ? rest.slice(VARIATION_SELECTOR.length) : rest
  return first + mark + tail
}

/** The emoji's entry, whatever skin tone it is in; undefined for one the picker does not list. */
export function emojiEntry(char: string): EmojiEntry | undefined {
  const bare = char.replace(TONE_MARKS, '')
  return BY_CHAR.get(bare) ?? BY_CHAR.get(bare + VARIATION_SELECTOR)
}

/** The emoji whose name or words start with each word typed, best matches first. */
export function searchEmoji(query: string): EmojiEntry[] {
  const typed = compact(query.trim().toLowerCase().split(/\s+/u))
  if (typed.length === 0) return []
  const scored = ALL.flatMap((entry) => {
    const words = entry.words.split(/[\s:-]+/u)
    if (!typed.every((part) => words.some((word) => word.startsWith(part)))) return []
    const named = entry.name.toLowerCase().startsWith(typed.join(' ')) ? 0 : 1
    return [{ entry, named }]
  })
  return scored.toSorted((a, b) => a.named - b.named).map((each) => each.entry)
}

type FrequentEmoji = { char: string; uses: number; at: number }

const frequent = useLocalStorage<FrequentEmoji[]>('forevector:comments:frequent-emoji', [])

/** The emoji this device reacts with most, the latest first among equals, then the starting set. */
export const frequentEmoji = computed(() => {
  const used = frequent.value
    .toSorted((a, b) => b.uses - a.uses || b.at - a.at)
    .map((each) => each.char)
  return uniq([...used, ...STARTING_EMOJI]).slice(0, FREQUENT_LIMIT)
})

/** Counts a reaction this device made, for "Frequently used". */
export function rememberEmoji(char: string): void {
  const known = frequent.value.find((each) => each.char === char)
  const rest = frequent.value.filter((each) => each.char !== char)
  const next = { char, uses: (known?.uses ?? 0) + 1, at: Date.now() }
  frequent.value = [next, ...rest]
    .toSorted((a, b) => b.uses - a.uses || b.at - a.at)
    .slice(0, FREQUENT_LIMIT * 2)
}

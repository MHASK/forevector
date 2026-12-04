/**
 * Forevector: the emoji a comment's reaction picker offers (user, 2026-12-04: comment-mode parity,
 * "reactions"), a few hundred common ones as text, drawn in the system's emoji font: no picture
 * set ships. One line each, `emoji|name|more words to find it by|t`, the last part marking emoji
 * that take a skin tone. Names are Unicode's short names, in English.
 */

import { people, smileys } from './emoji-faces'
import { activities, food, nature, objects, symbols, travel } from './emoji-things'

/** The picker's sections after "Frequently used", in Unicode's order. */
export type EmojiGroupId =
  | 'smileys'
  | 'people'
  | 'nature'
  | 'food'
  | 'travel'
  | 'activities'
  | 'objects'
  | 'symbols'

/** One emoji: its text, its name, the words that find it, and whether it takes a skin tone. */
export interface EmojiEntry {
  char: string
  name: string
  words: string
  tone: boolean
}

function read(lines: string): EmojiEntry[] {
  return lines
    .split('\n')
    .filter((line) => line.includes('|'))
    .map((line) => {
      const [char = '', name = '', more = '', tone = ''] = line.split('|')
      return { char, name, words: `${name} ${more}`.toLowerCase(), tone: tone === 't' }
    })
}

/** The sections and their emoji, in order. */
export const EMOJI_GROUPS: readonly { id: EmojiGroupId; emoji: readonly EmojiEntry[] }[] = [
  { id: 'smileys', emoji: read(smileys) },
  { id: 'people', emoji: read(people) },
  { id: 'nature', emoji: read(nature) },
  { id: 'food', emoji: read(food) },
  { id: 'travel', emoji: read(travel) },
  { id: 'activities', emoji: read(activities) },
  { id: 'objects', emoji: read(objects) },
  { id: 'symbols', emoji: read(symbols) }
]

/** What "Frequently used" starts with before this device has used any. */
export const STARTING_EMOJI = ['👍', '👀', '✅', '🙌', '🔥', '💯', '🎉', '❤️'] as const

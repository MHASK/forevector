import { params } from '@nanostores/i18n'

/**
 * Forevector: copy for one message of a comment thread (user, 2026-12-04: comment-mode parity):
 * its hover buttons and menu, editing it in place, its reactions, and the emoji picker's search,
 * sections and skin tones.
 */
export const commentsMessageMessageDefaults = {
  addReaction: 'Add reaction',
  messageActions: 'Message actions',
  edit: 'Edit',
  delete: 'Delete',
  editMessage: 'Edit message',
  cancel: 'Cancel',
  save: 'Save',
  reactions: 'Reactions',
  reactedWith: params('{names} reacted with {emoji}'),
  pickEmoji: 'Pick an emoji',
  searchEmoji: 'Search emoji',
  frequentlyUsed: 'Frequently used',
  searchResults: 'Search results',
  noEmoji: 'No emoji found',
  smileys: 'Smileys & emotion',
  people: 'People & body',
  nature: 'Animals & nature',
  food: 'Food & drink',
  travel: 'Travel & places',
  activities: 'Activities',
  objects: 'Objects',
  symbols: 'Symbols',
  skinTone: 'Skin tone',
  toneDefault: 'Default skin tone',
  toneLight: 'Light skin tone',
  toneMediumLight: 'Medium-light skin tone',
  toneMedium: 'Medium skin tone',
  toneMediumDark: 'Medium-dark skin tone',
  toneDark: 'Dark skin tone'
}

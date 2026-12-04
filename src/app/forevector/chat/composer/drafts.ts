/**
 * Forevector: where the agent chat's composer keeps half-typed messages and the Up-arrow recall
 * ring, as Aura keeps them (aura-shell `components/composer/composerDrafts.ts`): one storage key
 * per conversation, an empty draft deleting its key, and the raw text of the messages sent in a
 * conversation, newest last, so a recalled message reads as it was typed. `memory.ts` binds these
 * keys to storage.
 */

/** Where the chat composer files its drafts, one key per conversation. */
export const CHAT_DRAFT_PREFIX = 'forevector:chat-draft:'
/** Where it files each conversation's recall ring. */
export const CHAT_HISTORY_PREFIX = 'forevector:chat-history:'
/** How many sent messages a conversation remembers for Up-arrow recall. */
export const HISTORY_CAP = 50

/** A conversation's key; one that has none yet shares the one slot of its prefix. */
export function composerKey(prefix: string, conversationId?: string | null): string {
  return `${prefix}${conversationId ?? '__global'}`
}

/** A stored ring, or an empty one for anything that isn't a list of messages. */
export function parseHistory(raw: string | null): string[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter((entry): entry is string => typeof entry === 'string')
  } catch {
    // Written by something else, or cut short: the ring starts again.
    return []
  }
}

/**
 * The ring with a sent message added, newest last: a repeat of the newest is not added again, and
 * the oldest fall off past the cap.
 */
export function pushHistory(ring: readonly string[], message: string): string[] {
  if (ring.at(-1) === message) return [...ring]
  const next = [...ring, message]
  return next.length > HISTORY_CAP ? next.slice(next.length - HISTORY_CAP) : next
}

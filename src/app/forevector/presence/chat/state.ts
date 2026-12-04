/*
 * Forevector: cursor chat, as a small state machine. `/` on the canvas opens a bubble at your
 * cursor; what you type shows beside your cursor for everyone in the room as you type it; Enter
 * keeps it there a few seconds before it fades, and Escape takes it away. It lives only in the
 * room's presence: nothing is stored, nothing reaches the document, its history, or undo.
 */

/** The longest message, in characters as people count them (an emoji is one). */
export const CHAT_MAX_LENGTH = 100
/** How long a sent message stays beside the cursor before it fades. */
export const CHAT_HOLD_MS = 5_000

export type ChatState =
  | { readonly kind: 'closed' }
  | { readonly kind: 'composing'; readonly text: string }
  | { readonly kind: 'sent'; readonly text: string; readonly until: number }

export type ChatEvent =
  /** `/` was pressed; `allowed` says whether this person's role lets them chat. */
  | { readonly type: 'open'; readonly allowed: boolean }
  | { readonly type: 'input'; readonly text: string }
  /** Enter: send what is typed, or close an empty bubble. */
  | { readonly type: 'submit'; readonly now: number }
  /** Escape: take the message away at once. */
  | { readonly type: 'cancel' }
  /** Focus went elsewhere, as a click on the canvas: send what is typed, as Enter does. */
  | { readonly type: 'blur'; readonly now: number }
  | { readonly type: 'tick'; readonly now: number }

/** What a person's presence carries of their chat: the text, and whether they sent it. */
export interface CursorChatWire {
  readonly text: string
  readonly sent: boolean
}

export const CHAT_CLOSED: ChatState = { kind: 'closed' }

const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' })

/** `text` on one line and no longer than a chat message may be. */
export function clampChatText(text: string, max = CHAT_MAX_LENGTH): string {
  const line = text.replace(/[\r\n\u2028\u2029]+/g, ' ')
  let count = 0
  let end = 0
  for (const { segment, index } of graphemes.segment(line)) {
    if (count === max) return line.slice(0, index)
    count += 1
    end = index + segment.length
  }
  return line.slice(0, end)
}

function send(text: string, now: number): ChatState {
  const message = text.trim()
  return message ? { kind: 'sent', text: message, until: now + CHAT_HOLD_MS } : CHAT_CLOSED
}

export function reduceChat(state: ChatState, event: ChatEvent): ChatState {
  switch (event.type) {
    case 'open':
      if (!event.allowed || state.kind === 'composing') return state
      return { kind: 'composing', text: '' }
    case 'input':
      return state.kind === 'composing'
        ? { kind: 'composing', text: clampChatText(event.text) }
        : state
    case 'submit':
    case 'blur':
      return state.kind === 'composing' ? send(state.text, event.now) : state
    case 'cancel':
      return CHAT_CLOSED
    case 'tick':
      return state.kind === 'sent' && event.now >= state.until ? CHAT_CLOSED : state
    default:
      return state
  }
}

/** What the room sees of `state`, or null for nothing. */
export function chatWire(state: ChatState): CursorChatWire | null {
  if (state.kind === 'closed') return null
  return { text: state.text, sent: state.kind === 'sent' }
}

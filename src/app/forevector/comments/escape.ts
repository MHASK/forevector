/**
 * Forevector: Escape in comment mode goes one step per press, as the measured reference does
 * (plans/figma-comments-spec.md §1.1):
 *
 * 1. An open menu, select or picker closes, and only it: those take the key themselves.
 * 2. A composer holding unsent text asks "Discard changes?" (`discard.ts`).
 * 3. An open card closes.
 * 4. The comments search lets go of focus and keeps what was typed.
 * 5. Plain comment mode leaves to the Move tool, the selection kept as it was.
 */
import type { EditorShortcut } from '@open-pencil/vue/editor/keyboard'

import { useComments } from '@/app/comments/use'
import type { EditorStore } from '@/app/editor/active-store'

import { discardAsked, dropUnsent, hasUnsentComment } from './discard'

export type CommentEscapeStep = 'none' | 'discard' | 'close-card' | 'blur-search' | 'leave-tool'

export interface CommentEscapeState {
  /** The key was pressed in a menu, picker, dialog, text field or an open card, which takes it. */
  inWidget: boolean
  /** The key was pressed in the comments search field. */
  searchFocused: boolean
  /** "Discard changes?" is waiting for an answer. */
  asking: boolean
  cardOpen: boolean
  unsent: boolean
  commenting: boolean
}

/** What one Escape does now. */
export function commentEscapeStep(state: CommentEscapeState): CommentEscapeStep {
  if (state.asking) return 'none'
  if (state.inWidget && !state.searchFocused) return 'none'
  if (state.cardOpen) return state.unsent ? 'discard' : 'close-card'
  if (state.searchFocused) return 'blur-search'
  return state.commenting ? 'leave-tool' : 'none'
}

const WIDGET =
  ':is([role="dialog"], [role="alertdialog"], [role="menu"], [role="listbox"], [data-picker-content], input, textarea, select, [contenteditable="true"], [contenteditable=""])'

function pressedInWidget(event: KeyboardEvent): boolean {
  return event.composedPath().some((target) => target instanceof Element && target.matches(WIDGET))
}

/** The comments search field the key was pressed in, if it was. */
function searchField(event: KeyboardEvent): HTMLInputElement | null {
  const target = event.target
  if (!(target instanceof HTMLInputElement)) return null
  return target.closest('[data-slot="comments-panel"]') ? target : null
}

/** Closes the open comment card, asking first when that would drop unsent text. */
export function closeCommentCard(): void {
  const comments = useComments()
  dropUnsent(() => comments.closeCard())
}

/**
 * Escape's comment steps as the editor's keys: the card and search steps run wherever focus is,
 * before the editor's own Escape; leaving the tool waits as the editor's keys do and keeps the
 * selection, which the editor's Escape would clear.
 */
export function commentEscapeShortcuts(
  store: Pick<EditorStore, 'state' | 'setTool'>
): EditorShortcut[] {
  function stateOf(event: KeyboardEvent): CommentEscapeState {
    const comments = useComments()
    return {
      inWidget: pressedInWidget(event),
      searchFocused: searchField(event) !== null,
      asking: discardAsked.value,
      cardOpen: comments.draft.value !== null || comments.activeThreadId.value !== null,
      unsent: hasUnsentComment(),
      commenting: store.state.activeTool === 'COMMENT'
    }
  }
  return [
    {
      id: 'leave-comment-tool',
      keys: 'Escape',
      view: true,
      run: (event) => {
        if (commentEscapeStep(stateOf(event)) !== 'leave-tool') return false
        store.setTool('SELECT')
        return true
      }
    },
    {
      id: 'close-comment-card',
      keys: 'Escape',
      global: true,
      run: (event) => {
        const step = commentEscapeStep(stateOf(event))
        if (step === 'discard' || step === 'close-card') {
          closeCommentCard()
          return true
        }
        if (step !== 'blur-search') return false
        searchField(event)?.blur()
        return true
      }
    }
  ]
}

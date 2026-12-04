/**
 * Forevector: the walk through a conversation's sent messages, as Aura's composer answers the arrow
 * keys (aura-shell `components/composer/usePromptRecall.ts`): Up at the start of the field steps
 * back, keeping what was typed; Down at its end steps forward and, past the newest, puts back what
 * was typed. Only a bare arrow with the caret at the field's edge walks.
 */

/** Where the text lands after a step, so the next step in the same direction is one key away. */
export type RecallCaret = 'start' | 'end'

export interface RecallStep {
  text: string
  caret: RecallCaret
}

export interface PromptRecall {
  /**
   * One step through `ring` (oldest first) from what the field holds now. Null leaves the key to
   * move the caret: an empty ring, or Down while not walking. Up at the oldest keeps the field as it is.
   */
  step(direction: 'up' | 'down', ring: readonly string[], current: string): RecallStep | null
  /** Ends a walk: a message went out, or the conversation changed. */
  reset(): void
  /** Whether a walk is under way. */
  walking(): boolean
}

export function createPromptRecall(): PromptRecall {
  /** Steps back from the newest while walking; null when not walking. */
  let position: number | null = null
  /** What the field held when the walk began, for Down past the newest. */
  let live = ''

  function step(
    direction: 'up' | 'down',
    ring: readonly string[],
    current: string
  ): RecallStep | null {
    if (ring.length === 0) return null
    if (direction === 'up') {
      if (position === null) {
        live = current
        position = 0
      } else if (position < ring.length - 1) {
        position += 1
      } else {
        // Already at the oldest: the key is spent, and what is in the field stays.
        return { text: current, caret: 'start' }
      }
      return { text: ring[ring.length - 1 - position], caret: 'start' }
    }
    if (position === null) return null
    if (position > 0) {
      position -= 1
      return { text: ring[ring.length - 1 - position], caret: 'end' }
    }
    position = null
    return { text: live, caret: 'end' }
  }

  function reset(): void {
    position = null
    live = ''
  }

  return { step, reset, walking: () => position !== null }
}

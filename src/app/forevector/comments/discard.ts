/**
 * Forevector: comment text not sent yet, and the in-app "Discard changes?" question asked before
 * anything would drop it (plans/figma-comments-spec.md §1.1): Escape, a click on the canvas,
 * another pin, or another tool. Each composer in the canvas's comment card says while it holds
 * text; the question is asked once however many of those happen together, and never through a
 * browser confirm.
 */
import { computed, shallowRef, type InjectionKey } from 'vue'

/**
 * Provided over the canvas's comment card, whose composers' text closing the card would drop; a
 * composer elsewhere, as in the right panel's Reviews tab, keeps its text and asks nothing.
 */
export const commentCardKey: InjectionKey<boolean> = Symbol('comment-card')

const holders = new Set<() => boolean>()
const pending = shallowRef<Promise<boolean> | null>(null)
let answer: ((discard: boolean) => void) | null = null

/** Whether "Discard changes?" is waiting for an answer. */
export const discardAsked = computed(() => pending.value !== null)

/** Tells that a composer holds text while `holds` says so; returns how to stop telling. */
export function holdUnsent(holds: () => boolean): () => void {
  holders.add(holds)
  return () => {
    holders.delete(holds)
  }
}

/** Whether any composer holds text that was never sent. */
export function hasUnsentComment(): boolean {
  for (const holds of holders) if (holds()) return true
  return false
}

/** Asks "Discard changes?"; true for Discard. Asking again while it waits asks the same question. */
export function askDiscard(): Promise<boolean> {
  if (pending.value) return pending.value
  const question = new Promise<boolean>((resolve) => {
    answer = resolve
  })
  pending.value = question
  return question
}

/** Answers the question: Discard (true) or Keep editing (false). */
export function answerDiscard(discard: boolean): void {
  const resolve = answer
  answer = null
  pending.value = null
  resolve?.(discard)
}

/**
 * Runs `drop` at once when no unsent text would be lost, or after the person chose Discard;
 * `keep` runs when they chose Keep editing.
 */
export function dropUnsent(drop: () => void, keep?: () => void): void {
  if (!pending.value && !hasUnsentComment()) {
    drop()
    return
  }
  void askDiscard().then((discard) => (discard ? drop() : keep?.()))
}

const dialogs = shallowRef<readonly symbol[]>([])

/**
 * Claims the one "Discard changes?" dialog shown, for each place that mounts one (the editor's
 * comments layer, the canvas page): the first still mounted shows it.
 */
export function claimDiscardDialog() {
  const mine = Symbol('discard-dialog')
  dialogs.value = [...dialogs.value, mine]
  return {
    mine: computed(() => dialogs.value[0] === mine),
    release: () => {
      dialogs.value = dialogs.value.filter((claim) => claim !== mine)
    }
  }
}

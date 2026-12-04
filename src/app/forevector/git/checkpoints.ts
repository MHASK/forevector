/**
 * Forevector: timed checkpoints for a file in a git folder (user, 2026-12-04: commits at key
 * moments, plus one every N minutes of activity). Only minutes in which the file was edited
 * count: each save that changed the folder marks its minute, and once N distinct minutes have
 * been marked since the last commit, a checkpoint is due. A file left open overnight makes none.
 */
import { useLocalStorage } from '@vueuse/core'
import { ref, type Ref } from 'vue'

import { IS_BROWSER } from '@/constants'

/** Minutes of editing between checkpoints unless the person sets another number. */
export const DEFAULT_CHECKPOINT_MINUTES = 30
/** The most the setting takes: a working day. */
export const MAX_CHECKPOINT_MINUTES = 480

const MINUTE_MS = 60_000

/** The setting, in minutes; 0 makes no checkpoints. Kept on this device. */
export const checkpointMinutes: Ref<number> = IS_BROWSER
  ? useLocalStorage('tomadora:git-checkpoint-minutes', DEFAULT_CHECKPOINT_MINUTES)
  : ref(DEFAULT_CHECKPOINT_MINUTES)

/** A typed setting as a whole number of minutes in range, or null when it is not one. */
export function parseCheckpointMinutes(text: string): number | null {
  const value = Number(text.trim())
  if (!Number.isInteger(value) || value < 0 || value > MAX_CHECKPOINT_MINUTES) return null
  return value
}

export interface CheckpointClock {
  /** Marks an edit saved at `at`; true when a checkpoint is due now. */
  note(at: number): boolean
  /** A commit was made, of any kind: counting starts again. */
  reset(): void
  /** Distinct minutes with edits since the last commit. */
  activeMinutes(): number
}

/** Counts minutes of editing against `every`, read at each mark so a changed setting applies. */
export function createCheckpointClock(every: () => number): CheckpointClock {
  const minutes = new Set<number>()
  return {
    note(at) {
      minutes.add(Math.floor(at / MINUTE_MS))
      const limit = every()
      return limit > 0 && minutes.size >= limit
    },
    reset() {
      minutes.clear()
    },
    activeMinutes: () => minutes.size
  }
}

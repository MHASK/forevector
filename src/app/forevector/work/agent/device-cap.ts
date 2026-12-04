/**
 * Forevector: how many agent runs this device works on at once (pen.dev offers 1, 3 or 6). Runs
 * past it wait their turn in the queue (`run-state.ts`, `nextRuns`). A device setting, kept in
 * Settings › AI beside the agent's step limit, since it is about this machine's keys and CPU.
 */
import { useLocalStorage } from '@vueuse/core'
import { computed, ref } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'

export const AGENT_RUNS_AT_ONCE_KEY = 'forevector:agent-runs-at-once'
export const AGENT_RUNS_AT_ONCE_DEFAULT = 3
export const AGENT_RUNS_AT_ONCE_MIN = 1
export const AGENT_RUNS_AT_ONCE_MAX = 6
/** The choices Settings offers, as pen.dev's. */
export const AGENT_RUNS_AT_ONCE_PRESETS: readonly number[] = [1, 3, 6]

/** A stored or typed cap, as a whole number in bounds; anything unreadable is the default. */
export function clampRunsAtOnce(value: unknown): number {
  const number = typeof value === 'number' ? value : Number(value)
  if (!Number.isFinite(number)) return AGENT_RUNS_AT_ONCE_DEFAULT
  return Math.max(AGENT_RUNS_AT_ONCE_MIN, Math.min(AGENT_RUNS_AT_ONCE_MAX, Math.round(number)))
}

const stored = IS_BROWSER
  ? useLocalStorage<number>(AGENT_RUNS_AT_ONCE_KEY, AGENT_RUNS_AT_ONCE_DEFAULT, {
      serializer: { read: (raw) => clampRunsAtOnce(raw), write: String },
      writeDefaults: false
    })
  : ref(AGENT_RUNS_AT_ONCE_DEFAULT)

/** The cap, read and set; setting it starts waiting runs at once when it grew. */
export const agentRunsAtOnce = computed({
  get: () => clampRunsAtOnce(stored.value),
  set: (value: number) => {
    stored.value = clampRunsAtOnce(value)
  }
})

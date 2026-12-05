import { useIntervalFn, useTimeoutFn } from '@vueuse/core'
import { onScopeDispose } from 'vue'

import { HOUR_MS, SECOND_MS } from '@onnich/std/timing'

import { appPreferences } from '@/app/settings/preferences/store'

import { createUpdateFlow, type UpdateFlow, type UpdateFlowBackend } from './flow'
import { answerUpdateChecks } from './request'
import { createTauriUpdateFlowBackend } from './tauri'

/**
 * How often an open window looks again, so one left open for days still hears of a release; the
 * flow itself asks the feed at most every six hours (`BACKGROUND_CHECK_SPACING_MS`).
 */
export const UPDATE_RECHECK_TICK_MS = HOUR_MS
/** The launch check waits this long, so the window is drawn and settled before the feed is asked. */
export const LAUNCH_UPDATE_CHECK_DELAY_MS = 1.5 * SECOND_MS

let flow: UpdateFlow | null = null

/**
 * Runs the update flow while the editor window shows its toasts: the launch check,
 * the hourly look, and Check for Updates… (`request.ts`). The switch in Settings › Updates turns
 * the first two off; the menu item still checks.
 */
export function useUpdateFlow(backend?: UpdateFlowBackend): UpdateFlow {
  flow ??= createUpdateFlow(backend ?? createTauriUpdateFlowBackend())
  const current = flow
  function look() {
    // Read at each look, so a switch flipped since is followed.
    if (appPreferences.value.updates.checkOnStartup) void current.backgroundCheck()
  }
  useTimeoutFn(look, LAUNCH_UPDATE_CHECK_DELAY_MS)
  useIntervalFn(look, UPDATE_RECHECK_TICK_MS)
  onScopeDispose(answerUpdateChecks(() => void current.manualCheck()))
  return current
}

/** Lets tests start a new flow. */
export function resetUpdateFlowForTests(): void {
  flow = null
}

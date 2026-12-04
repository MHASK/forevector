import { afterEach, beforeEach, describe, expect, jest, test } from 'bun:test'

import { useMessages } from '@open-pencil/vue/i18n'

import {
  checkForUpdateQuietly,
  resetQuietUpdateCheckForTests,
  takeUpdate,
  updateReady
} from '@/app/forevector/updates'
import { appPreferences, DEFAULT_APP_PREFERENCES } from '@/app/settings/preferences/store'
import { toast } from '@/app/shell/ui'
import { STARTUP_UPDATE_CHECK_DELAY_MS } from '@/app/shell/updater/check'
import { offerWebUpdate } from '@/app/shell/updater/web'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

const messages = useMessages('updates')

const AVAILABLE_UPDATE = {
  rid: 9,
  currentVersion: '0.11.8',
  version: '0.11.9',
  date: null,
  body: '### Fixed\n\n- Release notes',
  rawJson: '{}'
}

beforeEach(() => {
  appPreferences.value = structuredClone(DEFAULT_APP_PREFERENCES)
  resetQuietUpdateCheckForTests()
})

afterEach(async () => {
  jest.useRealTimers()
  await clearTauriMocks()
  for (const entry of toast.toasts.value) toast.remove(entry.id)
  resetQuietUpdateCheckForTests()
})

/** Runs the launch check past its delay, answering it with `update`. */
async function launchCheck(update: typeof AVAILABLE_UPDATE | null): Promise<string[]> {
  const calls: string[] = []
  await mockTauriIPC((cmd) => {
    calls.push(cmd)
    return cmd === 'check_for_update' ? update : null
  })
  jest.useFakeTimers()
  const pending = checkForUpdateQuietly()
  jest.advanceTimersByTime(STARTUP_UPDATE_CHECK_DELAY_MS)
  await pending
  return calls
}

describe('a new version found at launch', () => {
  test('leaves a line instead of opening the Software Update window', async () => {
    const calls = await launchCheck(AVAILABLE_UPDATE)

    expect(calls).not.toContain('open_updater_window')
    expect(toast.toasts.value).toEqual([])
    expect(updateReady.value?.label).toBe(messages.value.available({ version: '0.11.9' }))
  })

  test('opens the window once the person chooses the line', async () => {
    const calls = await launchCheck(AVAILABLE_UPDATE)

    takeUpdate()
    await Promise.resolve()

    expect(calls).toContain('open_updater_window')
  })

  test('leaves no line while the app is current', async () => {
    await launchCheck(null)

    expect(updateReady.value).toBeNull()
  })
})

describe('a new web version', () => {
  test('is a line, not a toast, and Reload waits for the person', async () => {
    let reloads = 0
    offerWebUpdate({
      reload: () => {
        reloads++
      },
      confirm: async () => true,
      hasUnkeptEdits: () => true,
      overlayOpen: () => false,
      hidden: () => false,
      show: (take) => {
        updateReady.value = { label: messages.value.webUpdateReady, take }
      }
    })

    expect(toast.toasts.value).toEqual([])
    expect(reloads).toBe(0)
    takeUpdate()
    await Promise.resolve()
    expect(reloads).toBe(1)
  })
})

import { afterEach, describe, expect, test } from 'bun:test'

import { releaseHeadline } from '@/app/forevector/update-flow/headline'
import {
  answerUpdateChecks,
  requestUpdateCheck,
  resetUpdateCheckRequestsForTests
} from '@/app/forevector/update-flow/request'

import { clearTauriMocks, mockTauriIPC } from '#tests/helpers/tauri/mocks'

afterEach(async () => {
  resetUpdateCheckRequestsForTests()
  await clearTauriMocks()
})

describe('Check for Updates… requests', () => {
  test('are answered once the update toasts load, even when made before', async () => {
    await mockTauriIPC(() => null)
    let answered = 0
    requestUpdateCheck()
    const stop = answerUpdateChecks(() => answered++)
    expect(answered).toBe(1)

    requestUpdateCheck()
    expect(answered).toBe(2)
    stop()
    requestUpdateCheck()
    expect(answered).toBe(2)
  })

  test('do nothing where the app does not update itself, as in the browser', () => {
    let answered = 0
    answerUpdateChecks(() => answered++)
    requestUpdateCheck()
    expect(answered).toBe(0)
  })
})

describe('the Ready headline', () => {
  test('is the notes’ first line without its Markdown marks', () => {
    expect(releaseHeadline('Dragging stays **fast**.\n\n### Fixed\n- More')).toBe(
      'Dragging stays fast.'
    )
    expect(releaseHeadline('\n### Fixed\n\n- `Resize` is faster')).toBe('Fixed')
    expect(releaseHeadline('- Resizing is faster')).toBe('Resizing is faster')
  })

  test('is nothing when the notes are empty', () => {
    expect(releaseHeadline('')).toBeNull()
    expect(releaseHeadline('  \n\n')).toBeNull()
  })
})

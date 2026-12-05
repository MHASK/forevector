import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { useMessages } from '@onnich/vue/i18n'

import { resetUpdateReadyForTests, takeUpdate, updateReady } from '@/app/forevector/updates'
import { toast } from '@/app/shell/ui'
import { offerWebUpdate } from '@/app/shell/updater/web'

const messages = useMessages('updates')

beforeEach(() => {
  resetUpdateReadyForTests()
})

afterEach(() => {
  for (const entry of toast.toasts.value) toast.remove(entry.id)
  resetUpdateReadyForTests()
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

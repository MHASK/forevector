import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { messageStores } from '@open-pencil/vue/i18n'

import { chooseNativeDocumentClose } from '@/app/document/close/native'
import { answerClosePrompt, closePrompt, requestDocumentClose } from '@/app/document/close/prompt'
import { addCloseNote, closeNoteOf } from '@/app/forevector/close-note'
import { startBranches } from '@/app/forevector/versions/app'
import { forgetTab, showBranchIn } from '@/app/forevector/versions/app/tabs'
import { setWorkStore } from '@/app/forevector/work/use'
import { createTab } from '@/app/tabs'

import { ONBOARDING, task, work, type Work } from './seed'

const UNSAVED = {
  state: { roomKeepsEdits: false },
  hasUnsavedChanges: () => true,
  saveFigFile: async () => true
}

let w: Work
let stop: () => void = () => undefined
beforeEach(() => {
  w = work()
  setWorkStore(w.store)
})
afterEach(() => {
  stop()
  stop = () => undefined
})

// Closing or quitting with a branch's work unmerged says where the work is, in the confirmation
// that asks anyway; nothing new pops up.
describe('the close confirmation on a branch', () => {
  test('says the file on disk changes only by merge', async () => {
    stop = startBranches()
    const tab = createTab()
    const made = await task(w)
    const branch = await w.store.createBranch({
      taskId: made.id,
      fileKey: ONBOARDING.fileKey,
      name: 'make-onboarding-dark'
    })
    expect(closeNoteOf(tab.store)).toBeNull()

    showBranchIn(tab.store, branch.id)
    expect(closeNoteOf(tab.store)).toBe(
      messageStores['work/versions'].get().closeOnBranch({ branch: 'make-onboarding-dark' })
    )
    forgetTab(tab.store)
  })

  test('adds the line to the native confirmation’s text', async () => {
    const files = messageStores.files.get()
    const shown: string[] = []
    await chooseNativeDocumentClose(
      'Onboarding',
      async (message) => {
        shown.push(message)
        return messageStores.common.get().cancel
      },
      'Your edits are on the branch b.'
    )
    expect(shown).toEqual([
      `${files.saveBeforeClosingDescription}\n\nYour edits are on the branch b.`
    ])
  })

  test('adds the line to the page’s confirmation, which asks only for unsaved changes', async () => {
    stop = addCloseNote((document) => (document === UNSAVED ? 'On a branch.' : null))

    const choice = requestDocumentClose(UNSAVED, 'Onboarding')
    await Promise.resolve()
    await Promise.resolve()
    expect(closePrompt.value).toEqual({ documentName: 'Onboarding', note: 'On a branch.' })
    answerClosePrompt('cancel')
    expect(await choice).toBe('cancel')

    const saved = { ...UNSAVED, hasUnsavedChanges: () => false }
    expect(await requestDocumentClose(saved, 'Saved')).toBe('saved')
    expect(closePrompt.value).toBeNull()
  })
})

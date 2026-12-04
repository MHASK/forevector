import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, test } from 'bun:test'

import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { createAutomationCommandHandlers } from '@/app/automation/bridge/handlers'
import { closeNoteOf } from '@/app/forevector/close-note'
import { branchOfTab, savedToBranchNote } from '@/app/forevector/versions/agents/branch-target'
import { branchSavedIn, forgetSave, noteSave } from '@/app/forevector/versions/app/saved'
import { forgetTab, showBranchIn } from '@/app/forevector/versions/app/tabs'
import { setWorkStore } from '@/app/forevector/work/use'
import { createTab, getActiveStore } from '@/app/tabs'

import { ONBOARDING, task, work, type Work } from '../branches/seed'

const { handleRequest } = createAutomationCommandHandlers(makeFigmaFromStore)

function request(command: string, args: Record<string, unknown> = {}) {
  return handleRequest(getActiveStore(), command, args) as Promise<{
    ok: boolean
    result: Record<string, unknown>
    target?: Record<string, unknown>
  }>
}

async function branchOn(w: Work) {
  const made = await task(w)
  return w.store.createBranch({
    taskId: made.id,
    fileKey: ONBOARDING.fileKey,
    name: 'make-onboarding-dark'
  })
}

let w: Work
beforeEach(() => {
  Object.assign(globalThis, { window: { innerWidth: 1024, innerHeight: 768 } })
  w = work()
  setWorkStore(w.store)
})
afterEach(() => {
  Reflect.deleteProperty(globalThis, 'window')
})

describe('where an agent’s saves go', () => {
  test('a tab on main says so', async () => {
    const tab = createTab()

    expect(branchOfTab(tab.store)).toEqual({ name: 'main', id: null, main: true })
    expect(savedToBranchNote(tab.store)).toBeNull()
    const listed = await request('list_documents')
    const documents = listed.result.documents as { id: string; branch?: unknown }[]
    expect(documents.find((entry) => entry.id === tab.id)?.branch).toEqual({
      name: 'main',
      id: null,
      main: true
    })
  })

  test('a tab on a branch names it, and the file that stays as it is until a merge', async () => {
    const tab = createTab()
    const branch = await branchOn(w)
    showBranchIn(tab.store, branch.id)

    expect(branchOfTab(tab.store)).toEqual({
      name: 'make-onboarding-dark',
      id: branch.id,
      main: false,
      main_file: '/Users/ana/Onboarding.fig'
    })
    expect(savedToBranchNote(tab.store)).toBe(
      'Saved to branch "make-onboarding-dark"; /Users/ana/Onboarding.fig is unchanged until a ' +
        'person merges the branch. Tell the person so; do not say the file was saved. Agents cannot merge.'
    )
    forgetTab(tab.store)
  })

  test('every result’s target names the branch, and get_branch reads what a merge waits for', async () => {
    const tab = createTab()
    const branch = await branchOn(w)
    showBranchIn(tab.store, branch.id)

    const read = await request('get_branch', { document_id: tab.id })
    expect(read.target?.branch).toMatchObject({ name: 'make-onboarding-dark', main: false })
    expect(read.result).toMatchObject({
      branch: { id: branch.id, main: false },
      file: { path: '/Users/ana/Onboarding.fig' },
      task: { title: 'Make onboarding dark' },
      merge_waits_for: ['no-approval']
    })

    const listed = await request('list_branches', { document_id: tab.id })
    expect((listed.result.branches as { id: string }[]).map((entry) => entry.id)).toEqual([
      branch.id
    ])
    expect(listed.result.shown).toMatchObject({ id: branch.id })
    forgetTab(tab.store)
  })

  test('agents get no tool that merges', async () => {
    createTab()
    await expect(request('merge_branch')).rejects.toThrow()
  })
})

describe('what the person is told', () => {
  test('a save on a branch shows in the header until the next edit', async () => {
    const tab = createTab()
    noteSave(tab.store)
    expect(branchSavedIn(tab.store)).toBeNull()

    const branch = await branchOn(w)
    showBranchIn(tab.store, branch.id)
    noteSave(tab.store)
    expect(branchSavedIn(tab.store)).toBe(branch.id)
    forgetSave(tab.store)
    expect(branchSavedIn(tab.store)).toBeNull()
    forgetTab(tab.store)
  })

  test('closing adds no line for a tab on main', () => {
    const tab = createTab()
    expect(closeNoteOf(tab.store)).toBeNull()
  })
})

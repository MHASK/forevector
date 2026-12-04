/**
 * Forevector: agent runs' branches in the app. `appAgentBranchHost` binds the run flow
 * (`../flow.ts`) to the app's branch lifecycle (`versions/app`), and `branchEditorBehind` opens a
 * branch's document behind the tab in front, so an agent's work never moves the person's tab,
 * page, viewport or selection (B's `openBranch` brings the branch to the front, which only a
 * person's own act does: Take over, Watch).
 */
import type { EditorStore } from '@/app/editor/session'
import { branches } from '@/app/forevector/versions/app'
import {
  branchOfDeviceCopyKey,
  deviceCopies,
  deviceCopyKeeper
} from '@/app/forevector/versions/app/device-copies'
import { showBranchIn, tabShowingBranch } from '@/app/forevector/versions/app/tabs'
import { branchesOf } from '@/app/forevector/versions/model'
import type { Branch, BranchId } from '@/app/forevector/versions/types'
import { useWorkStore } from '@/app/forevector/work/use'
import { openStorageDocumentInNewTab, readFigBytes } from '@/app/tabs'
import { reusableTabStore, showImportedGraph } from '@/app/tabs/open/show'

import type { AgentBranchHost } from '../flow'

function branchOf(id: BranchId): Branch {
  const branch = branchesOf(useWorkStore().snapshot.value).get(id)
  if (!branch) throw new Error(`No branch ${id}`)
  return branch
}

/** The editor of the branch's document: the tab showing it, else a new tab behind the front one. */
export async function branchEditorBehind(branch: Branch): Promise<EditorStore> {
  const open = tabShowingBranch(branch.id)
  if (open) return open
  if (branch.docKey && branchOfDeviceCopyKey(branch.docKey)) {
    const copy = await deviceCopies().get(branch.id)
    if (!copy) throw new Error('This device does not hold the branch’s copy')
    const graph = await readFigBytes(copy.bytes, copy.name)
    const { store } = reusableTabStore({ activate: false })
    store.state.documentName = copy.name
    await showImportedGraph(
      store,
      graph,
      () => {
        store.setKeptDocumentSource(
          deviceCopyKeeper(branch.id, () => ({
            name: store.state.documentName,
            kind: store.state.documentKind
          }))
        )
      },
      undefined,
      { activate: false }
    )
    showBranchIn(store, branch.id)
    return store
  }
  if (!branch.docKey || !branch.docPlace) throw new Error('The branch has no document yet')
  const store = await openStorageDocumentInNewTab(
    { id: branch.docKey, name: branch.name, updatedAt: new Date().toISOString() },
    { ...branch.docPlace },
    { activate: false }
  )
  showBranchIn(store, branch.id)
  return store
}

export const appAgentBranchHost: AgentBranchHost<EditorStore> = {
  startBranch: (taskId, { fileKey, author }) =>
    branches.startTaskBranch(taskId, { fileKey, author, open: false }),

  async openBranch(branchId, show) {
    if (show === 'background') return branchEditorBehind(branchOf(branchId))
    await branches.openBranch(branchId)
    const store = tabShowingBranch(branchId)
    if (!store) throw new Error('The branch did not open')
    return store
  },

  requestReview: (branchId, { note, author }) =>
    branches.requestBranchReview(branchId, { note, author }),

  changeSet: async (branchId) => (await branches.compareBranch(branchId)).changes,

  close: (branchId) => branches.closeTaskBranch(branchId)
}

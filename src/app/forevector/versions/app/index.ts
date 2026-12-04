/**
 * Forevector: branches in the app. `branches` is the lifecycle the branch menu, the review screens
 * and agents call (`lifecycle.ts`), over the app's work store, this device's snapshots, its tabs
 * and storage, and the engine. `startBranches` runs while the editor is open: it arms the
 * auto-branch on each file's main once its tab's document is in or a save gives it a place of its
 * own, marks tabs that show a branch's stored document, and stamps each branch's last edit, at
 * most once a minute.
 */
import { watch } from 'vue'

import { messageStores } from '@open-pencil/vue/i18n'

import { resolveDocumentIdentity } from '@/app/document/identity'
import type { EditorStore } from '@/app/editor/session'
import { addCloseNote } from '@/app/forevector/close-note'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import { useWorkStore } from '@/app/forevector/work/use'
import { getTabsSnapshot, onTabDocumentReplaced } from '@/app/tabs'

import { diskPathOf } from '../agents/branch-target'
import { createBranchLifecycle, type BranchLifecycle } from '../lifecycle'
import { branchesOf, branchOfDocument, EDIT_STAMP_INTERVAL_MS } from '../model'
import { versionsEngine } from '../ports'
import { snapshotStore } from '../snapshots'
import type { BranchId } from '../types'
import { armAutoBranch, branchesOnEdit, type AutoBranchDeps } from './auto'
import { onTabDocumentIn } from './document-in'
import { appBranchDocuments, rememberMain } from './documents'
import { startFileKeyMoves } from './file-keys'
import { appForkHost } from './fork-host'
import { onDocumentPlaced } from './placed'
import { announceBranch, roomPersonName } from './room-branches'
import { branchShownIn, branchTabs, forgetTab, mainKeyOf, showBranchIn } from './tabs'

const lifecycle = createBranchLifecycle({
  store: useWorkStore,
  snapshots: snapshotStore,
  documents: () => appBranchDocuments,
  engine: () => versionsEngine
})

/** Tells a peer-to-peer room's members how a branch of its document now is, in the background. */
function announce(id: BranchId) {
  announceBranch(useWorkStore(), id).catch((error: unknown) => {
    console.warn('[Versions] Could not tell the room about the branch', error)
  })
}

/** The lifecycle, telling main's peer-to-peer room what changed for the branches made in it. */
export const branches: BranchLifecycle = {
  ...lifecycle,
  async startTaskBranch(taskId, options) {
    const branch = await lifecycle.startTaskBranch(taskId, options)
    announce(branch.id)
    return branch
  },
  async requestBranchReview(id, options) {
    const round = await lifecycle.requestBranchReview(id, options)
    announce(id)
    return round
  },
  async mergeBranch(id, pick) {
    const outcome = await lifecycle.mergeBranch(id, pick)
    if (outcome.merged) announce(id)
    return outcome
  },
  async closeTaskBranch(id) {
    await lifecycle.closeTaskBranch(id)
    announce(id)
  }
}

const autoDeps: AutoBranchDeps = {
  work: useWorkStore,
  lifecycle: () => branches,
  host: appForkHost,
  personName: roomPersonName
}

/** Stamps a branch's last edit, at most once a minute, while its tab takes edits. */
function followEdits(store: EditorStore, branch: BranchId): () => void {
  let stamped = 0
  return watch(
    () => store.hasUnsavedChanges(),
    (dirty) => {
      if (!dirty || Date.now() - stamped < EDIT_STAMP_INTERVAL_MS) return
      stamped = Date.now()
      useWorkStore()
        .updateBranch(branch, { edited: true })
        .catch(() => undefined)
    }
  )
}

/**
 * The line the close confirmation adds for a tab on an open branch: its work reaches the file
 * only by merge. The confirmation asks only as it did before, for unsaved changes.
 */
function unmergedNote(document: object): string | null {
  const shown = [...branchTabs.value].find(([store]) => store === document)?.[1]
  const branch = shown ? branchesOf(useWorkStore().snapshot.value).get(shown) : undefined
  if (branch?.state !== 'open') return null
  const t = messageStores['work/versions'].get()
  const line = diskPathOf(branch.fileKey) ? t.closeOnBranch : t.closeOnBranchMain
  return line({ branch: branch.name })
}

/** Runs branches in the open editor; the returned stop ends it. */
export function startBranches(): () => void {
  const armed = new Map<EditorStore, () => void>()
  const followed = new Map<EditorStore, () => void>()
  const disarm = (store: EditorStore) => {
    armed.get(store)?.()
    armed.delete(store)
  }
  const unfollow = (store: EditorStore) => {
    followed.get(store)?.()
    followed.delete(store)
  }

  /** A file opened from a handle goes by its key once known; main is remembered under it. */
  function learnKey(store: EditorStore) {
    if (!store.getSourceIdentity().handle) return
    const learn = async () => {
      await resolveDocumentIdentity(store)
      const key = mainKeyOf(store)
      if (key && armed.has(store)) rememberMain(key, store)
    }
    learn().catch((error: unknown) => {
      console.warn('[Versions] Could not learn the file’s key', error)
    })
  }

  const moves = startFileKeyMoves(useWorkStore)
  const stopNote = addCloseNote(unmergedNote)
  /** Arms the auto-branch on a tab whose document is in, or was just given a place of its own. */
  function arm(store: EditorStore) {
    disarm(store)
    learnKey(store)
    // A branch's stored document opened from anywhere, as Home or a link, is that branch.
    const copy = store.getStorageBinding()
      ? branchOfDocument(useWorkStore().snapshot.value, taskFileKey(store))
      : null
    if (copy && !branchShownIn(store)) showBranchIn(store, copy.id)
    if (!branchesOnEdit(store)) return
    const key = mainKeyOf(store)
    if (key) rememberMain(key, store)
    armed.set(store, armAutoBranch(store, autoDeps))
  }
  // Once a tab's document is in, as an agent's tab behind too, not once it is drawn: an agent's
  // edits to a file nobody has looked at yet branch as everyone's do.
  const shown = onTabDocumentIn(arm)
  // A draft saved to a file, or a new document saved to Cloud or storage, branches from its next
  // edit, as it would once opened from there. A branch's tab saved to a new place is that
  // document now, not the branch, which keeps what it had.
  const placed = onDocumentPlaced((store) => {
    if (branchShownIn(store)) {
      unfollow(store)
      forgetTab(store)
    }
    arm(store)
  })
  const replaced = onTabDocumentReplaced((store) => {
    disarm(store)
    unfollow(store)
    forgetTab(store)
  })
  const stopFollowing = watch(
    branchTabs,
    (tabs) => {
      for (const [store, branch] of tabs) {
        if (!followed.has(store)) followed.set(store, followEdits(store, branch))
      }
    },
    { immediate: true }
  )
  // A closed tab lets go of what watched it.
  const stopPruning = watch(getTabsSnapshot, (tabs) => {
    const open = new Set(tabs.map((tab) => tab.store))
    for (const store of [...armed.keys(), ...followed.keys()]) {
      if (open.has(store)) continue
      disarm(store)
      unfollow(store)
      forgetTab(store)
    }
  })

  return () => {
    moves()
    stopNote()
    placed.off()
    shown.off()
    replaced.off()
    stopFollowing()
    stopPruning()
    for (const stop of [...armed.values(), ...followed.values()]) stop()
    armed.clear()
    followed.clear()
  }
}

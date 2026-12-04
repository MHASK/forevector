/**
 * Forevector: what a tab whose file is in a git folder keeps while it is open: the repository and
 * branch it is in (for the file header), whether the folder matches its last commit, outside
 * changes to the folder, the checkpoint clock, and who edited since the last commit. A session
 * starts when a tab's binding becomes a git folder and stops when it no longer is or the tab
 * closes (`startGitStorage`). Sessions are found by the file's folder, which only one tab holds.
 */
import { shallowRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { roomForStore } from '@/app/collab/rooms'
import type { EditorStore } from '@/app/editor/session'
import { reloadStorageDocumentInTab } from '@/app/tabs'
import { getTabsSnapshot } from '@/app/tabs/state'
import { IS_TAURI } from '@/constants'

import { gitFolderOf, isGitBinding } from './binding'
import { checkpointMinutes, createCheckpointClock } from './checkpoints'
import { trackCoAuthors } from './coauthors'
import { wroteChanges } from './folder'
import { gitIdentity, gitOpen, gitStatus, watchGitFolder } from './native'
import { createOutsideChanges } from './outside'
import { checkpointDue, sessions, type GitSession } from './registry'
import type { GitRepoInfo, GitSignature } from './schema'

/** How long saves pause before the folder is checked against its last commit. */
const STATUS_SETTLE_MS = 1500

function startSession(store: EditorStore, dir: string): GitSession {
  const repo = shallowRef<GitRepoInfo | null>(null)
  const committed = shallowRef<boolean | null>(null)
  const identity = shallowRef<GitSignature | null>(null)
  let saving: Promise<void> | null = null
  let finishSave: () => void = () => undefined
  let stopped = false
  let checkTimer: ReturnType<typeof setTimeout> | undefined
  let unwatch: (() => void) | undefined
  let watching = false

  const outside = createOutsideChanges({
    tab: () => ({
      unsaved: store.hasUnsavedChanges(),
      inRoom: roomForStore(store) !== undefined,
      saving: saving !== null
    }),
    reload: () => reloadStorageDocumentInTab(store),
    saved: () => saving ?? Promise.resolve()
  })
  const clock = createCheckpointClock(() => checkpointMinutes.value)
  const coAuthors = trackCoAuthors(store, () => identity.value?.name ?? null)

  async function checkFolder() {
    try {
      committed.value = (await gitStatus(dir)).clean
    } catch {
      committed.value = null
    }
  }

  /** Checks the folder once saves pause, rather than after each of them. */
  function checkSoon() {
    clearTimeout(checkTimer)
    checkTimer = setTimeout(() => void checkFolder(), STATUS_SETTLE_MS)
  }

  async function startWatching() {
    try {
      const stop = await watchGitFolder(dir, () => outside.changed())
      if (stopped) stop()
      else unwatch = stop
    } catch (error) {
      // The folder may not be there yet, as for a file whose first save is on its way; the next
      // save tries again.
      console.debug('[Git] Not watching the folder yet', errorMessage(error))
    } finally {
      watching = false
    }
  }

  /** Watches the folder for outside changes once it exists: a file just saved there may not yet. */
  function ensureWatching() {
    if (unwatch || watching || stopped) return
    watching = true
    void startWatching()
  }

  async function refresh() {
    ensureWatching()
    try {
      const [info, who] = await Promise.all([gitOpen(dir), gitIdentity(dir)])
      if (stopped) return
      repo.value = info
      identity.value = who
    } catch (error) {
      console.warn('[Git] Could not read the repository', errorMessage(error))
    }
    await checkFolder()
  }

  // A checkout or a commit made in a terminal shows when the window comes back.
  const onFocus = () => void refresh()

  const session: GitSession = {
    store,
    dir,
    repo,
    committed,
    identity,
    outside,
    clock,
    coAuthors,
    beginSave() {
      const done = new Promise<void>((resolve) => {
        finishSave = resolve
      })
      saving = done
      return () => {
        if (saving === done) saving = null
        finishSave()
      }
    },
    afterSave(result) {
      ensureWatching()
      outside.dismiss()
      if (!wroteChanges(result)) return
      committed.value = false
      checkSoon()
      if (clock.note(Date.now())) checkpointDue(session)
    },
    afterCommit() {
      clock.reset()
      coAuthors.reset()
      void refresh()
    },
    refresh,
    stop() {
      stopped = true
      clearTimeout(checkTimer)
      coAuthors.stop()
      unwatch?.()
      window.removeEventListener('focus', onFocus)
    }
  }

  window.addEventListener('focus', onFocus)
  void refresh()
  return session
}

/**
 * Keeps a session for every tab whose file is in a git folder, desktop only; returns the stop.
 * Nothing runs for any other file.
 */
export function startGitStorage(): () => void {
  if (!IS_TAURI) return () => undefined
  const held = new Map<EditorStore, GitSession>()

  function drop(store: EditorStore) {
    const session = held.get(store)
    if (!session) return
    session.stop()
    held.delete(store)
    if (sessions.get(session.dir) === session) sessions.delete(session.dir)
  }

  const stop = watch(
    () =>
      // Reads the tab list and each binding, so a tab opened, closed or moved is seen.
      getTabsSnapshot().flatMap((tab) => {
        if (tab.kind !== 'document') return []
        const binding = tab.store.getStorageBinding()
        return isGitBinding(binding) ? [[tab.store, gitFolderOf(binding)] as const] : []
      }),
    (entries) => {
      const wanted = new Map(entries)
      for (const store of held.keys()) {
        if (wanted.get(store) !== held.get(store)?.dir) drop(store)
      }
      for (const [store, dir] of wanted) {
        if (held.has(store)) continue
        const session = startSession(store, dir)
        held.set(store, session)
        sessions.set(dir, session)
      }
    },
    { immediate: true }
  )

  return () => {
    stop()
    for (const store of held.keys()) drop(store)
  }
}

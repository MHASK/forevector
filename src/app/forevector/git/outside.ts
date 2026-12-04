/**
 * Forevector: a git folder changed on disk by someone other than this app, such as an agent
 * editing a frame file or a `git pull` in a terminal. A tab with nothing unsaved, and not in a
 * live room, reloads the file at once. Otherwise the tab keeps what is on screen and its header
 * says "Changed on disk · Reload", quietly, until the person reloads or saves over it.
 *
 * While the prompt shows, autosave leaves the folder alone, so the outside change is not written
 * over unseen; Save writes over it on purpose.
 *
 * Phase 1 reloads the whole document, as the `.fig` watcher does; merging the outside change in
 * semantically (one attributed edit, live edits kept) is phase 2 (`plans/git-storage.md` §4.3).
 */
import { shallowRef, type ShallowRef } from 'vue'

export type OutsideChangeAction = 'reload' | 'prompt' | 'wait'

export interface OutsideChangeTab {
  /** The tab has edits not written to the folder yet. */
  readonly unsaved: boolean
  /** The tab is in a live room, whose document is everyone's: never replaced from one disk. */
  readonly inRoom: boolean
  /** A save of this tab is writing the folder now. */
  readonly saving: boolean
}

/** What a tab does when its folder changed on disk. */
export function outsideChangeAction(tab: OutsideChangeTab): OutsideChangeAction {
  if (tab.saving) return 'wait'
  return tab.unsaved || tab.inRoom ? 'prompt' : 'reload'
}

export interface OutsideChangeDeps {
  readonly tab: () => OutsideChangeTab
  /** Reads the folder again into the tab. */
  readonly reload: () => Promise<void>
  /** Resolves once the save writing now is done. */
  readonly saved: () => Promise<unknown>
}

export interface OutsideChanges {
  /** The folder changed on disk and the tab kept what it shows. */
  readonly pending: Readonly<ShallowRef<boolean>>
  /** The watcher saw a change. */
  changed(): void
  /** The person asked to reload, or a reload is due: reads the folder again. */
  reload(): Promise<void>
  /** The tab wrote the folder over the change, which is gone now. */
  dismiss(): void
}

export function createOutsideChanges(deps: OutsideChangeDeps): OutsideChanges {
  const pending = shallowRef(false)
  let reloading: Promise<void> | null = null

  async function reload(): Promise<void> {
    if (reloading) return reloading
    reloading = (async () => {
      try {
        await deps.reload()
        pending.value = false
      } finally {
        reloading = null
      }
    })()
    return reloading
  }

  function changed(): void {
    switch (outsideChangeAction(deps.tab())) {
      case 'reload':
        reload().catch((error: unknown) => {
          pending.value = true
          console.warn('[Git] Could not reload the file after it changed on disk', error)
        })
        return
      case 'prompt':
        pending.value = true
        return
      case 'wait':
        // The save may have written over the change; what the folder holds now is unknown, so
        // the person is asked rather than the tab reloaded.
        void deps
          .saved()
          .catch(() => undefined)
          .finally(() => {
            pending.value = true
          })
    }
  }

  return {
    pending,
    changed,
    reload,
    dismiss: () => {
      pending.value = false
    }
  }
}

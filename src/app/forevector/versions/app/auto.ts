/**
 * Forevector: a file is edited live together, or branched without ceremony, by where it is
 * (user, 2026-12-04: "Live together").
 *
 * - **Shared files edit main live.** A document in a room, a peer-to-peer live room or a Cloud
 *   document's room, is shared: everyone there, person or Live-mode agent, edits main together.
 *   Its first edit makes no branch and the tab never leaves the room, whoever is present now.
 * - **Branches only on purpose** in a shared file: "Start a branch" in the branch menu, or an
 *   agent run in Suggest mode (its hidden copy) or Own copy, which make their branches themselves.
 * - **Files edited alone** branch silently per task, as before. The first local edit to the main
 *   of a device file, a draft, or a stored document in no room, the person's or a Live agent's in
 *   that tab, makes the quick task "Edits to <file> · <person> · <date>" and its branch, and the
 *   edit lands there; that main changes only by merge.
 *
 * How, for a file edited alone: the graph tells change observers about each change before it
 * happens (`edits.ts`), so at the first local edit main is still as it was. In that moment,
 * before the edit changes anything:
 * - main as it is is copied: the branch's base;
 * - a room the tab was in and left keeps main as it was (`holdRoomEdits`);
 * - the tab's save target moves off main to the branch, through a document keeper whose saves
 *   wait until the branch exists, and the tab saves continuously from then on.
 * The edit then happens in the tab, which is the branch from here on. The quick task and its
 * branch follow: a stored main's branch is the tab saved as a new document beside main (a Cloud
 * one has its own room, which opening it joins); any other branch is a device copy. A draft main
 * stays in Drafts as it was. A tab that joins a room before its first edit stays armed but lets
 * every edit through while it is in one, so leaving the room and editing alone branches again.
 *
 * Limits:
 * - A device file's base is its file as it is on disk; a main whose pages were not all loaded yet
 *   takes its base from where it is kept rather than the copy, which would lack them.
 * - If making the branch fails, the tab goes back to main, so no edit is lost; the edit then lands
 *   on main, and the tab stays unarmed until it opens again.
 */
import { exportFigFile } from '@open-pencil/core/io/formats/fig'
import type { DocumentKind } from '@open-pencil/scene-graph'
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import type { EditorStore } from '@/app/editor/session'
import { isGitBinding } from '@/app/forevector/git/binding'
import { taskSpaceOf } from '@/app/forevector/work/tasks/view/target'
import type { FileKey, SpaceId, WorkStore } from '@/app/forevector/work/types'
import type { StorageDocumentBinding } from '@/app/integrations/storage/types'
import { toast } from '@/app/shell/ui'
import { createCanvasId } from '@/app/storage/id'

import type { BranchDocument, BranchLifecycle } from '../lifecycle'
import type { BranchId } from '../types'
import { deviceCopyKeeper, deviceCopyKey } from './device-copies'
import { rememberMain } from './documents'
import { onFirstLocalEdit, type BeforeEdit } from './edits'
import { holdRoomEdits } from './hold'
import { mainKeyOf, showBranchIn } from './tabs'

/** The room a tab is in: its id, and whether it is a Cloud document's own. */
export interface MainRoom {
  readonly id: string
  readonly cloud: boolean
}

/** Main as the tab knew it at the edit: what it is and where it lives. */
export interface MainAtEdit {
  readonly fileKey: FileKey
  readonly name: string
  readonly kind: DocumentKind
  /** The space its tasks live in. */
  readonly space: SpaceId
  readonly path: string | null
  readonly handle: FileSystemFileHandle | null
  readonly binding: StorageDocumentBinding | null
  /** The tab's recovery copy: a draft's own document. */
  readonly recoveryId: string
}

/** What the auto-branch reads and does outside the tab: rooms, storage, and Drafts (`fork-host.ts`). */
export interface ForkHost {
  /** The room the tab is in now; a tab in one edits main live and never branches on edit. */
  roomOf(store: EditorStore): MainRoom | null
  /** Saves the tab as a new stored document beside main: the branch's document. */
  storeBranch(store: EditorStore, main: MainAtEdit): Promise<BranchDocument>
  /** Main's bytes where it is kept: its file, stored copy or recovery copy. */
  readMain(main: MainAtEdit): Promise<Uint8Array>
  /**
   * Starts keeping a draft main in Drafts, called at the edit, before the tab lets go of the
   * draft's copy; the returned function puts the copy back with main's bytes.
   */
  keepDraft(main: MainAtEdit): (bytes: Uint8Array) => Promise<void>
}

export interface AutoBranchDeps {
  readonly work: () => WorkStore
  readonly lifecycle: () => BranchLifecycle
  readonly host: ForkHost
  /** The person's name in the quick task's title. */
  readonly personName?: () => string
  readonly now?: () => number
}

/** The quick task's title, in the person's language: "Edits to Landing · Ana · Dec 3". */
export function quickTaskTitle(file: string, person: string, at: number): string {
  const date = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(at)
  return messageStores['work/versions'].get().quickTaskTitle({ file, person, date })
}

/**
 * Whether a tab shows a file's main, which the auto-branch takes edits off: not a branch, and
 * not a document another page keeps, as an embedding host's or a branch's own copy.
 */
export function branchesOnEdit(store: EditorStore): boolean {
  if (mainKeyOf(store) === null) return false
  const kept =
    store.hasWritableSource() &&
    !store.getStorageBinding() &&
    !store.getDocumentFilePath() &&
    !store.getSourceIdentity().handle
  return !kept
}

/** A device file's main: its file on disk is main, whatever the tab held before the edit. */
function onDisk(main: MainAtEdit): boolean {
  return !main.binding && Boolean(main.path || main.handle)
}

/** A draft: its recovery copy is its only home. */
function isDraft(main: MainAtEdit): boolean {
  return !main.binding && !main.path && !main.handle
}

/** Arms the auto-branch on a tab showing a file's main; returns the stop. */
export function armAutoBranch(store: EditorStore, deps: AutoBranchDeps): () => void {
  const now = deps.now ?? Date.now
  const { host } = deps

  function mainAtEdit(): MainAtEdit | null {
    const fileKey = mainKeyOf(store)
    if (!fileKey) return null
    const identity = store.getSourceIdentity()
    return {
      fileKey,
      name: store.state.documentName,
      kind: store.state.documentKind,
      space: taskSpaceOf(store, deps.work().snapshot.value),
      path: store.getDocumentFilePath() ?? identity.path,
      handle: identity.handle,
      binding: store.getStorageBinding(),
      recoveryId: store.getRecoveryId()
    }
  }

  async function baseBytes(main: MainAtEdit, before: BeforeEdit): Promise<Uint8Array> {
    if (onDisk(main) || before.pending) return host.readMain(main)
    return exportFigFile(before.graph, { documentName: main.name })
  }

  async function makeBranch(
    main: MainAtEdit,
    before: BeforeEdit,
    keepDraft: ((bytes: Uint8Array) => Promise<void>) | null,
    settle: (id: BranchId | null) => void
  ) {
    const work = deps.work()
    const bytes = await baseBytes(main, before)
    // Drafts list main as it was, with its branch beside it.
    if (keepDraft) await keepDraft(bytes)
    const person = deps.personName?.() ?? work.actor.user
    const task = await work.createTask({
      space: main.space,
      title: quickTaskTitle(main.name, person, now()),
      status: 'in_progress',
      assignees: [work.actor.user],
      target: { fileKey: main.fileKey, label: main.name }
    })
    // A main in a git folder branches to a device copy, as a device file does (forevector/git).
    const stored = main.binding !== null && !isGitBinding(main.binding)
    const branch = await deps.lifecycle().startTaskBranch(task.id, {
      fileKey: main.fileKey,
      main: { bytes, name: main.name, kind: main.kind },
      document: stored
        ? () => host.storeBranch(store, main)
        : async (made) => ({ docKey: deviceCopyKey(made.id), docPlace: null }),
      open: false
    })
    showBranchIn(store, branch.id)
    settle(stored ? null : branch.id)
    await work.updateBranch(branch.id, { edited: true })
  }

  /** Puts the tab back on main when no branch could be made, so its edits are not lost. */
  function backToMain(main: MainAtEdit) {
    if (main.binding) store.setStorageDocumentSource(main.binding, main.name)
    else if (main.path || main.handle) {
      store.setDocumentSource(
        `${main.name}.fig`,
        'fig',
        main.handle ?? undefined,
        main.path ?? undefined
      )
    } else void store.adoptRecoverySnapshot(main.recoveryId).catch(() => undefined)
    store.markDocumentChanged()
  }

  function fork(before: BeforeEdit) {
    // A page that frames the app keeps its document only once it came in (`io/embedder.ts`), after
    // this was armed: such a document is saved by that page, never branched.
    if (!branchesOnEdit(store)) return
    const main = mainAtEdit()
    if (!main) return
    // Before the edit: a room the tab was in and left keeps main as it was.
    holdRoomEdits(store, before.graph)
    rememberMain(main.fileKey, store)
    const keepDraft = isDraft(main) ? host.keepDraft(main) : null
    let settle: (id: BranchId | null) => void = () => undefined
    let fail: (error: unknown) => void = () => undefined
    const target = new Promise<BranchId | null>((resolve, reject) => {
      settle = resolve
      fail = reject
    })
    // Saves wait for the branch; a branch that cannot be made hands the tab back to main.
    void target.catch(() => undefined)
    store.setKeptDocumentSource(
      deviceCopyKeeper(target, () => ({
        name: store.state.documentName,
        kind: store.state.documentKind
      }))
    )
    store.state.autosaveEnabled = true
    store.state.roomKeepsEdits = false
    // Outside the edit: give the tab a recovery copy of its own, since a draft's is main's.
    queueMicrotask(() => {
      void store.adoptRecoverySnapshot(createCanvasId()).catch(() => undefined)
      store.markDocumentChanged()
    })
    makeBranch(main, before, keepDraft, settle).catch((error: unknown) => {
      fail(error)
      console.warn('[Versions] Could not branch the file; edits go to main', error)
      backToMain(main)
      toast.error(errorMessage(error))
    })
  }

  // A shared file edits main live: in any room, main's or a branch's own, no edit branches.
  return onFirstLocalEdit(store, fork, () => host.roomOf(store) !== null)
}

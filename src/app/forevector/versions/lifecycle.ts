/**
 * Forevector: a branch's life, from its task starting to its merge or close (plans:
 * `versions-build.md`, Decisions). It ties the work store's records, this device's snapshots, the
 * branch documents and the engine together; each of those is given (`BranchLifecycleDeps`), so
 * the same rules run in the app (`app.ts`) and in tests with fakes.
 *
 * - Start: a task's branch is made from main as it is now. Main's bytes become the base snapshot,
 *   and a copy of them the branch document, which then opens.
 * - Request review: the branch's head becomes round n's snapshot, with its churn, and the task
 *   goes In review.
 * - Merge: the gates first (a person approved the latest round, nobody asked for changes, the
 *   merger is a person), then base, main now and the branch head go through the engine's
 *   three-way diff and merge plan; with no unresolved conflict the plan is applied to main as one
 *   undo step, main is saved and named as a version where it keeps versions (a Cloud document),
 *   main as the merge left it is kept on this device (the local version entry every file gets),
 *   and the branch is recorded merged with both; the task is Done.
 * - Close: the branch is recorded closed and the task Canceled; its document is kept.
 *
 * Snapshots are `.fig` bytes, kept on this device alone (`snapshots.ts`).
 */
import type { DocumentKind, SceneGraph } from '@open-pencil/scene-graph'

import type { FileKey, Task, TaskId, WorkStore } from '@/app/forevector/work/types'

import type { ChangeSet, MergeEditor, MergePlan, MergeResult, MergeSelection } from './engine/types'
import { newProblems } from './engine/validate'
import { branchName, branchesOf, mergeBlocks } from './model'
import type { VersionsEngine } from './ports'
import { recordChurn } from './ports'
import { ROUND_PIECES_MAX } from './schema'
import {
  baseSnapshotKey,
  mergeBeforeSnapshotKey,
  mergedSnapshotKey,
  roundSnapshotKey,
  type SnapshotStore
} from './snapshots'
import type {
  Branch,
  BranchAuthor,
  BranchId,
  Churn,
  DocPlace,
  MergeBlock,
  Round,
  SnapshotRef
} from './types'

/** A document's bytes as a `.fig`, with what to call it and what kind it is. */
export interface DocumentBytes {
  readonly bytes: Uint8Array
  readonly name: string
  readonly kind: DocumentKind
}

/** Main opened for a merge: its editor, which records the merge as one undo step, and its save. */
export interface MainForMerge {
  readonly editor: MergeEditor
  /** Saves main where it lives, once the merge is in. */
  save(): Promise<void>
  /** Names main's version where the file keeps versions; null where it does not. */
  saveVersion(label: string): Promise<string | null>
  /** Lets go of main once the merge is recorded, as a room joined only for it. */
  release?(): Promise<void>
}

/** Where branch documents are kept and opened: the app's tabs and storage, or a test's fake. */
export interface BranchDocuments {
  /** Main as it is now: its open tab's document, else its file or stored copy. */
  mainBytes(fileKey: FileKey): Promise<DocumentBytes>
  /**
   * Makes the branch's document from `main`, stored the way main is: its file key, and where a
   * stored document is (null for a device copy).
   */
  createBranchDocument(branch: Branch, main: DocumentBytes): Promise<BranchDocument>
  /** The branch as it is now: its open tab's document, saved first, else its stored copy. */
  branchBytes(branch: Branch): Promise<DocumentBytes>
  /** A snapshot's or document's bytes as a whole graph, every page loaded. */
  readGraph(document: DocumentBytes): Promise<SceneGraph>
  openBranch(branch: Branch): Promise<void>
  openMain(fileKey: FileKey): Promise<void>
  /** Opens main for a merge. */
  mainForMerge(fileKey: FileKey): Promise<MainForMerge>
}

export interface BranchLifecycleDeps {
  readonly store: () => WorkStore
  readonly snapshots: () => SnapshotStore
  readonly documents: () => BranchDocuments
  readonly engine: () => VersionsEngine
}

export interface StartOptions {
  /** Main's file key; the task's target file unless given. */
  readonly fileKey?: FileKey
  readonly author?: BranchAuthor
  /** Opens the branch once it is made; true unless given. */
  readonly open?: boolean
  /**
   * Main's bytes as they were before the edit that started the branch, when an edit did (the
   * auto-branch); read from main when not given.
   */
  readonly main?: DocumentBytes
  /**
   * Makes the branch's document some other way than from `main`, as the auto-branch does with
   * the tab that took the edit, which becomes the branch: given the new branch.
   */
  readonly document?: (branch: Branch) => Promise<BranchDocument>
}

/** Where a branch's document is: its file key, and where a stored one lives (null on a device). */
export interface BranchDocument {
  readonly docKey: FileKey
  readonly docPlace: DocPlace | null
  /** The branch's own live room, for a branch of a document in a peer-to-peer room. */
  readonly room?: string | null
  /** Main's peer-to-peer room, which is main (`Branch.mainRoom`). */
  readonly mainRoom?: string | null
}

/** The three sides of a branch's diff, as whole graphs, and the engine's change set. */
export interface BranchComparison {
  readonly changes: ChangeSet
  readonly base: SceneGraph
  readonly main: SceneGraph
  readonly branch: SceneGraph
}

export type MergeOutcome =
  | { readonly merged: true; readonly plan: MergePlan; readonly result: MergeResult }
  | {
      readonly merged: false
      readonly blocks: readonly MergeBlock[]
      readonly plan: MergePlan | null
      readonly result: MergeResult | null
    }

export type MergePick = MergeSelection & { readonly author?: BranchAuthor }

const PERSON: BranchAuthor = { kind: 'person' }

/** The name of the version a merge saves on main. */
export function mergedVersionLabel(task: Pick<Task, 'title' | 'handle'>): string {
  return `Merged: ${task.title} (${task.handle})`
}

export function createBranchLifecycle(deps: BranchLifecycleDeps) {
  const store = () => deps.store()

  function branchOf(id: BranchId): Branch {
    const branch = branchesOf(store().snapshot.value).get(id)
    if (!branch) throw new Error(`No branch ${id}`)
    return branch
  }

  function taskOf(id: TaskId): Task {
    const task = store().snapshot.value.tasks.get(id)
    if (!task) throw new Error(`No task ${id}`)
    return task
  }

  /** Keeps `bytes` as this device's snapshot under `key`, and the ref the records name it by. */
  async function keep(key: string, bytes: Uint8Array): Promise<SnapshotRef> {
    await deps.snapshots().put(key, bytes)
    return { key, device: store().actor.device, at: Date.now() }
  }

  async function snapshotBytes(ref: SnapshotRef, name: string, kind: DocumentKind) {
    const bytes = await deps.snapshots().get(ref.key)
    if (!bytes) throw new Error(`This device does not hold snapshot ${ref.key}`)
    return { bytes, name, kind }
  }

  /** Main as a merge left it, kept on this device as the merge's local version entry. */
  async function keepMerged(branch: Branch): Promise<SnapshotRef> {
    const main = await deps.documents().mainBytes(branch.fileKey)
    return keep(mergedSnapshotKey(branch.id), main.bytes)
  }

  /**
   * Forevector (S): main just before a merge, kept on this device as the version history's way
   * back past it ("Before merging: <task>"). A merge goes ahead without it.
   */
  async function keepBefore(branch: Branch): Promise<void> {
    try {
      const main = await deps.documents().mainBytes(branch.fileKey)
      await keep(mergeBeforeSnapshotKey(branch.id), main.bytes)
    } catch (error) {
      console.warn('[Versions] Could not keep main as it was before the merge', error)
    }
  }

  /** Base, main now and the branch head, read and compared by the engine. */
  async function compare(branch: Branch): Promise<BranchComparison> {
    if (!branch.base) throw new Error(`Branch ${branch.id} has no base yet`)
    const documents = deps.documents()
    const head = await documents.branchBytes(branch)
    const [base, main, current] = await Promise.all([
      snapshotBytes(branch.base, head.name, head.kind).then((bytes) => documents.readGraph(bytes)),
      documents.mainBytes(branch.fileKey).then((bytes) => documents.readGraph(bytes)),
      documents.readGraph(head)
    ])
    const engine = deps.engine()
    const changes = engine.diff(
      engine.snapshot(base),
      engine.snapshot(main),
      engine.snapshot(current)
    )
    return { changes, base, main, branch: current }
  }

  /** The churn of `head` against the branch's base and the pieces it changed. */
  async function churnOf(
    branch: Branch,
    head: DocumentBytes
  ): Promise<{ churn: Churn; pieceIds: string[] | null }> {
    if (!branch.base) return { churn: branch.churn ?? { added: 0, removed: 0 }, pieceIds: null }
    const documents = deps.documents()
    const base = await documents.readGraph(await snapshotBytes(branch.base, head.name, head.kind))
    const engine = deps.engine()
    const baseSnapshot = engine.snapshot(base)
    const changes = engine.diff(
      baseSnapshot,
      baseSnapshot,
      engine.snapshot(await documents.readGraph(head))
    )
    return {
      churn: recordChurn(changes.totals.churn),
      pieceIds: changes.pieces.map((piece) => piece.id).slice(0, ROUND_PIECES_MAX)
    }
  }

  return {
    /**
     * Starts a task's branch from main as it is now, or opens the open one it has. The task moves
     * to In progress.
     */
    async startTaskBranch(taskId: TaskId, options: StartOptions = {}): Promise<Branch> {
      const task = taskOf(taskId)
      const documents = deps.documents()
      const owned = task.branch ? branchesOf(store().snapshot.value).get(task.branch) : undefined
      if (owned?.state === 'open') {
        if (options.open ?? true) await documents.openBranch(owned)
        return owned
      }
      const fileKey = options.fileKey ?? task.target?.fileKey
      if (!fileKey) throw new Error(`Task ${taskId} names no file to branch`)
      const main = options.main ?? (await documents.mainBytes(fileKey))
      const taken = [...branchesOf(store().snapshot.value).values()]
        .filter((branch) => branch.fileKey === fileKey)
        .map((branch) => branch.name)
      const made = await store().createBranch({
        taskId,
        fileKey,
        docKey: null,
        name: branchName(task.title, taken),
        author: options.author ?? PERSON
      })
      const base = await keep(baseSnapshotKey(made.id), main.bytes)
      await store().updateBranch(made.id, { base })
      const document = options.document
        ? await options.document(branchOf(made.id))
        : await documents.createBranchDocument(branchOf(made.id), main)
      await store().updateBranch(made.id, document)
      if (task.status === 'backlog') await store().updateTask(taskId, { status: 'in_progress' })
      const branch = branchOf(made.id)
      if (options.open ?? true) await documents.openBranch(branch)
      return branch
    },

    /** Snapshots the branch's head as the next review round and moves its task to In review. */
    async requestBranchReview(
      id: BranchId,
      options: { note?: string | null; author?: BranchAuthor } = {}
    ): Promise<Round> {
      const branch = branchOf(id)
      if (branch.state !== 'open') throw new Error(`Branch ${id} is ${branch.state}`)
      const head = await deps.documents().branchBytes(branch)
      const n = (branch.rounds.at(-1)?.n ?? 0) + 1
      const ref = await keep(roundSnapshotKey(id, n), head.bytes)
      let counted: { churn: Churn; pieceIds: string[] | null } = {
        churn: branch.churn ?? { added: 0, removed: 0 },
        pieceIds: null
      }
      try {
        counted = await churnOf(branch, head)
      } catch (error) {
        console.warn('[Versions] Could not count the round’s churn', error)
      }
      return store().requestReview(id, {
        head: ref,
        churn: counted.churn,
        note: options.note ?? null,
        author: options.author ?? PERSON,
        ...(counted.pieceIds ? { pieceIds: counted.pieceIds } : {})
      })
    },

    /** Base, main now and the branch head compared: what the review screens show. */
    compareBranch: (id: BranchId) => compare(branchOf(id)),

    /** Why the branch cannot merge now, before any diff: the record's gates alone. */
    mergeGates(id: BranchId, author: BranchAuthor = PERSON): MergeBlock[] {
      return mergeBlocks(branchOf(id), author, 0, store().actor.user)
    },

    /**
     * Merges the picked pieces of a branch into main (all of them unless picked), once a person
     * approved its latest round and no conflict is left unresolved. An agent never merges.
     */
    async mergeBranch(id: BranchId, pick: MergePick = {}): Promise<MergeOutcome> {
      const { author = PERSON, ...selection } = pick
      const branch = branchOf(id)
      // Forevector: a person merging their own branch needs no one else's approval.
      const merger = store().actor.user
      const early = mergeBlocks(branch, author, 0, merger)
      if (early.length) return { merged: false, blocks: early, plan: null, result: null }
      const comparison = await compare(branch)
      const engine = deps.engine()
      const plan = engine.plan(comparison.changes, selection)
      const blocks = mergeBlocks(branchOf(id), author, plan.unresolved.length, merger)
      if (blocks.length) return { merged: false, blocks, plan, result: null }
      const task = taskOf(branch.taskId)
      const label = mergedVersionLabel(task)
      const main = await deps.documents().mainForMerge(branch.fileKey)
      // A main reached only for the merge, as a room joined behind, is let go once it is done.
      try {
        await keepBefore(branch)
        // Only what the merge adds is its problem: main may hold some already, as a room tab
        // keeps the joiner's own earlier document outside the room's tree.
        const had = engine.validate(main.editor.graph)
        const result = engine.apply(main.editor, plan, label)
        if (!result.applied) {
          const refused: MergeBlock[] = result.refusal === 'unresolved' ? ['conflicts'] : []
          return { merged: false, blocks: refused, plan, result }
        }
        const problems = newProblems(had, engine.validate(main.editor.graph))
        if (problems.length) console.warn('[Versions] The merge left main with problems', problems)
        await main.save()
        const versionId = await main.saveVersion(label).catch((error: unknown) => {
          console.warn('[Versions] Could not name the merge’s version', error)
          return null
        })
        const snapshot = await keepMerged(branch).catch((error: unknown) => {
          console.warn('[Versions] Could not keep main as the merge left it', error)
          return null
        })
        await store().markMerged(id, { versionLabel: label, versionId, snapshot, author })
        return { merged: true, plan, result }
      } finally {
        await main.release?.()
      }
    },

    /** Closes the branch without merging; its task is Canceled and its document kept. */
    async closeTaskBranch(id: BranchId): Promise<void> {
      await store().closeBranch(id)
    },

    openBranch: (id: BranchId) => deps.documents().openBranch(branchOf(id)),
    openMain: (fileKey: FileKey) => deps.documents().openMain(fileKey)
  }
}

export type BranchLifecycle = ReturnType<typeof createBranchLifecycle>

/**
 * A draft's main is its recovery copy, which a draft writes only once it changed: a draft branched
 * before it was ever edited had none, so its branch could not be compared, counted or merged.
 */
import { describe, expect, test } from 'bun:test'

import type { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createMemoryRecoveryStore } from '@/app/document/recovery/memory'
import { changedLayerCount, changeTotals, framesOfPieces } from '@/app/forevector/reviews/changes'
import {
  draftMainCopy,
  keepDraftMain,
  type DraftMainDeps
} from '@/app/forevector/versions/app/draft-main'
import { createBranchLifecycle, type BranchDocuments } from '@/app/forevector/versions/lifecycle'
import { branchesOf } from '@/app/forevector/versions/model'
import { versionsEngine } from '@/app/forevector/versions/ports'
import { baseSnapshotKey, createMemorySnapshotStore } from '@/app/forevector/versions/snapshots'

import { build, layer, rename, type Edit } from './harness'
import { task, work } from './seed'

const DRAFT = 'draft-1'
const DRAFT_KEY = `recovery:${DRAFT}`

/** A Cart screen with two fields: three layers added. */
const addCart: Edit = (graph) => {
  const page = expectDefined(graph.getPages()[0])
  const cart = graph.createNode('FRAME', page.id, { name: 'Cart', x: 500, width: 390, height: 844 })
  for (const n of [1, 2]) {
    graph.createNode('RECTANGLE', cart.id, {
      name: `Field ${n}`,
      y: n * 76,
      width: 342,
      height: 52
    })
  }
}

/**
 * The app's branch documents for a draft open in its tab and never edited: main is read from the
 * tab until the branch takes it over, then from the draft's copy (`draft-main.ts`), as the app's
 * `documents.ts` does. `keeps: false` is how branching was before it kept main.
 */
function draftApp({ keeps = true } = {}) {
  const w = work()
  const recovery = createMemoryRecoveryStore()
  const snapshots = createMemorySnapshotStore()
  const deps: DraftMainDeps = {
    recovery,
    snapshots,
    branches: () => branchesOf(w.store.snapshot.value).values(),
    sessionId: 'session-1'
  }
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  const lists = new Map<string, readonly Edit[]>()
  let taken = 0
  const bytesOf = (edits: readonly Edit[]) => {
    const token = `doc-${++taken}`
    lists.set(token, [...edits])
    return { bytes: encoder.encode(token), name: 'Untitled', kind: 'design' as const }
  }
  const editsOf = (bytes: Uint8Array) => expectDefined(lists.get(decoder.decode(bytes)))
  let mainTab: Edit[] | null = []
  const branches = new Map<string, Edit[]>()
  let merged: SceneGraph | null = null
  let saves = 0

  async function mainBytes() {
    if (mainTab) return bytesOf(mainTab)
    const copy = await draftMainCopy(deps, DRAFT_KEY, 'Untitled')
    if (!copy) throw new Error('This draft is no longer on this device')
    return { bytes: copy.figBytes, name: copy.documentName, kind: 'design' as const }
  }

  const host: BranchDocuments = {
    mainBytes,
    async createBranchDocument(branch, main) {
      if (keeps) await keepDraftMain(deps, branch.fileKey, main)
      branches.set(branch.id, [...editsOf(main.bytes)])
      return { docKey: `branch:${branch.id}`, docPlace: null }
    },
    branchBytes: async (branch) => bytesOf(expectDefined(branches.get(branch.id))),
    readGraph: async ({ bytes }) => build(editsOf(bytes)),
    async openBranch() {
      // The untouched draft's tab shows the branch now.
      mainTab = null
    },
    async openMain() {
      mainTab = [...editsOf((await mainBytes()).bytes)]
    },
    async mainForMerge() {
      const graph = build(editsOf((await mainBytes()).bytes))
      merged = graph
      return {
        editor: { graph, recordEdit: (_options, run) => run() },
        async save() {
          saves++
        },
        saveVersion: async () => null
      }
    }
  }
  const lifecycle = createBranchLifecycle({
    store: () => w.store,
    snapshots: () => snapshots,
    documents: () => host,
    engine: () => versionsEngine
  })

  /** A task on the draft, branched as the draft stood, then edited on its branch. */
  async function branchedAndEdited(edits: Edit[]) {
    const made = await task(w, 'Checkout', { fileKey: DRAFT_KEY, label: 'Untitled' })
    const branch = await lifecycle.startTaskBranch(made.id)
    const document = expectDefined(branches.get(branch.id))
    for (const edit of edits) document.push(edit)
    return branch
  }

  return {
    recovery,
    snapshots,
    deps,
    lifecycle,
    branchedAndEdited,
    merged: () => expectDefined(merged),
    saves: () => saves
  }
}

const listedTotal = (pieces: Parameters<typeof framesOfPieces>[0]) => {
  const totals = changeTotals([{ id: 'since', frames: framesOfPieces(pieces), from: null }])
  return totals.added + totals.changed + totals.removed
}

describe('a draft branched before it was ever edited', () => {
  test('keeps main as its copy, compares, counts its edits and merges', async () => {
    const app = draftApp()
    const branch = await app.branchedAndEdited([rename('Button', 'Start'), addCart])
    expect(await app.recovery.read(DRAFT)).toMatchObject({ documentName: 'Untitled' })

    const { changes } = await app.lifecycle.compareBranch(branch.id)
    expect(changes.pieces.map((piece) => piece.name).toSorted()).toEqual([
      'Cart',
      'Field 1',
      'Field 2',
      'Start'
    ])
    expect(changedLayerCount(changes.pieces)).toBe(4)
    expect(listedTotal(changes.pieces)).toBe(4)

    const outcome = await app.lifecycle.mergeBranch(branch.id)
    expect(outcome.merged).toBe(true)
    expect(layer(app.merged(), 'Start').type).toBe('RECTANGLE')
    expect(layer(app.merged(), 'Field 2').type).toBe('RECTANGLE')
    expect(app.saves()).toBe(1)
  })

  test('a branch made before main was kept finds main again from its base', async () => {
    const app = draftApp({ keeps: false })
    const branch = await app.branchedAndEdited([addCart])
    expect(await app.recovery.read(DRAFT)).toBeNull()

    const { changes } = await app.lifecycle.compareBranch(branch.id)
    expect(changedLayerCount(changes.pieces)).toBe(3)
    expect(listedTotal(changes.pieces)).toBe(3)
    // Put back, so main opens again and takes the merge as any draft does.
    expect(await app.recovery.read(DRAFT)).toMatchObject({ documentName: 'Untitled' })
    expect((await app.lifecycle.mergeBranch(branch.id)).merged).toBe(true)
    expect(layer(app.merged(), 'Cart').type).toBe('FRAME')
  })

  test('with neither a copy nor its base on this device, nothing is made up', async () => {
    const app = draftApp({ keeps: false })
    const branch = await app.branchedAndEdited([addCart])
    await app.snapshots.delete(baseSnapshotKey(branch.id))
    expect(await draftMainCopy(app.deps, DRAFT_KEY, 'Untitled')).toBeNull()
    expect(await app.recovery.read(DRAFT)).toBeNull()
    await expect(app.lifecycle.compareBranch(branch.id)).rejects.toThrow('does not hold snapshot')
  })

  test('a draft that changed keeps its own copy, and other files have none', async () => {
    const app = draftApp()
    const edited = new TextEncoder().encode('edited')
    await app.recovery.write({
      id: DRAFT,
      sessionId: 'session-1',
      documentName: 'Checkout',
      figBytes: edited
    })
    const main = {
      bytes: new TextEncoder().encode('main'),
      name: 'Untitled',
      kind: 'design' as const
    }
    await keepDraftMain(app.deps, DRAFT_KEY, main)
    expect((await app.recovery.read(DRAFT))?.figBytes).toEqual(edited)

    await keepDraftMain(app.deps, 'file:/Users/ana/Onboarding.fig', main)
    expect(await draftMainCopy(app.deps, 'file:/Users/ana/Onboarding.fig', 'Onboarding')).toBeNull()
    expect((await app.recovery.list()).map((copy) => copy.id)).toEqual([DRAFT])
  })
})

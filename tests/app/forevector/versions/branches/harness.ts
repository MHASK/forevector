/**
 * Branch lifecycle tests' harness: Onboarding as edit lists (main's and each branch's), documents
 * whose bytes name a list, and a lifecycle over a memory work store and snapshot store.
 */
import { SceneGraph, type SceneNode } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createBranchLifecycle, type BranchDocuments } from '@/app/forevector/versions/lifecycle'
import { branchesOf } from '@/app/forevector/versions/model'
import type { VersionsEngine } from '@/app/forevector/versions/ports'
import { createMemorySnapshotStore } from '@/app/forevector/versions/snapshots'
import type { Branch } from '@/app/forevector/versions/types'
import type { MemoryWorkStore } from '@/app/forevector/work/memory'

import { task, work, type Work } from './seed'

export type Edit = (graph: SceneGraph) => void

/** Onboarding as it starts: a Hero frame with a Button, the same ids each time it is built. */
export function build(edits: readonly Edit[]): SceneGraph {
  let n = 0
  const graph = new SceneGraph(() => `0:${++n}`)
  const page = expectDefined(graph.getPages()[0])
  const hero = graph.createNode('FRAME', page.id, { name: 'Hero', width: 400, height: 300 })
  graph.createNode('RECTANGLE', hero.id, { name: 'Button', width: 120, height: 40 })
  graph.createNode('RECTANGLE', hero.id, { name: 'Badge', width: 40, height: 40 })
  for (const edit of edits) edit(graph)
  return graph
}

export function layer(graph: SceneGraph, name: string): SceneNode {
  return expectDefined([...graph.nodes.values()].find((node) => node.name === name))
}

export const rename =
  (from: string, to: string): Edit =>
  (graph) =>
    graph.updateNode(layer(graph, from).id, { name: to })

export const resize =
  (name: string, width: number): Edit =>
  (graph) =>
    graph.updateNode(layer(graph, name).id, { width })

/**
 * Documents as edit lists on Onboarding: main's and each branch's. Bytes name a list, so a
 * snapshot is main as it was when its bytes were taken.
 */
export function documents() {
  const encoder = new TextEncoder()
  const decoder = new TextDecoder()
  const lists = new Map<string, readonly Edit[]>()
  let taken = 0
  const bytesOf = (edits: readonly Edit[]) => {
    const token = `doc-${++taken}`
    lists.set(token, [...edits])
    return { bytes: encoder.encode(token), name: 'Onboarding', kind: 'design' as const }
  }
  const main: Edit[] = []
  const branches = new Map<string, Edit[]>()
  const opened: string[] = []
  const saved: string[] = []
  let released = 0
  let merged: SceneGraph | null = null

  const host: BranchDocuments = {
    mainBytes: async () => bytesOf(main),
    async createBranchDocument(branch, from) {
      branches.set(branch.id, [...expectDefined(lists.get(decoder.decode(from.bytes)))])
      return { docKey: `branch:${branch.id}`, docPlace: null }
    },
    branchBytes: async (branch) => bytesOf(expectDefined(branches.get(branch.id))),
    readGraph: async ({ bytes }) => build(expectDefined(lists.get(decoder.decode(bytes)))),
    async openBranch(branch) {
      opened.push(branch.id)
    },
    async openMain(fileKey) {
      opened.push(fileKey)
    },
    async mainForMerge(fileKey) {
      const graph = build(main)
      merged = graph
      return {
        editor: { graph, recordEdit: (_options, run) => run() },
        async save() {
          saved.push(fileKey)
        },
        saveVersion: async () => 'version-1',
        async release() {
          released++
        }
      }
    }
  }
  return {
    host,
    main,
    branch: (id: string) => expectDefined(branches.get(id)),
    opened,
    saved,
    released: () => released,
    merged: () => expectDefined(merged)
  }
}

export function setup(engine: VersionsEngine) {
  const w = work()
  const docs = documents()
  const snapshots = createMemorySnapshotStore()
  const lifecycleOf = (store: () => MemoryWorkStore) =>
    createBranchLifecycle({
      store,
      snapshots: () => snapshots,
      documents: () => docs.host,
      engine: () => engine
    })
  const lifecycle = lifecycleOf(() => w.store)
  /** The same lifecycle as another person, on their own device. */
  const lifecycleAs = (user: string) =>
    lifecycleOf(() => w.store.as({ user, device: `${user}-laptop` }))
  return { w, docs, snapshots, lifecycle, lifecycleAs }
}

export type Setup = ReturnType<typeof setup>

export const fresh = (w: Work, id: string): Branch =>
  expectDefined(branchesOf(w.store.snapshot.value).get(id))
export const statusOf = (w: Work, branch: Branch) =>
  expectDefined(w.store.snapshot.value.tasks.get(branch.taskId)).status

/** A task started, the branch edited with `edits`, a round asked for and approved by Ana. */
export async function approved(s: Setup, edits: Edit[]): Promise<Branch> {
  const made = await task(s.w)
  const branch = await s.lifecycle.startTaskBranch(made.id)
  for (const edit of edits) s.docs.branch(branch.id).push(edit)
  s.w.advance()
  await s.lifecycle.requestBranchReview(branch.id)
  s.w.advance()
  await s.w.store.addReview(branch.id, { verdict: 'approve' })
  return branch
}

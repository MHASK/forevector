import { afterEach, beforeAll, describe, expect, test } from 'bun:test'

import { initCodec } from '@open-pencil/kiwi/fig/codec'
import { SceneGraph } from '@open-pencil/scene-graph'
import { expectDefined } from '@open-pencil/test-support/assert'

import { createEditorStore, type EditorStore } from '@/app/editor/session'
import {
  acceptSuggestions,
  beginSuggest,
  refreshSuggestions
} from '@/app/forevector/versions/agents/suggest/session'
import {
  armAutoBranch,
  branchesOnEdit,
  quickTaskTitle,
  type ForkHost,
  type MainAtEdit,
  type MainRoom
} from '@/app/forevector/versions/app/auto'
import { deviceCopies, deviceCopyKey } from '@/app/forevector/versions/app/device-copies'
import { roomEditGate, withMainWrites } from '@/app/forevector/versions/app/hold'
import { branchShownIn } from '@/app/forevector/versions/app/tabs'
import { graphFromSnapshot, snapshotDocument } from '@/app/forevector/versions/engine/snapshot'
import { createBranchLifecycle } from '@/app/forevector/versions/lifecycle'
import { branchesOf } from '@/app/forevector/versions/model'
import { baseSnapshotKey, createMemorySnapshotStore } from '@/app/forevector/versions/snapshots'

import { fakeEngine } from './fake-engine'
import { documents } from './harness'
import { work } from './seed'

const PATH = '/Users/ana/Onboarding.fig'
const MAIN = new Uint8Array([1, 2, 3])
const BINDING = { providerId: 'local', containerId: 'workspace', documentId: 'doc' }

const tabs: EditorStore[] = []
const stops: (() => void)[] = []

beforeAll(() => initCodec())

afterEach(() => {
  for (const stop of stops.splice(0)) stop()
  for (const tab of tabs.splice(0)) tab.dispose()
})

async function until(done: () => boolean) {
  for (let tries = 0; tries < 200 && !done(); tries++) {
    await new Promise((resolve) => {
      setTimeout(resolve, 0)
    })
  }
  expect(done()).toBe(true)
}

/** A host that records what the auto-branch asked of it, with the room the tab is in. */
function fakeHost(options: { room?: MainRoom; readMain?: () => Promise<Uint8Array> } = {}) {
  const calls = {
    stored: [] as MainAtEdit[],
    drafts: [] as { main: MainAtEdit; bytes: Uint8Array | null }[]
  }
  let room = options.room ?? null
  const host: ForkHost = {
    roomOf: () => room,
    async storeBranch(_store, main) {
      calls.stored.push(main)
      return { docKey: 'storage:["local","copy"]', docPlace: { providerId: 'local' } }
    },
    readMain: options.readMain ?? (async () => MAIN),
    keepDraft(main) {
      const entry: { main: MainAtEdit; bytes: Uint8Array | null } = { main, bytes: null }
      calls.drafts.push(entry)
      return async (bytes) => {
        entry.bytes = bytes
      }
    }
  }
  return {
    host,
    calls,
    /** The tab joins a room, or leaves it with null. */
    setRoom: (next: MainRoom | null) => {
      room = next
    }
  }
}

function armed(
  open: (tab: EditorStore) => void,
  host: ForkHost = fakeHost().host,
  storeBranch?: ForkHost['storeBranch']
) {
  const w = work()
  const snapshots = createMemorySnapshotStore()
  const lifecycle = createBranchLifecycle({
    store: () => w.store,
    snapshots: () => snapshots,
    documents: () => documents().host,
    engine: fakeEngine
  })
  const tab = createEditorStore(new SceneGraph())
  open(tab)
  tab.state.documentName = 'Onboarding'
  tabs.push(tab)
  stops.push(
    armAutoBranch(tab, {
      work: () => w.store,
      lifecycle: () => lifecycle,
      host: storeBranch ? { ...host, storeBranch } : host,
      personName: () => 'Ana',
      now: w.now
    })
  )
  return { w, snapshots, tab }
}

const onDisk = (tab: EditorStore) => tab.setDocumentSource('Onboarding.fig', 'fig', undefined, PATH)
const stored = (tab: EditorStore) => tab.setStorageDocumentSource(BINDING, 'Onboarding')
const draft = () => undefined

/** An edit as the editor's actions make one: a recorded step. */
function edit(tab: EditorStore, name = 'Edit') {
  tab.recordEdit({ label: 'Add rectangle' }, () => {
    tab.graph.createNode('RECTANGLE', tab.state.currentPageId, { name, width: 10 })
  })
}

function layerNamed(graph: SceneGraph, name: string) {
  return [...graph.getAllNodes()].find((node) => node.name === name)
}

function branchOf(w: ReturnType<typeof work>, tab: EditorStore) {
  return expectDefined(branchesOf(w.store.snapshot.value).get(branchShownIn(tab) ?? ''))
}

describe('the first edit to a device file’s main', () => {
  test('moves the tab’s saves off main before anything is saved', () => {
    const { tab } = armed(onDisk)
    expect(branchesOnEdit(tab)).toBe(true)
    edit(tab)
    expect(tab.getDocumentFilePath()).toBeNull()
    expect(tab.hasWritableSource()).toBe(true)
    expect(tab.state.autosaveEnabled).toBe(true)
    expect(tab.hasUnsavedChanges()).toBe(true)
  })

  test('makes a quick task and its branch, from main as its file holds it', async () => {
    const { w, snapshots, tab } = armed(onDisk)
    edit(tab)
    await until(() => branchShownIn(tab) !== null)

    const branch = branchOf(w, tab)
    const owner = expectDefined(w.store.snapshot.value.tasks.get(branch.taskId))
    expect(owner).toMatchObject({
      title: quickTaskTitle('Onboarding', 'Ana', w.now()),
      status: 'in_progress',
      assignees: ['ana'],
      target: { fileKey: `file:${PATH}` },
      branch: branch.id
    })
    expect(branch).toMatchObject({ fileKey: `file:${PATH}`, docKey: deviceCopyKey(branch.id) })
    expect(await snapshots.get(baseSnapshotKey(branch.id))).toEqual(MAIN)
    await until(() => branchesOf(w.store.snapshot.value).get(branch.id)?.edited !== null)
  })

  test('is saved as the branch’s copy, which main’s file never sees', async () => {
    const { tab } = armed(onDisk)
    edit(tab)
    await until(() => branchShownIn(tab) !== null)
    expect(await tab.saveFigFile()).toBe(true)
    const copy = await deviceCopies().get(branchShownIn(tab) ?? '')
    expect(copy?.name).toBe('Onboarding')
    expect(copy?.bytes.byteLength).toBeGreaterThan(0)
  })

  test('hands the tab back to main’s file when the branch cannot be made', async () => {
    const { host } = fakeHost({ readMain: () => Promise.reject(new Error('Disk gone')) })
    const { tab } = armed(onDisk, host)
    edit(tab)
    expect(tab.getDocumentFilePath()).toBeNull()
    await until(() => tab.getDocumentFilePath() === PATH)
    expect(tab.hasUnsavedChanges()).toBe(true)
    expect(branchShownIn(tab)).toBeNull()
  })
})

describe('the first edit to a stored document’s main', () => {
  test('lets go of main’s storage at once, and stores the branch beside it', async () => {
    const { host, calls } = fakeHost()
    const { w, tab } = armed(stored, host)
    edit(tab)
    expect(tab.getStorageBinding()).toBeNull()
    await until(() => branchShownIn(tab) !== null)
    expect(calls.stored.map((main) => main.binding?.documentId)).toEqual(['doc'])
    expect(branchOf(w, tab)).toMatchObject({
      fileKey: 'storage:["local","doc"]',
      docKey: 'storage:["local","copy"]',
      docPlace: { providerId: 'local' }
    })
  })

  test('takes main before the edit as the base', async () => {
    const { w, snapshots, tab } = armed(stored)
    edit(tab, 'Before')
    edit(tab, 'After')
    await until(() => branchShownIn(tab) !== null)
    const base = expectDefined(await snapshots.get(baseSnapshotKey(branchOf(w, tab).id)))
    // A real `.fig`, not main's stored bytes, which the fake host would give.
    expect(base).not.toEqual(MAIN)
    expect(base.byteLength).toBeGreaterThan(MAIN.byteLength)
  })

  test('goes back to main’s storage when the branch cannot be stored', async () => {
    const { tab } = armed(stored, fakeHost().host, () => Promise.reject(new Error('Offline')))
    edit(tab)
    await until(() => tab.getStorageBinding()?.documentId === 'doc')
    expect(branchShownIn(tab)).toBeNull()
  })
})

describe('the first edit to a draft', () => {
  test('keeps the draft in Drafts as it was, and the tab gets a copy of its own', async () => {
    const { host, calls } = fakeHost()
    const { w, tab } = armed(draft, host)
    const draftId = tab.getRecoveryId()
    edit(tab)
    await until(() => branchShownIn(tab) !== null)
    expect(calls.drafts.map((entry) => entry.main.recoveryId)).toEqual([draftId])
    expect(calls.drafts[0]?.bytes?.byteLength).toBeGreaterThan(0)
    expect(tab.getRecoveryId()).not.toBe(draftId)
    expect(branchOf(w, tab)).toMatchObject({ fileKey: `recovery:${draftId}` })
  })
})

describe('a shared file: edits in a room stay on main, live', () => {
  test('the first edit in a peer-to-peer room makes no branch, and the room hears it', () => {
    const { host } = fakeHost({ room: { id: 'mainroom', cloud: false } })
    const { w, tab } = armed((t) => onDisk(t), host)
    // The room as `collabEditor` follows the tab.
    const gate = roomEditGate(tab)
    const heard: string[] = []
    gate.follow(tab.onEditorEvent('node:created', (node) => heard.push(node.name)))
    const live = tab.graph
    edit(tab, 'Live')
    edit(tab, 'Again')

    expect(heard).toEqual(['Live', 'Again'])
    expect(gate.graph(live)).toBe(live)
    expect(branchShownIn(tab)).toBeNull()
    expect(tab.getDocumentFilePath()).toBe(PATH)
    expect(branchesOf(w.store.snapshot.value).size).toBe(0)
    expect(w.store.snapshot.value.tasks.size).toBe(0)
  })

  test('the first edit in a Cloud document’s room makes no branch either', () => {
    const { host, calls } = fakeHost({ room: { id: 'clouddoc', cloud: true } })
    const { w, tab } = armed(stored, host)
    edit(tab)
    expect(tab.getStorageBinding()?.documentId).toBe('doc')
    expect(branchShownIn(tab)).toBeNull()
    expect(calls.stored).toEqual([])
    expect(branchesOf(w.store.snapshot.value).size).toBe(0)
  })

  test('a Suggest run in a room still works on its own copy, and only what is accepted lands', () => {
    const { host } = fakeHost({ room: { id: 'mainroom', cloud: false } })
    const { tab } = armed((t) => {
      onDisk(t)
      t.graph.createNode('FRAME', t.state.currentPageId, { name: 'Hero', width: 400, height: 300 })
    }, host)
    const gate = roomEditGate(tab)
    const heard: string[] = []
    gate.follow(tab.onEditorEvent('node:updated', (id) => heard.push(id)))
    const hero = expectDefined(layerNamed(tab.graph, 'Hero'))
    const base = snapshotDocument(tab.graph)
    const copy = createEditorStore(graphFromSnapshot(base))
    tabs.push(copy)
    const session = beginSuggest({
      taskId: 't',
      runId: 'r',
      agent: 'Claude',
      target: tab,
      base,
      copy
    })
    copy.graph.updateNode(hero.id, { opacity: 0.5 })
    expect(refreshSuggestions(session).totals.pieces).toBe(1)
    // The agent's edit stays in its copy: the room and main hear nothing of it.
    expect(heard).toEqual([])
    expect(tab.graph.getNode(hero.id)?.opacity).toBe(1)
    acceptSuggestions(session, { frames: [hero.id] }, 'Accepted Claude’s suggestion')
    // Accepted, it lands on main, live in the room, and still nothing branches.
    expect(tab.graph.getNode(hero.id)?.opacity).toBe(0.5)
    expect(heard).toContain(hero.id)
    expect(branchShownIn(tab)).toBeNull()
  })

  test('a tab that leaves its room and edits alone branches then', async () => {
    const { host, setRoom } = fakeHost({ room: { id: 'mainroom', cloud: false } })
    const { w, tab } = armed((t) => onDisk(t), host)
    edit(tab, 'In the room')
    expect(branchShownIn(tab)).toBeNull()
    setRoom(null)
    edit(tab, 'Alone')
    await until(() => branchShownIn(tab) !== null)
    expect(branchOf(w, tab)).toMatchObject({ fileKey: `file:${PATH}` })
  })
})

describe('edits that do not branch', () => {
  test('a merge writing into main', () => {
    const { tab } = armed(onDisk)
    withMainWrites(tab, () => edit(tab))
    expect(tab.getDocumentFilePath()).toBe(PATH)
  })

  test('a collaborator’s change arriving', () => {
    const { tab } = armed(stored)
    tab.graph.applyPeerChangesDuring(() => {
      tab.graph.createNode('RECTANGLE', tab.state.currentPageId, { name: 'Theirs' })
    })
    expect(tab.getStorageBinding()?.documentId).toBe('doc')
  })

  test('a room applying its own changes', () => {
    const { tab } = armed(stored)
    const gate = roomEditGate(tab)
    gate.adopt(() => tab.graph.createNode('RECTANGLE', tab.state.currentPageId, { name: 'Room' }))
    expect(tab.getStorageBinding()?.documentId).toBe('doc')
  })

  test('a document another page keeps, as a branch’s own copy', () => {
    const { tab } = armed((t) => t.setKeptDocumentSource({ keep: async () => undefined }))
    expect(branchesOnEdit(tab)).toBe(false)
  })
})

describe('the quick task’s title', () => {
  test('names the file, the person and the day', () => {
    const title = quickTaskTitle('Onboarding', 'Ana', Date.UTC(2026, 11, 3, 12))
    expect(title.startsWith('Edits to Onboarding · Ana · ')).toBe(true)
  })
})

/**
 * Forevector: branch documents in the app (`BranchDocuments`). A branch is a hidden copy of its
 * main, stored the way main is and opened in a tab like any file, so saving, undo, collab and
 * rendering keep working:
 *
 * - a device file's or a draft's branch is a device copy (`device-copies.ts`), which its tab saves
 *   through a document keeper, continuously, so it never leaves a recovery copy of its own;
 * - a stored document's branch (a Cloud document, or one in other storage) is a new stored
 *   document in main's workspace, uploaded through the same save a "Save to" makes. No new server
 *   storage of design content: the copy is an ordinary document of that workspace, which Home and
 *   the Board hide (`isBranchDocument`). A Cloud branch has its document's own room, which
 *   opening it joins;
 * - a branch shared in a room of its own (`Branch.room`) is joined from there by whoever does not
 *   hold its copy;
 * - main of a branch made in a peer-to-peer room is that room (`Branch.mainRoom`): it is read,
 *   opened and merged into there, live for everyone in it, joined behind the tab in front when
 *   this device is not in it (`room-branches.ts`).
 *
 * Main is read from its open tab when there is one, else from where it lives: its file, its stored
 * copy, or a draft's recovery copy, which branching keeps and a branch's base puts back when a
 * draft branched before it was ever edited has none (`draft-main.ts`). A merge saves main where it
 * lives and names a Cloud main's version.
 */
import { readFile as tauriRead } from '@tauri-apps/plugin-fs'
import * as v from 'valibot'

import { DOCUMENT_VERSION_NAME_MAX_LENGTH } from '@open-pencil/cloud/contract'
import { exportFigFile, populateWholeFigDocument } from '@open-pencil/core/io/formats/fig'

import {
  isCloudBinding,
  isCoordinationOnlyPlace,
  saveVersion,
  uploadCloudDocument
} from '@/app/cloud/integration'
import { generateRoomId } from '@/app/collab/awareness'
import { joinRoom, shareDocument } from '@/app/collab/rooms'
import { rememberFileIdentity } from '@/app/document/identity'
import { recoverySessionId } from '@/app/document/recovery/session'
import { getRecoveryStore } from '@/app/document/recovery/store'
import type { EditorStore } from '@/app/editor/session'
import { fileHandleOf, isFileHandleKey } from '@/app/forevector/file-handle-ids'
import { isGitBinding } from '@/app/forevector/git/binding'
import { commitGitMerge } from '@/app/forevector/git/commits'
import { gitMainBytes } from '@/app/forevector/git/versions'
import { handleAccess } from '@/app/forevector/handle-access'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import { useWorkStore } from '@/app/forevector/work/use'
import { storageLocationOf } from '@/app/integrations/storage/location'
import type { StorageLocation } from '@/app/integrations/storage/types'
import { createCanvasId } from '@/app/storage/id'
import { getLocalCanvasStore } from '@/app/storage/local-store'
import {
  getTabForStore,
  getTabsSnapshot,
  openFileInNewTab,
  openStorageDocumentInNewTab,
  readFigBytes,
  restoreRecoverySnapshot,
  switchTab
} from '@/app/tabs'
import { reusableTabStore, showImportedGraph } from '@/app/tabs/open/show'
import { isTauri } from '@/app/tauri/env'

import type { BranchDocuments, DocumentBytes, MainForMerge } from '../lifecycle'
import { branchesOf } from '../model'
import { snapshotStore } from '../snapshots'
import type { Branch, BranchId, DocPlace } from '../types'
import {
  branchOfDeviceCopyKey,
  deviceCopies,
  deviceCopyKey,
  deviceCopyKeeper
} from './device-copies'
import { draftMainCopy, draftRecoveryId, keepDraftMain, type DraftMainDeps } from './draft-main'
import { withMainWrites } from './hold'
import { holdRoom, markOwnRoom, peerRoomOf, withRoom } from './room-branches'
import {
  mainSourceOf,
  rememberMainSource,
  showBranchIn,
  tabShowingBranch,
  tabShowingMain
} from './tabs'

/** A tab's document as `.fig` bytes, every page included. */
async function tabBytes(store: EditorStore): Promise<DocumentBytes> {
  const bytes = await exportFigFile(store.graph, {
    pageId: store.state.currentPageId,
    documentName: store.state.documentName
  })
  return { bytes, name: store.state.documentName, kind: store.state.documentKind }
}

function nameOfPath(path: string): string {
  const file = path.split(/[\\/]/u).pop() ?? path
  return file.replace(/\.[^.]+$/u, '')
}

/** A stored document's place, from a tab's binding. */
function placeOf(store: EditorStore): DocPlace | null {
  const binding = store.getStorageBinding()
  return binding ? storageLocationOf(binding) : null
}

const storedKeySchema = v.pipe(v.string(), v.parseJson(), v.tuple([v.string(), v.string()]))

/** A `storage:[provider,id]` key's provider and document id, or null for another key. */
function storedKeyParts(fileKey: string): { providerId: string; documentId: string } | null {
  if (!fileKey.startsWith('storage:')) return null
  const parsed = v.safeParse(storedKeySchema, fileKey.slice('storage:'.length))
  return parsed.success ? { providerId: parsed.output[0], documentId: parsed.output[1] } : null
}

/** A stored document's id from its file key: `storage:[provider,id]`, or a Cloud document's id. */
function storedDocumentId(fileKey: string): string {
  return storedKeyParts(fileKey)?.documentId ?? fileKey
}

/** Where a draft main's copy is read and kept on this device. */
function draftDeps(): DraftMainDeps {
  return {
    recovery: getRecoveryStore(),
    snapshots: snapshotStore(),
    branches: () => branchesOf(useWorkStore().snapshot.value).values(),
    sessionId: recoverySessionId
  }
}

/**
 * Where a stored main lives: where it was opened from this session, else the workspace its
 * branches' documents are in, which is main's own.
 */
function placeOfMain(fileKey: string): StorageLocation | null {
  const binding = mainSourceOf(fileKey)?.binding
  if (binding) return storageLocationOf(binding)
  for (const branch of branchesOf(useWorkStore().snapshot.value).values()) {
    if (branch.fileKey === fileKey && branch.docPlace) return { ...branch.docPlace }
  }
  const parts = storedKeyParts(fileKey)
  return parts ? { providerId: parts.providerId } : null
}

/** A desktop file's path from its key, `file:<path>`; a file kept by its handle has none. */
function pathOfKey(fileKey: string): string | null {
  if (!fileKey.startsWith('file:') || isFileHandleKey(fileKey)) return null
  return fileKey.slice('file:'.length)
}

/**
 * The handle main was opened from this session, else the one the browser keeps under its key
 * (`file:<uuid>`, as Home's Recents list it), asking for access where the browser wants to.
 */
async function handleOfMain(
  fileKey: string,
  opened: FileSystemFileHandle | null | undefined
): Promise<FileSystemFileHandle | null> {
  if (opened) return opened
  const kept = await fileHandleOf(fileKey)
  if (!kept) return null
  // A tab opened on it goes by that key from the start.
  rememberFileIdentity(kept, fileKey)
  if (!(await handleAccess(kept))) throw new Error('Tomadora needs access to the file to read it')
  return kept
}

/**
 * The peer-to-peer room main is, for a main whose branches were made in one: where its tab was
 * this session, else what its branches say.
 */
function roomOfMain(fileKey: string): string | null {
  const room = mainSourceOf(fileKey)?.room
  if (room) return room
  for (const branch of branchesOf(useWorkStore().snapshot.value).values()) {
    if (branch.fileKey === fileKey && branch.mainRoom) return branch.mainRoom
  }
  return null
}

/** What tasks call a file, for a tab that opens it with no name of its own yet. */
function fileLabel(fileKey: string): string {
  for (const task of useWorkStore().snapshot.value.tasks.values()) {
    if (task.target?.fileKey === fileKey && task.target.label) return task.target.label
  }
  return ''
}

/** A draft main's copy, put back from a branch's base when the draft has none (`draft-main.ts`). */
function draftCopy(fileKey: string) {
  const name = mainSourceOf(fileKey)?.name || fileLabel(fileKey) || 'Untitled'
  return draftMainCopy(draftDeps(), fileKey, name)
}

/** Main's bytes from where it lives, with no tab open on it. */
async function storedMainBytes(fileKey: string): Promise<DocumentBytes> {
  const source = mainSourceOf(fileKey)
  // Forevector: a main in a git folder is read from its folder (forevector/git/versions.ts).
  const inGit = await gitMainBytes(source?.binding ?? storedKeyParts(fileKey), source?.name)
  if (inGit) return inGit
  const path = source?.path ?? pathOfKey(fileKey)
  if (path && isTauri()) {
    return { bytes: await tauriRead(path), name: source?.name ?? nameOfPath(path), kind: 'design' }
  }
  const handle = await handleOfMain(fileKey, source?.handle)
  if (handle) {
    const file = await handle.getFile()
    const name = source?.name ?? nameOfPath(file.name)
    return { bytes: new Uint8Array(await file.arrayBuffer()), name, kind: 'design' }
  }
  // A draft lives in its recovery copy.
  if (draftRecoveryId(fileKey)) {
    const copy = await draftCopy(fileKey)
    if (copy) return { bytes: copy.figBytes, name: copy.documentName, kind: 'design' }
    throw new Error('This draft is no longer on this device')
  }
  // A stored document's copy on this device, under its document id.
  const id = storedDocumentId(fileKey)
  const local = await getLocalCanvasStore().readFig(id)
  if (local) {
    const meta = await getLocalCanvasStore().getMeta(id)
    return { bytes: local, name: meta?.name ?? id, kind: 'design' }
  }
  throw new Error('Open the file first: this device holds no copy of it')
}

/**
 * Gives a reused tab, an untouched draft's, a recovery id of its own, leaving the draft's copy
 * where it is: a draft branched as it stood is that copy, main, which its branch compares with,
 * merges into and opens again.
 */
async function releaseDraftCopy(store: EditorStore): Promise<void> {
  const recovery = getRecoveryStore()
  const id = store.getRecoveryId()
  const [kept, cover] = await Promise.all([recovery.read(id), recovery.readCover(id)])
  await store.adoptRecoverySnapshot(createCanvasId())
  if (!kept) return
  await recovery.write({
    id,
    sessionId: kept.sessionId,
    documentName: kept.documentName,
    figBytes: kept.figBytes,
    cover
  })
}

/** Opens a device copy in a tab that saves back to it. */
async function openDeviceCopy(branch: Branch): Promise<EditorStore> {
  const copy = await deviceCopies().get(branch.id)
  if (!copy) throw new Error('This device does not hold the branch’s copy')
  const graph = await readFigBytes(copy.bytes, copy.name)
  const { store, created } = reusableTabStore()
  if (!created) await releaseDraftCopy(store)
  store.state.documentName = copy.name
  await showImportedGraph(store, graph, () => {
    keepAsDeviceCopy(store, branch.id)
  })
  showBranchIn(store, branch.id)
  // Others may be in the branch's room: the copy's holder shares it there again.
  if (branch.room && branch.state === 'open') {
    shareDocument(store, branch.room)
    markOwnRoom(useWorkStore(), branch)
  }
  return store
}

/**
 * Makes a tab save to a branch's device copy, continuously, so it never leaves a recovery copy
 * that Home would offer as a draft.
 */
export function keepAsDeviceCopy(store: EditorStore, branch: BranchId): void {
  store.setKeptDocumentSource(
    deviceCopyKeeper(branch, () => ({
      name: store.state.documentName,
      kind: store.state.documentKind
    }))
  )
  store.state.autosaveEnabled = true
}

/** Joins the room a branch is shared in, in a tab of its own that shows that branch. */
function joinBranchRoom(branch: Branch, room: string): EditorStore {
  const session = joinRoom(room, { tabName: branch.name })
  if (!session) throw new Error('The branch’s room cannot be joined')
  showBranchIn(session.store, branch.id)
  return session.store
}

async function openStoredCopy(branch: Branch): Promise<EditorStore> {
  if (!branch.docKey || !branch.docPlace) throw new Error('The branch has no document yet')
  const location: StorageLocation = { ...branch.docPlace }
  const store = await openStorageDocumentInNewTab(
    {
      id: storedDocumentId(branch.docKey),
      name: branch.name,
      updatedAt: new Date().toISOString()
    },
    location
  )
  showBranchIn(store, branch.id)
  return store
}

async function openBranchTab(branch: Branch): Promise<EditorStore> {
  const open = tabShowingBranch(branch.id)
  if (open) {
    const tab = getTabForStore(open)
    if (tab) switchTab(tab.id)
    return open
  }
  if (branch.docKey && branchOfDeviceCopyKey(branch.docKey)) {
    // The copy's own device opens it; anyone else joins the room it is shared in.
    if (await deviceCopies().get(branch.id)) return openDeviceCopy(branch)
    if (branch.room) return joinBranchRoom(branch, branch.room)
    throw new Error('This device does not hold the branch’s copy')
  }
  if (branch.docPlace) return openStoredCopy(branch)
  if (branch.room) return joinBranchRoom(branch, branch.room)
  return openStoredCopy(branch)
}

/** The open tab of a draft's recovery copy. */
function tabOfDraft(recoveryId: string): EditorStore | null {
  for (const tab of getTabsSnapshot()) {
    if (tab.kind === 'document' && tab.store.getRecoveryId() === recoveryId) return tab.store
  }
  return null
}

async function openMainTab(fileKey: string): Promise<EditorStore> {
  const open = tabShowingMain(fileKey)
  if (open) {
    const tab = getTabForStore(open)
    if (tab) switchTab(tab.id)
    return open
  }
  const source = mainSourceOf(fileKey)
  // A room's document is main: joining it is going back to main.
  const room = roomOfMain(fileKey)
  if (room) {
    const session = joinRoom(room, { tabName: source?.name ?? fileLabel(fileKey) })
    if (!session) throw new Error('Main’s room cannot be joined')
    return session.store
  }
  const path = source?.path ?? pathOfKey(fileKey)
  if (path && isTauri()) {
    const bytes = await tauriRead(path)
    const name = path.split(/[\\/]/u).pop() ?? path
    return openFileInNewTab(new File([bytes.slice()], name), { path })
  }
  const handle = await handleOfMain(fileKey, source?.handle)
  if (handle) return openFileInNewTab(await handle.getFile(), { handle })
  // A draft opens from its recovery copy, which stays in Drafts while its branch is worked on.
  const draft = draftRecoveryId(fileKey)
  if (draft) {
    if (!(await draftCopy(fileKey))) throw new Error('This draft is no longer on this device')
    await restoreRecoverySnapshot(draft)
    const restored = tabOfDraft(draft)
    if (!restored) throw new Error('The draft could not be opened')
    return restored
  }
  const place = placeOfMain(fileKey)
  if (place) {
    const name = source?.name ?? fileLabel(fileKey)
    return openStorageDocumentInNewTab(
      { id: storedDocumentId(fileKey), name, updatedAt: new Date().toISOString() },
      place
    )
  }
  throw new Error('Open the file from Home: this device does not know where it is')
}

export const appBranchDocuments: BranchDocuments = {
  async mainBytes(fileKey) {
    const open = tabShowingMain(fileKey)
    if (open) return tabBytes(open)
    const room = roomOfMain(fileKey)
    if (!room) return storedMainBytes(fileKey)
    const name = mainSourceOf(fileKey)?.name ?? fileLabel(fileKey)
    return withRoom(room, { name, needsDocument: true }, (session) => tabBytes(session.store))
  },

  async createBranchDocument(branch, main) {
    // A draft keeps main as it is here as its copy, which it has none of until it changed.
    await keepDraftMain(draftDeps(), branch.fileKey, main)
    const mainTab = tabShowingMain(branch.fileKey)
    const stored = mainTab ? placeOf(mainTab) : null
    // A server that stores no team files takes no branch either: it stays a device copy.
    // Forevector: nor does a git folder, whose branches are device copies (forevector/git).
    const place = isCoordinationOnlyPlace(stored) || isGitBinding(stored) ? null : stored
    if (!place) {
      await deviceCopies().put(branch.id, main)
      // A branch of a peer-to-peer room's document gets a room of its own, shared as it opens.
      const mainRoom = mainTab ? peerRoomOf(mainTab)?.roomId : roomOfMain(branch.fileKey)
      const rooms = mainRoom ? { room: generateRoomId(), mainRoom } : {}
      return { docKey: deviceCopyKey(branch.id), docPlace: null, ...rooms }
    }
    // A stored main branches to a new document beside it: a tab behind the one in front, holding
    // main's copy, saved to main's workspace as a document of its own.
    const graph = await readFigBytes(main.bytes, main.name)
    const { store } = reusableTabStore({ activate: false })
    store.state.documentName = main.name
    await showImportedGraph(store, graph, undefined, undefined, { activate: false })
    if (!(await store.saveFigFileToStorage(place))) {
      throw new Error('The branch’s document could not be saved')
    }
    if (!store.getStorageBinding()) throw new Error('The branch’s document has no place')
    showBranchIn(store, branch.id)
    return { docKey: taskFileKey(store), docPlace: place }
  },

  async branchBytes(branch) {
    const open = tabShowingBranch(branch.id)
    if (open) {
      if (open.hasUnsavedChanges()) await open.saveFigFile()
      return tabBytes(open)
    }
    if (branch.docKey && branchOfDeviceCopyKey(branch.docKey)) {
      const copy = await deviceCopies().get(branch.id)
      if (copy) return copy
    }
    if (branch.docKey) {
      const bytes = await getLocalCanvasStore().readFig(storedDocumentId(branch.docKey))
      if (bytes) return { bytes, name: branch.name, kind: 'design' }
    }
    throw new Error('This device does not hold the branch’s document')
  },

  async readGraph({ bytes, name }) {
    const graph = await readFigBytes(bytes, name)
    populateWholeFigDocument(graph)
    return graph
  },

  async openBranch(branch) {
    await openBranchTab(branch)
  },

  async openMain(fileKey) {
    await openMainTab(fileKey)
  },

  async mainForMerge(fileKey): Promise<MainForMerge> {
    // Main in a peer-to-peer room is merged into the room: its tab here, or the room joined behind.
    const showing = tabShowingMain(fileKey)
    const room = showing ? peerRoomOf(showing)?.roomId : roomOfMain(fileKey)
    if (room) return mainInRoom(fileKey, room)
    const store = await openMainTab(fileKey)
    populateWholeFigDocument(store.graph)
    return {
      editor: {
        graph: store.graph,
        recordEdit: (options, run) => withMainWrites(store, () => store.recordEdit(options, run)),
        requestRender: () => store.requestRender()
      },
      async save() {
        // A Cloud main is saved through its room's saver; a draft keeps its recovery copy.
        if (isCloudBinding(store.getStorageBinding())) {
          if (!(await uploadCloudDocument(store))) throw new Error('Main could not be saved')
        } else if (store.hasWritableSource()) await store.saveFigFile()
        else await store.persistRecoveryNow()
      },
      async saveVersion(label) {
        // Forevector: a merge into a main in a git folder is a commit (forevector/git/commits.ts).
        if (isGitBinding(store.getStorageBinding())) return commitGitMerge(store, label)
        if (!isCloudBinding(store.getStorageBinding())) return null
        const name = label.slice(0, DOCUMENT_VERSION_NAME_MAX_LENGTH)
        return (await saveVersion(store, { name, description: '' })).id
      }
    }
  }
}

/**
 * Main as a peer-to-peer room holds it, for a merge: the room's tab on this device, or the room
 * joined behind the tab in front and left after. The merge is one step in that tab, which the
 * room sends to everyone in it as it happens.
 */
async function mainInRoom(fileKey: string, room: string): Promise<MainForMerge> {
  const name = mainSourceOf(fileKey)?.name ?? fileLabel(fileKey)
  const lease = await holdRoom(room, { name, needsDocument: true })
  const { store } = lease.session
  return {
    editor: {
      graph: store.graph,
      recordEdit: (options, run) => withMainWrites(store, () => store.recordEdit(options, run)),
      requestRender: () => store.requestRender()
    },
    async save() {
      // The room keeps the document; a tab of this device that is its file saves that too.
      if (store.hasWritableSource()) await store.saveFigFile()
    },
    saveVersion: async () => null,
    release: () => lease.release()
  }
}

/** Remembers where a main came from, so it can be opened again after its tab branched. */
export function rememberMain(fileKey: string, store: EditorStore): void {
  const identity = store.getSourceIdentity()
  rememberMainSource(fileKey, {
    path: store.getDocumentFilePath() ?? identity.path,
    handle: identity.handle,
    name: store.state.documentName,
    binding: store.getStorageBinding(),
    recoveryId: draftRecoveryId(fileKey),
    room: peerRoomOf(store)?.roomId ?? null
  })
}

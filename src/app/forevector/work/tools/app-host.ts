/**
 * Forevector: the work tools' host in the app: the files this device knows (open tabs and recent
 * files, keyed as the Tasks tab keys them, `tasks/view/target.ts`), opening and making them in a
 * tab in front or behind, the brand guide, and handing a task to this device's agent.
 */
import * as v from 'valibot'

import type { DocumentKind } from '@open-pencil/scene-graph'

import { CLOUD_STORAGE_PROVIDER_ID } from '@/app/cloud/integration'
import type { EditorStore } from '@/app/editor/session'
import { brandGuideMarkdown } from '@/app/forevector/work/agent/brand'
import { recentFileKey } from '@/app/forevector/work/tasks/view/open'
import { taskFileKey, taskSpaceOf } from '@/app/forevector/work/tasks/view/target'
import { storageLocationOf, type StorageLocation } from '@/app/integrations/storage'
import { recentFiles } from '@/app/recent-files'
import { readTauriDesignFile } from '@/app/shell/menu/files'
import {
  activeTab,
  createTab,
  getTabForStore,
  getTabsSnapshot,
  openFileInNewTab,
  openStorageDocumentInNewTab,
  switchTab,
  type Tab
} from '@/app/tabs'
import { emptyDocumentGraph } from '@/app/tabs/state'

import { DEVICE_SPACE } from '../model'
import type { FileKey, SpaceId, WorkSnapshot } from '../types'
import { useWorkStore } from '../use'
import type { WorkDocument, WorkFile, WorkHost, WorkProject, WorkShow } from './host'

const STORAGE_PREFIX = 'storage:'
const FILE_PREFIX = 'file:'
/** A stored file's identity after its prefix: `[provider, document id]`. */
const storageKeySchema = v.pipe(v.string(), v.parseJson(), v.tuple([v.string(), v.string()]))

function spaceOf(snapshot: WorkSnapshot, key: FileKey): SpaceId {
  return snapshot.files.get(key)?.space ?? DEVICE_SPACE
}

function documentTabs(): Tab[] {
  return getTabsSnapshot().filter((tab) => tab.kind === 'document')
}

function tabFor(key: FileKey): Tab | undefined {
  return documentTabs().find((tab) => taskFileKey(tab.store) === key)
}

function opened(tab: Tab): WorkDocument {
  const key = taskFileKey(tab.store)
  return { documentId: tab.id, name: tab.store.state.documentName, key }
}

/** Every file this device knows: open tabs first, then recent files, newest first. */
function files(): WorkFile[] {
  const snapshot = useWorkStore().snapshot.value
  const listed = new Map<FileKey, WorkFile>()
  for (const tab of documentTabs()) {
    const key = taskFileKey(tab.store)
    listed.set(key, {
      key,
      name: tab.store.state.documentName,
      space: snapshot.files.get(key)?.space ?? taskSpaceOf(tab.store, snapshot),
      kind: tab.store.state.documentKind,
      documentId: tab.id,
      updatedAt: null
    })
  }
  for (const document of recentFiles.value) {
    const key = recentFileKey(document)
    const open = listed.get(key)
    if (open) {
      listed.set(key, { ...open, updatedAt: document.updatedAt })
      continue
    }
    listed.set(key, {
      key,
      name: document.name,
      space: spaceOf(snapshot, key),
      kind: document.documentKind ?? null,
      documentId: null,
      updatedAt: document.updatedAt
    })
  }
  return [...listed.values()]
}

function projects(): WorkProject[] {
  const { spaces } = useWorkStore().snapshot.value
  return [...spaces.values()]
    .sort((a, b) => Number(b.kind === 'device') - Number(a.kind === 'device'))
    .map((space) => ({
      id: space.id,
      name: space.kind === 'device' ? 'This device' : (space.projectId ?? space.id)
    }))
}

/** Where a stored file is, from the recent files that list it: a team file or one in storage. */
function storageLocation(key: FileKey): { location: StorageLocation; documentId: string } | null {
  const recent = recentFiles.value.find((document) => recentFileKey(document) === key)
  if (recent?.kind === 'storage') {
    return { location: storageLocationOf(recent), documentId: recent.documentId }
  }
  if (!key.startsWith(STORAGE_PREFIX)) return null
  const parsed = v.safeParse(storageKeySchema, key.slice(STORAGE_PREFIX.length))
  if (!parsed.success) return null
  const [providerId, documentId] = parsed.output
  return providerId === CLOUD_STORAGE_PROVIDER_ID ? null : { location: { providerId }, documentId }
}

async function openStore(file: WorkFile, activate: boolean): Promise<EditorStore> {
  const stored = storageLocation(file.key)
  if (stored) {
    return openStorageDocumentInNewTab(
      { id: stored.documentId, name: file.name, updatedAt: file.updatedAt ?? '' },
      stored.location,
      { activate }
    )
  }
  if (file.key.startsWith(FILE_PREFIX)) {
    const path = file.key.slice(FILE_PREFIX.length)
    return openFileInNewTab(await readTauriDesignFile(path), { path, activate })
  }
  throw new Error(`"${file.name}" is not open, and this device cannot open it again.`)
}

/**
 * Whether a file an agent opens or makes comes to the front: when asked, and only while the person
 * is not working in a document, as on Home; an agent never moves the person's view.
 */
function comesForward(show: WorkShow): boolean {
  return show === 'front' && activeTab.value?.kind !== 'document'
}

async function open(file: WorkFile, show: WorkShow): Promise<WorkDocument> {
  const activate = comesForward(show)
  const existing = tabFor(file.key)
  if (existing) {
    if (activate) switchTab(existing.id)
    return opened(existing)
  }
  const store = await openStore(file, activate)
  const tab = getTabForStore(store)
  if (!tab) throw new Error(`"${file.name}" closed while it opened.`)
  return opened(tab)
}

/**
 * A new file: in this device's drafts, an unsaved document named as asked, which keeps its
 * recovery copy's key until it is saved. Files in a team project are made where Home makes them,
 * which the agent cannot choose yet.
 */
async function create(request: {
  name: string
  space: SpaceId
  kind: DocumentKind
  show: WorkShow
}): Promise<WorkDocument> {
  if (request.space !== DEVICE_SPACE) {
    throw new Error(
      'Creating a file in a team project is not available to agents yet. Create it in drafts, or ask the person to make it on Home.'
    )
  }
  const tab = createTab(undefined, emptyDocumentGraph(request.kind), {
    activate: comesForward(request.show)
  })
  tab.store.state.documentName = request.name
  return opened(tab)
}

export const appWorkHost: WorkHost = {
  files,
  projects,
  open,
  create,
  brand: brandGuideMarkdown,
  // Loaded when first used: the runs use this host to open their files.
  startRun: async (task, note) => {
    const { startAgentRun } = await import('@/app/forevector/work/agent/runs')
    return startAgentRun(task, { note })
  },
  // Forevector versions: agents outside the app on a task (`versions/agents/app/outside.ts`).
  claimTask: async (task, caller, options) => {
    const { claimForOutsideAgent } = await import('@/app/forevector/versions/agents/app/outside')
    return claimForOutsideAgent(task, caller, options)
  },
  finishTask: async (task, caller, summary) => {
    const { finishForOutsideAgent } = await import('@/app/forevector/versions/agents/app/outside')
    return finishForOutsideAgent(task, caller, summary)
  }
}

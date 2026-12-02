/**
 * A canvas project stored on a team server: opened from its link (`/canvas?server=…&cloud=…`),
 * saved to a team's project or drafts, shared through the team's share dialog, and joined live.
 * The server keeps each save as a revision holding the whole project (`src/app/cloud/canvas`);
 * here the project's files live in a store (`files.ts`), written as the canvas saves and sent to
 * the server shortly after. In a live room only one editor, the room's saver, sends them: the
 * room holds everyone's edits, so the last save wins and loses nothing.
 */
import { computed, shallowRef, triggerRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import {
  cloudCanvasFailureOf,
  cloudCanvasLinkOf,
  cloudCanvasRoom,
  cloudCanvasURL,
  createCloudCanvas,
  openCloudCanvasLink,
  saveCloudCanvasDocument,
  type CanvasFolder,
  type CloudCanvasDestination,
  type CloudCanvasFailure,
  type CloudCanvasLink,
  type CloudCanvasRef,
  type CloudCanvasRoom,
  type CloudCanvasRoomEvents
} from '@/app/cloud/integration'

import type { ProjectFileStore } from './files'
import { projectFromFiles, projectTexts, type CanvasProject } from './project'
import { bump, openProject, project, projectError, readOnly, saveState } from './state'

export type {
  CloudCanvasDestination,
  CloudCanvasFailure,
  CloudCanvasLink,
  CloudCanvasRef,
  CloudCanvasRoom
}

/** Where a stored canvas's last save stands: on the server, on its way, waiting, or refused. */
export type CloudCanvasSaveState = 'saved' | 'saving' | 'unsaved' | 'failed'

/** How long the store waits after the canvas's last write before it sends the project. */
const COMMIT_DELAY_MS = 400

/** The canvas open from a team server, as the header and share dialog show it. */
export type CloudCanvasSession = {
  ref: CloudCanvasRef
  link: CloudCanvasLink
  name: string
  /** `view` for people who may only look at the canvas; it is read-only for them. */
  permission: 'view' | 'edit'
  canManageSharing: boolean
}

/** Every stored canvas's last save, by document. */
const saveStates = shallowRef<ReadonlyMap<string, CloudCanvasSaveState>>(new Map())

function setSaveState(documentId: string, state: CloudCanvasSaveState): void {
  const next = new Map(saveStates.value)
  next.set(documentId, state)
  saveStates.value = next
}

/** A stored canvas's files, held here and sent to its server after the canvas writes them. */
export class CloudCanvasStore implements ProjectFileStore {
  readonly texts: Map<string, string>
  readonly assets: Map<string, Uint8Array>
  /**
   * Whether this browser sends the project to the server. In a live room only the room's saver
   * does; everyone else's writes stay here, since the saver's copy holds them too.
   */
  saver = true
  private revisionId: string | null
  private timer: ReturnType<typeof setTimeout> | undefined
  private sending: Promise<void> | null = null
  private pending = false
  private clock = 0

  constructor(
    readonly session: CloudCanvasSession,
    folder: CanvasFolder,
    revisionId: string | null
  ) {
    this.texts = new Map(Object.entries(folder.texts))
    this.assets = new Map(Object.entries(folder.assets))
    this.revisionId = revisionId
  }

  get writable(): boolean {
    return this.session.permission === 'edit'
  }

  get location(): string {
    return this.session.name
  }

  read(path: string): string | null {
    return this.texts.get(path) ?? null
  }

  async write(path: string, data: string | Blob): Promise<number> {
    if (typeof data === 'string') {
      this.texts.set(path, data)
      this.assets.delete(path)
    } else {
      this.assets.set(path, new Uint8Array(await data.arrayBuffer()))
      this.texts.delete(path)
    }
    this.changed()
    // Each write a later time than the last, as a folder's files have.
    this.clock = Math.max(Date.now(), this.clock + 1)
    return this.clock
  }

  remove(path: string): void {
    if (!this.texts.delete(path) && !this.assets.delete(path)) return
    this.changed()
  }

  /** Nothing changes the files but this canvas, so there is never anything to take in. */
  times(): Map<string, number> {
    return new Map()
  }

  list(folder: string): string[] {
    const prefix = folder.endsWith('/') ? folder : `${folder}/`
    return [...this.texts.keys()]
      .filter((path) => path.startsWith(prefix) && path.endsWith('.json'))
      .map((path) => path.slice(prefix.length))
      .filter((name) => !name.includes('/') && !name.startsWith('$'))
  }

  /** The files as the server keeps them. */
  folder(): CanvasFolder {
    return { texts: Object.fromEntries(this.texts), assets: Object.fromEntries(this.assets) }
  }

  private changed(): void {
    setSaveState(this.session.ref.documentId, 'unsaved')
    clearTimeout(this.timer)
    this.timer = setTimeout(() => void this.commit(), COMMIT_DELAY_MS)
  }

  /**
   * Sends the project to the server now, if this browser is the saver and there is something to
   * send; one save at a time, and one more after it when the canvas wrote meanwhile.
   */
  async commit(): Promise<void> {
    clearTimeout(this.timer)
    if (!this.saver || !this.writable) return
    if (this.sending) {
      this.pending = true
      return this.sending
    }
    const documentId = this.session.ref.documentId
    // The header's title is the canvas's name: renamed there, it is renamed on the server, as
    // Home and the share dialog show it, since a save carries the name it is stored under.
    const title = storeOf(project.value) === this ? project.value?.manifest.title?.trim() : ''
    if (title) this.session.name = title
    setSaveState(documentId, 'saving')
    this.sending = (async () => {
      try {
        const saved = await saveCloudCanvasDocument({
          ref: this.session.ref,
          folder: this.folder(),
          name: this.session.name,
          baseRevision: this.revisionId
        })
        this.revisionId = saved.revisionId
        setSaveState(documentId, 'saved')
      } catch (error) {
        setSaveState(documentId, 'failed')
        projectError.value = cloudCanvasFailureText(cloudCanvasFailureOf(error))
      } finally {
        this.sending = null
      }
    })()
    await this.sending
    if (this.pending) {
      this.pending = false
      await this.commit()
    }
  }
}

function storeOf(current: CanvasProject | null): CloudCanvasStore | null {
  const source = current?.source
  return source?.kind === 'store' && source.store instanceof CloudCanvasStore ? source.store : null
}

/** The canvas open now, when it is stored on a team server. */
export const cloudCanvas = computed<CloudCanvasSession | null>(
  () => storeOf(project.value)?.session ?? null
)

/** The open stored canvas's last save, or null when the canvas is not stored on a team server. */
export const cloudCanvasSaveState = computed<CloudCanvasSaveState | null>(() => {
  const session = cloudCanvas.value
  return session ? (saveStates.value.get(session.ref.documentId) ?? 'saved') : null
})

/** The open stored canvas's address, to copy and send. */
export const cloudCanvasLink = computed(() =>
  cloudCanvas.value ? cloudCanvasURL(cloudCanvas.value.link) : null
)

/** Whether the canvas's share dialog shows. */
export const cloudCanvasShareOpen = shallowRef(false)
/** Whether the dialog that saves the canvas to a team shows. */
export const cloudCanvasSaveOpen = shallowRef(false)

export function cloudCanvasFailureText(failure: CloudCanvasFailure): string {
  const texts: Record<CloudCanvasFailure, string> = {
    'unknown-server': 'This canvas is on a team server this app has not signed in to.',
    'signed-out': 'Sign in to the team server from Home to open this canvas.',
    'not-found': 'This canvas does not exist or is not shared with you.',
    forbidden: 'You can view this canvas but not change it.',
    'not-canvas': 'This file is not a canvas. Open it from Home.',
    unavailable: 'The team server could not be reached. Try again.'
  }
  return texts[failure]
}

/** Reads a stored canvas from its server, as a project that saves back there. */
export async function loadCloudCanvas(link: CloudCanvasLink): Promise<CanvasProject> {
  try {
    const opened = await openCloudCanvasLink(link)
    const session: CloudCanvasSession = {
      ref: opened.ref,
      link: opened.link,
      name: opened.summary.name,
      permission: opened.access.permission === 'edit' ? 'edit' : 'view',
      canManageSharing: opened.access.canManageSharing
    }
    const store = new CloudCanvasStore(session, opened.folder, opened.revisionId)
    const loaded = projectFromFiles(opened.folder.texts, { kind: 'store', store }, session.name)
    // Renamed from Home, the server's name is newer than the one the bundle was saved with.
    loaded.manifest.title = session.name
    return loaded
  } catch (error) {
    throw new Error(cloudCanvasFailureText(cloudCanvasFailureOf(error)), { cause: error })
  }
}

/**
 * Opens the stored canvas a route's query names (`?server=…&cloud=…`); false when it names none.
 * A canvas that cannot be opened shows why, in place of the canvas.
 */
export async function openCloudCanvasFromQuery(
  query: Readonly<Record<string, unknown>>
): Promise<boolean> {
  const link = cloudCanvasLinkOf(query)
  if (!link) return false
  try {
    openProject(await loadCloudCanvas(link))
  } catch (error) {
    projectError.value = errorMessage(error)
  }
  return true
}

/** A project's place on a team server, when it is stored on one. */
export function cloudLinkOf(current: CanvasProject): CloudCanvasLink | null {
  return storeOf(current)?.session.link ?? null
}

/** Whether the open canvas may only be looked at: it is stored, and shared with this person to view. */
export const viewOnly = computed(() => cloudCanvas.value?.permission === 'view')

// The canvas state refuses every edit while the person may only look, whichever panel asks.
watch(viewOnly, (only) => (readOnly.value = only), { immediate: true })

/**
 * Saves the open canvas to a team server, in a project or the workspace's drafts, and keeps it
 * there from now on: later edits save to it, and its link opens it for the team.
 */
export async function saveCanvasToTeam(target: {
  serverId: string
  workspaceId: string
  projectId: string | null
  name: string
}): Promise<CloudCanvasSession | null> {
  const current = project.value
  if (!current) return null
  try {
    // The name picked in the dialog is the canvas's name from now on, in its header as on the server.
    const name = target.name.trim()
    if (name) current.manifest.title = name
    const texts = await projectTexts(current)
    const created = await createCloudCanvas(target)
    const session: CloudCanvasSession = {
      ref: created,
      link: created.link,
      name: target.name,
      permission: 'edit',
      canManageSharing: true
    }
    const store = new CloudCanvasStore(session, { texts, assets: {} }, null)
    await store.commit()
    current.source = { kind: 'store', store }
    for (const file of current.files.values()) file.dirty = false
    current.manifestDirty = false
    saveState.value = 'saved'
    triggerRef(project)
    bump()
    history.replaceState(history.state, '', cloudCanvasURL(created.link))
    return session
  } catch (error) {
    projectError.value = cloudCanvasFailureText(cloudCanvasFailureOf(error))
    return null
  }
}

/**
 * The live room of the open stored canvas, for `live.ts`: join with `room.join(room.roomId)` in
 * place of `joinCollabRoom`, and keep the canvas read-only when `room.permission` is `view`.
 * Null when the canvas is not stored on a team server.
 */
export async function cloudCanvasLiveRoom(
  events: CloudCanvasRoomEvents = {}
): Promise<CloudCanvasRoom | null> {
  const session = cloudCanvas.value
  return session ? cloudCanvasRoom(session.ref.serverId, session.ref.documentId, events) : null
}

/**
 * Says whether this browser saves the open stored canvas: in a live room only the saver does,
 * as `live.ts` elects it. Becoming the saver sends what the room holds unsaved.
 */
export function setCloudCanvasSaver(saver: boolean): void {
  const store = storeOf(project.value)
  if (!store || store.saver === saver) return
  store.saver = saver
  if (saver) void store.commit()
}

/**
 * Forevector: every file Home knows, for its list and its Board: this device's recent files, files
 * opened from a handle, unsaved copies and canvas projects, the storage bucket's files, and the
 * files of the server Home shows, its workspaces' and those shared with the person. Each comes
 * once, under the project it is filed in, with its archive mark and open work from the work store,
 * and opens, previews and leaves Recents the way its source does. A branch's hidden copy is never
 * one of them (`isBranchDocument`).
 */
import { useWindowFocus, watchImmediate } from '@vueuse/core'
import { computed, type Ref } from 'vue'
import { useRouter } from 'vue-router'

import { errorMessage } from '@open-pencil/std/errors'
import { useMessages } from '@open-pencil/vue/i18n'

import { recentCanvasList } from '@/app/forevector/canvas/recents'
import { recentFileHandleList } from '@/app/forevector/file-recents'
import { copyName } from '@/app/forevector/home/card-actions'
import {
  duplicateHomeRow,
  homeRowActions,
  homeRowEditableName,
  homeRowLink,
  openHomeRowInNewTab,
  renameHomeRow,
  type HomeRowPlace
} from '@/app/forevector/home/row-actions'
import { openWorkByFile, withoutBranchDocuments } from '@/app/forevector/versions/board/files'
import { useWorkStore } from '@/app/forevector/work/use'
import { useNotificationMessages } from '@/app/i18n/notifications'
import type { StorageDocument } from '@/app/integrations/storage'
import { useRecentFilesWorkspace } from '@/app/recent-files/workspace'
import { toast } from '@/app/shell/ui'
import { activeStorageLocation } from '@/app/storage/workspace/source'
import { allTabs } from '@/app/tabs'
import {
  recoverable,
  refreshRecoverableSnapshots,
  useRecoverableWorkspace
} from '@/app/tabs/recovery'
import { isTauri } from '@/app/tauri/env'

import {
  forgetHomeRow,
  forgettable,
  movableHomeRow,
  moveHomeRow,
  openHomeRow,
  storedHomeRow
} from './actions'
import { useCloudFiles, useMembers, useStoredPreviews } from './feeds'
import { joinWork, mergeHomeFiles, writable as storeWritable } from './model'
import {
  canvasHomeFile,
  cloudHomeFile,
  DEVICE_PROJECT,
  handleHomeFile,
  recentHomeFile,
  STORAGE_PROJECT,
  storageHomeFile,
  unsavedHomeFile,
  type HomeListRow,
  type HomePlaces
} from './sources'

export type { HomeFileSource, HomeListFile, HomeListRow } from './sources'
export type { HomeMember } from './feeds'

/** The storage bucket Home lists, as `HomeWorkspace` reads it. */
interface HomeStorage {
  documents: Readonly<Ref<readonly StorageDocument[]>>
  lastRefreshedAt: Readonly<Ref<Date | null>>
  previewURL: (id: string) => string | null
  loadPreview: (id: string) => void
  /** The bucket's name, the project its files are filed under. */
  label: Readonly<Ref<string>>
}

export interface HomeFilesOptions {
  /** The server Home shows, while signed in. */
  serverId: Readonly<Ref<string | null>>
  /** Its workspaces, which name a recent file's place before the server lists it. */
  workspaces: Readonly<Ref<readonly { id: string; name: string }[]>>
  storage: HomeStorage
}

export function useHomeFiles({ serverId, workspaces, storage }: HomeFilesOptions) {
  const store = useWorkStore()
  const router = useRouter()
  const teams = useMessages('cloud/teams')
  const fileMessages = useMessages('files')
  const cloudMessages = useMessages('cloud/editor')
  const notifications = useNotificationMessages()

  const recents = useRecentFilesWorkspace()
  // Unsaved copies keep a cover of their own; a closed tab or another window can leave one.
  const unsaved = useRecoverableWorkspace()
  const focused = useWindowFocus()
  watchImmediate([() => allTabs.value.length, focused], () => {
    refreshRecoverableSnapshots().catch((error: unknown) => {
      console.warn('[Recovery] Failed to list snapshots:', error)
    })
  })
  const cloud = useCloudFiles(serverId)
  const storedPreview = useStoredPreviews(store)

  const members = useMembers(serverId, store)

  const places = computed<HomePlaces>(() => ({
    drafts: { id: DEVICE_PROJECT, name: teams.value.drafts },
    bucket: { id: STORAGE_PROJECT, name: storage.label.value },
    storageProviderId: activeStorageLocation().providerId,
    workspaceName: (id) =>
      workspaces.value.find((entry) => entry.id === id)?.name ?? cloudMessages.value.workspace,
    serverId: serverId.value
  }))

  const rows = computed<HomeListRow[]>(() => {
    const at = places.value
    // Listings first: they know a file's project, owner and description.
    const files = mergeHomeFiles([
      ...cloud.documents.value.map((item) => cloudHomeFile(item.file, at)),
      ...storage.documents.value.map((document) => storageHomeFile(document, at)),
      ...recents.documents.value.map((document) => recentHomeFile(document, at)),
      ...recentFileHandleList.value.map((file) => handleHomeFile(file, at)),
      ...recoverable.value.map((snapshot) => unsavedHomeFile(snapshot, at)),
      ...recentCanvasList.value.map((canvas) => canvasHomeFile(canvas, at))
    ])
    const snapshot = store.snapshot.value
    return withoutBranchDocuments(joinWork(files, snapshot), snapshot)
  })
  /** Each file's open tasks, by its work key. */
  const openWork = computed(() => openWorkByFile(store.snapshot.value))

  /** A row's picture: the work store's first, else the one its source keeps. */
  function previewURL(row: HomeListRow): string | null {
    const stored = storedPreview(row)
    if (stored) return stored
    const { source } = row
    if (source.kind === 'recent') return recents.previewURL(source.document.id)
    if (source.kind === 'storage') return storage.previewURL(source.document.id)
    if (source.kind === 'cloud') return cloud.previewURL(source.file.document.id)
    if (source.kind === 'unsaved') return unsaved.previewURL(source.snapshot.id)
    return null
  }

  /** Starts loading a row's picture, for a card that shows it. */
  function loadPreview(row: HomeListRow): void {
    const { source } = row
    if (source.kind === 'recent') recents.loadPreview(source.document.id)
    else if (source.kind === 'storage') storage.loadPreview(source.document.id)
    else if (source.kind === 'cloud') cloud.loadPreview(source.file.document.id)
    else if (source.kind === 'unsaved') unsaved.loadPreview(source.snapshot.id)
  }

  const failed = (error: unknown) => {
    toast.error(notifications.value.operationFailed({ error: errorMessage(error) }))
  }

  /** Changes a file's mark in the work store, saying why when it cannot. */
  function mark(change: Promise<void>): Promise<void> {
    return change.catch(failed)
  }

  // Forevector: the menu's Open in new tab, Copy link, Rename and Duplicate (row-actions.ts).
  const place = (): HomeRowPlace => ({ serverId: serverId.value, desktop: isTauri() })
  const refreshed = () => void Promise.all([cloud.refresh(), recents.refresh()]).catch(failed)

  return {
    rows,
    openWork,
    members,
    loading: computed(() => cloud.loading.value && cloud.documents.value.length === 0),
    previewURL,
    loadPreview,
    /** Whether the work store holds a row's file, so its archive mark can change. */
    writable: (row: HomeListRow) => storeWritable(row, store.snapshot.value),
    setArchived: (row: HomeListRow, archived: boolean) =>
      row.ref ? mark(store.setArchived([row.ref], archived)) : Promise.resolve(),
    /** Opens a row's file in a tab, or its canvas project in the canvas, saying why it cannot. */
    open: async (row: HomeListRow) => {
      try {
        await openHomeRow(row, {
          serverId: serverId.value,
          // Before the bucket first lists, an empty list would hide the revision to check.
          listed: storage.lastRefreshedAt.value ? storage.documents.value : undefined,
          goTo: (path = '/canvas') => void router.push(path)
        })
      } catch (error) {
        toast.error(
          notifications.value.openFileFailed({ name: row.name, error: errorMessage(error) })
        )
      }
    },
    /** The reference's menu items a row's file can carry out where it is. */
    actions: (row: HomeListRow) => homeRowActions(row, place()),
    editableName: homeRowEditableName,
    rename: (row: HomeListRow, name: string) =>
      renameHomeRow(row, name, place()).then(refreshed, failed),
    /** Copies a row's file beside it, as "<name> copy", numbered when a file has that name. */
    duplicate: (row: HomeListRow) => {
      const name = copyName(
        homeRowEditableName(row),
        fileMessages.value.cardCopyName,
        rows.value.map((other) => other.name)
      )
      return duplicateHomeRow(row, name, place()).then(refreshed, failed)
    },
    copyLink: (row: HomeListRow) => {
      const link = homeRowLink(row, serverId.value)
      if (link) navigator.clipboard.writeText(link).catch(failed)
    },
    openInNewTab: (row: HomeListRow) =>
      openHomeRowInNewTab(row, place()).catch((error: unknown) => {
        toast.error(
          notifications.value.openFileFailed({ name: row.name, error: errorMessage(error) })
        )
      }),
    forgettable,
    forget: (row: HomeListRow) => forgetHomeRow(row).catch(failed),
    stored: (row: HomeListRow) => storedHomeRow(row, serverId.value),
    movable: movableHomeRow,
    move: (row: HomeListRow) => moveHomeRow(row, serverId.value),
    refresh: () => Promise.all([cloud.refresh(), recents.refresh()])
  }
}

export type HomeFiles = ReturnType<typeof useHomeFiles>

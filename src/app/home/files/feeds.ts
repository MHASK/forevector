/**
 * Forevector: what Home's files are read with beside the device's own lists: the server's files,
 * its teammates and who of them is online, and the pictures the work store keeps.
 */
import { computedAsync } from '@vueuse/core'
import { computed, onScopeDispose, watch, type Ref } from 'vue'

import { useDocumentWorkspace } from '@open-pencil/vue/document/workspace'

import {
  homeCloudFilesRevision,
  listHomeCloudFiles,
  listHomeCloudMembers,
  loadHomeCloudPreview,
  type HomeCloudFile
} from '@/app/cloud/integration'
import { isSyncedWorkStore } from '@/app/forevector/work/store'
import type { useWorkStore } from '@/app/forevector/work/use'

import { memberColor, type MemberColor } from './model'
import type { HomeListRow } from './sources'

/** A teammate, as the list's faces and its teammate filter show them. */
export interface HomeMember {
  id: string
  name: string
  image: string | null
  /** Their face's ground, 1 to 6. */
  color: MemberColor
  /** Online now, in a project space this device syncs. */
  active: boolean
}

/** The server's files, read again as Home's workspace page reads its own. */
export function useCloudFiles(serverId: Readonly<Ref<string | null>>) {
  const known = new Map<string, HomeCloudFile>()
  const cloud = useDocumentWorkspace<{
    id: string
    name: string
    updatedAt: string
    file: HomeCloudFile
  }>({
    source: {
      async refresh() {
        const id = serverId.value
        const files = id ? await listHomeCloudFiles(id) : []
        known.clear()
        for (const file of files) known.set(file.document.id, file)
        return files.map((file) => ({ ...file.document, file }))
      },
      loadPreview(id) {
        const server = serverId.value
        const file = known.get(id)
        return server && file ? loadHomeCloudPreview(server, file) : Promise.resolve(null)
      }
    },
    refreshInterval: 60_000,
    previewConcurrency: 6
  })
  watch([serverId, homeCloudFilesRevision], () => void cloud.refresh())
  return cloud
}

/**
 * The teammates on the server, each with their face's ground and whether they are online in any
 * project space this device syncs: a peer's presence names its user, and the spaces' peer counts
 * change as people come and go, so this follows them.
 */
export function useMembers(
  serverId: Readonly<Ref<string | null>>,
  store: ReturnType<typeof useWorkStore>
) {
  const listed = computedAsync(async () => {
    const id = serverId.value
    if (!id) return []
    return listHomeCloudMembers(id).catch(() => [])
  }, [])
  const online = computed(() => {
    if (!isSyncedWorkStore(store)) return new Set<string>()
    return new Set(
      store.sync.value.spaces.flatMap((space) =>
        store.peersIn(space.space).map((peer) => peer.user)
      )
    )
  })
  return computed<HomeMember[]>(() =>
    listed.value.map((member) => ({
      ...member,
      color: memberColor(member.id),
      active: online.value.has(member.id)
    }))
  )
}

/** Pictures the work store keeps for files, as object URLs released with the scope. */
export function useStoredPreviews(store: ReturnType<typeof useWorkStore>) {
  const urls = new Map<string, string>()
  onScopeDispose(() => {
    for (const url of urls.values()) URL.revokeObjectURL(url)
  })
  return (row: HomeListRow): string | null => {
    const hash = row.ref ? store.snapshot.value.files.get(row.ref.key)?.previewHash : null
    if (!hash) return null
    const known = urls.get(hash)
    if (known) return known
    const bytes = store.preview(hash)
    if (!bytes) return null
    const url = URL.createObjectURL(new Blob([bytes.slice()], { type: 'image/webp' }))
    urls.set(hash, url)
    return url
  }
}

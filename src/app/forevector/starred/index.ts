/**
 * Forevector: Home's Starred, as Figma's sidebar lists it under the team. The team server keeps
 * the stars of its files and projects per workspace and account; this device keeps the stars of
 * what is on it, so stars work signed out too. One list holds both, newest star first.
 */
import { createSharedComposable, useLocalStorage } from '@vueuse/core'
import { computed, ref, shallowRef, watch } from 'vue'

import type { StarredItem } from '@open-pencil/cloud/contract'
import { errorMessage } from '@open-pencil/std/errors'
import { messageStores } from '@open-pencil/vue/i18n'

import {
  CLOUD_STORAGE_PROVIDER_ID,
  cloudStarredChanged,
  listCloudStarred,
  starCloud,
  unstarCloud
} from '@/app/cloud/integration'
import type { RecentsItem } from '@/app/forevector/home-recents'
import { useHomeLocations } from '@/app/home/locations'
import { toast } from '@/app/shell/ui'

import {
  mergeStarred,
  recentStar,
  sameStar,
  toggledStars,
  type LocalStar,
  type StarredEntry,
  type StarSubject
} from './items'

/** What this device starred, whoever is signed in. */
const localStars = useLocalStorage<LocalStar[]>('forevector:starred-device', [])

function failed(error: unknown) {
  console.warn('[Starred] Could not change a star:', error)
  toast.error(messageStores.files.get().starFailed({ error: errorMessage(error) }))
}

/**
 * The workspace whose stars Home lists, as the sidebar picks its team: the one last opened, or
 * the person's first; never the community gallery.
 */
function useStarScope() {
  const places = useHomeLocations()
  const last = ref<string | null>(null)
  watch(
    places.workspace,
    (shown) => {
      if (shown && !shown.public) last.value = shown.id
    },
    { immediate: true }
  )
  return computed(() => {
    const serverId = places.serverId.value
    if (!serverId) return null
    const own = places.workspaces.value.filter((workspace) => !workspace.public)
    const workspace = own.find((entry) => entry.id === last.value) ?? own[0]
    return workspace ? { serverId, workspaceId: workspace.id } : null
  })
}

/** Starred items and starring, one list for every part of Home. */
export const useHomeStarred = createSharedComposable(() => {
  const scope = useStarScope()
  const cloudItems = shallowRef<StarredItem[]>([])
  watch(
    [scope, cloudStarredChanged],
    async ([current]) => {
      if (!current) {
        cloudItems.value = []
        return
      }
      try {
        cloudItems.value = await listCloudStarred(current.serverId, current.workspaceId)
      } catch (error) {
        console.warn('[Starred] Could not list starred items:', error)
        cloudItems.value = []
      }
    },
    { immediate: true }
  )

  const entries = computed<StarredEntry[]>(() => {
    const serverId = scope.value?.serverId
    return mergeStarred(serverId ? { serverId, items: cloudItems.value } : null, localStars.value)
  })

  function starred(subject: StarSubject): boolean {
    if (subject.source === 'local')
      return localStars.value.some((star) => sameStar(star, subject.star))
    return cloudItems.value.some(
      (item) => item.type === subject.target.type && item.id === subject.target.id
    )
  }

  async function toggle(subject: StarSubject): Promise<void> {
    if (subject.source === 'local') {
      localStars.value = toggledStars(localStars.value, subject.star, new Date().toISOString())
      return
    }
    const serverId = scope.value?.serverId
    if (!serverId) return
    const on = starred(subject)
    try {
      await (on ? unstarCloud(serverId, subject.target) : starCloud(serverId, subject.target))
    } catch (error) {
      failed(error)
    }
  }

  /** Takes an entry off the list, as its row's menu does. */
  async function unstar(entry: StarredEntry): Promise<void> {
    if (entry.source === 'local') {
      localStars.value = localStars.value.filter((star) => !sameStar(star, entry.item))
      return
    }
    await unstarCloud(entry.serverId, entry.item).catch(failed)
  }

  /** What a listed recent's star stars, on the server Home shows or on this device. */
  function ofRecent(item: RecentsItem): StarSubject | null {
    return recentStar(item, {
      providerId: CLOUD_STORAGE_PROVIDER_ID,
      serverId: scope.value?.serverId ?? null
    })
  }

  return { entries, scope, starred, toggle, unstar, ofRecent }
})

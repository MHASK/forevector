import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { homeCloudServer } from '@/app/cloud/servers/store'
import {
  homeScope,
  selectHomeScope,
  workspaceBrowser,
  type HomeScope
} from '@/app/cloud/teams/browser'
import { homeLocation } from '@/app/home/location'

/**
 * A workspace of the server Home shows, as its parts in Home's sidebar read it: where
 * it is, the teams and projects it last listed, the place of it Home shows, and choosing another.
 */
export function useCloudWorkspace(workspaceId: MaybeRefOrGetter<string>) {
  const serverId = computed(() => homeCloudServer.value?.id ?? null)
  const place = computed(() =>
    serverId.value ? { serverId: serverId.value, workspaceId: toValue(workspaceId) } : null
  )
  const browser = computed(() =>
    place.value ? workspaceBrowser(place.value.serverId, place.value.workspaceId) : null
  )
  const scope = computed(() => homeScope(toValue(workspaceId), browser.value))
  const open = computed(
    () => homeLocation.value.kind === 'workspace' && homeLocation.value.id === toValue(workspaceId)
  )
  const isActive = (candidate: HomeScope) =>
    open.value &&
    scope.value.kind === candidate.kind &&
    (!('id' in candidate) || ('id' in scope.value && scope.value.id === candidate.id))
  const select = (next: HomeScope) => selectHomeScope(toValue(workspaceId), next)
  return { serverId, place, browser, isActive, select }
}

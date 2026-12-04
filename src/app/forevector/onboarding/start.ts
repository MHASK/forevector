import { computedAsync } from '@vueuse/core'
import { computed, type Ref } from 'vue'

import {
  listHomeCloudFiles,
  listHomeCloudMembers,
  openHomeCloudFile,
  type HomeCloudFile
} from '@/app/cloud/integration'
import { recentFiles, type RecentDocument } from '@/app/recent-files'
import { openRecentDocument } from '@/app/recent-files/workspace'

/** As many recent files as Aura's Open step lists (`OpenProjectScreen.tsx`, `slice(0, 5)`). */
export const ONBOARDING_RECENT_LIMIT = 5

/** A file the last step offers to open again. */
export interface OnboardingRecent {
  id: string
  name: string
  /** Who made it, by account id, when its server says. */
  ownerId: string | null
  /** When it last changed, in ms. */
  at: number
  open: () => Promise<void>
}

const time = (value: string) => Date.parse(value) || 0

/** The newest files first, as many as the step lists. */
export function newestFirst<T extends { at: number }>(files: readonly T[]): T[] {
  return files.toSorted((a, b) => b.at - a.at).slice(0, ONBOARDING_RECENT_LIMIT)
}

function teamRecent(
  serverId: string,
  file: HomeCloudFile,
  goTo: (path: string) => void
): OnboardingRecent {
  return {
    id: `cloud:${file.document.id}`,
    name: file.document.name,
    ownerId: file.ownerId,
    at: time(file.document.updatedAt),
    open: () => openHomeCloudFile(serverId, file, goTo)
  }
}

function deviceRecent(document: RecentDocument): OnboardingRecent {
  return {
    id: `recent:${document.id}`,
    name: document.name,
    ownerId: null,
    at: time(document.updatedAt),
    open: () => openRecentDocument(document)
  }
}

/**
 * Forevector: the last step's recent files. Signed in with a team chosen, the team's files, newest
 * first, each with who made it; otherwise this device's recent files, as Aura lists its recent
 * folders.
 */
export function useOnboardingRecents(options: {
  serverId: Readonly<Ref<string | null>>
  teamId: Readonly<Ref<string | null>>
  goTo: (path: string) => void
}) {
  const team = computedAsync(async () => {
    const serverId = options.serverId.value
    const teamId = options.teamId.value
    if (!serverId || !teamId) return null
    const files = await listHomeCloudFiles(serverId).catch(() => [])
    return newestFirst(
      files
        .filter((file) => file.workspaceId === teamId && !file.shared)
        .map((file) => teamRecent(serverId, file, options.goTo))
    )
  }, null)

  const members = computedAsync(async () => {
    const serverId = options.serverId.value
    if (!serverId || !options.teamId.value) return new Map<string, string>()
    const list = await listHomeCloudMembers(serverId).catch(() => [])
    return new Map(list.map((member) => [member.id, member.name]))
  }, new Map<string, string>())

  return {
    /** Whether the files listed are the team's, not this device's. */
    team: computed(() => team.value !== null),
    files: computed(() => team.value ?? newestFirst(recentFiles.value.map(deviceRecent))),
    /** A teammate's name by account id. */
    ownerName: (id: string | null) => (id ? (members.value.get(id) ?? null) : null)
  }
}

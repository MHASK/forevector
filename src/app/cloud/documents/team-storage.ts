import { CloudAPIError } from '@open-pencil/cloud/client'
import { messageStores } from '@open-pencil/vue/i18n'

import type { StorageLocation } from '@/app/integrations/storage'

import { cloudConnection } from '../sessions/connection'
import { CLOUD_STORAGE_PROVIDER_ID } from '../sessions/token'

/*
 * Forevector: whether a team server stores team files (`capabilities.teamFileStorage`, off unless
 * the deployment turns it on). One that doesn't only coordinates: team files live on members'
 * devices and sync peer to peer, and the files it stored before stay readable, view only.
 */

/**
 * Whether the server stores team files. Servers from before the capability store them, and so
 * does one whose discovery isn't known yet, whose saves then fail as they would anyway.
 */
export function cloudStoresTeamFiles(serverId: string): boolean {
  return cloudConnection(serverId).discovery?.capabilities.teamFileStorage ?? true
}

/** Whether a place is a workspace on a server that stores no team files, which takes no saves. */
export function isCoordinationOnlyPlace(location: StorageLocation | null | undefined): boolean {
  if (location?.providerId !== CLOUD_STORAGE_PROVIDER_ID || !location.profileId) return false
  return !cloudStoresTeamFiles(location.profileId)
}

/** Whether the server refused a write because it stores no team files. */
export function isTeamStorageOff(error: unknown): boolean {
  return error instanceof CloudAPIError && error.code === 'team_storage_off'
}

/** What a save such a server refused, or never got, tells the person. */
export function teamStorageOffText(): string {
  return messageStores['work/team-files'].get().serverKeepsNoFiles
}

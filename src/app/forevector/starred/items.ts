/**
 * Forevector: what Home's Starred holds, apart from where it is kept (`./starred`). Files and
 * projects on a team server are starred there; what is on this device (a file opened by path or,
 * in a browser, by handle, a file in a storage bucket, and a canvas project) is starred on this
 * device, keeping what opens it again.
 */
import type { StarredItem, StarTarget } from '@open-pencil/cloud/contract'
import type { DocumentKind } from '@open-pencil/scene-graph'

import type { RecentCanvas } from '@/app/forevector/canvas/recents'
import type { RecentsItem } from '@/app/forevector/home-recents'
import type { RecentDocument } from '@/app/recent-files'

interface StarBase {
  id: string
  name: string
  /** When it was starred, as an ISO time. */
  starredAt: string
}

/** Something starred on this device, with what opens it again. */
export type LocalStar =
  | (StarBase & { type: 'file'; document: RecentDocument; kind?: DocumentKind })
  | (StarBase & { type: 'handle'; kind?: DocumentKind })
  | (StarBase & { type: 'canvas'; canvas: RecentCanvas })

type Unstarred<T> = T extends LocalStar ? Omit<T, 'starredAt'> : never
/** A local star before it is starred. */
export type NewLocalStar = Unstarred<LocalStar>

/** What a file's star or menu stars or unstars. */
export type StarSubject =
  | { source: 'cloud'; target: StarTarget }
  | { source: 'local'; star: NewLocalStar }

export type StarredEntry =
  | { source: 'cloud'; serverId: string; item: StarredItem }
  | { source: 'local'; item: LocalStar }

export function sameStar(
  a: Pick<LocalStar, 'type' | 'id'>,
  b: Pick<LocalStar, 'type' | 'id'>
): boolean {
  return a.type === b.type && a.id === b.id
}

/**
 * What starring a listed recent stars: a file of the team server Home shows there, anything else
 * on this device. An unsaved copy is not a file yet, so it has no star.
 */
export function recentStar(
  item: RecentsItem,
  cloud: { providerId: string; serverId: string | null }
): StarSubject | null {
  if (item.source === 'unsaved') return null
  if (item.source === 'handle')
    return {
      source: 'local',
      star: { type: 'handle', id: item.file.id, name: item.name, kind: item.file.kind }
    }
  if (item.source === 'canvas')
    return {
      source: 'local',
      star: { type: 'canvas', id: item.canvas.id, name: item.name, canvas: item.canvas }
    }
  const { document } = item
  if (
    document.kind === 'storage' &&
    document.providerId === cloud.providerId &&
    cloud.serverId !== null &&
    document.profileId === cloud.serverId
  )
    return { source: 'cloud', target: { type: 'document', id: document.documentId } }
  return {
    source: 'local',
    star: { type: 'file', id: document.id, name: item.name, kind: item.kind, document }
  }
}

/** The server's stars and this device's in one list, newest star first. */
export function mergeStarred(
  cloud: { serverId: string; items: readonly StarredItem[] } | null,
  local: readonly LocalStar[]
): StarredEntry[] {
  const entries: StarredEntry[] = [
    ...(cloud?.items ?? []).map((item): StarredEntry => ({
      source: 'cloud',
      serverId: cloud?.serverId ?? '',
      item
    })),
    ...local.map((item): StarredEntry => ({ source: 'local', item }))
  ]
  return entries.toSorted((a, b) => b.item.starredAt.localeCompare(a.item.starredAt))
}

/** A starred entry's kind of file for its mark, or `folder` for a project. */
export function starredKind(entry: StarredEntry): DocumentKind | 'canvas' | 'folder' | undefined {
  if (entry.source === 'cloud') {
    const { item } = entry
    return item.type === 'project' ? 'folder' : item.kind
  }
  const { item } = entry
  return item.type === 'canvas' ? 'canvas' : item.kind
}

/** Adds a star, newest first, or takes it off when there; other stars keep their order. */
export function toggledStars(
  stars: readonly LocalStar[],
  star: NewLocalStar,
  at: string
): LocalStar[] {
  const others = stars.filter((kept) => !sameStar(kept, star))
  if (others.length < stars.length) return others
  return [{ ...star, starredAt: at }, ...others]
}

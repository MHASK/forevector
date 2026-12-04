/**
 * Forevector: a shareable prototype link, `/proto/<room>?page=<page>&start=<frame>`. Its room is
 * the file's live-sharing room: whoever opens the link joins that room, gets the file from the
 * people in it, never from a server, and sees only the prototype, played from its frame. The room
 * ID is the access, as for a room link: whoever has the link and can reach the file can view it.
 */
import { isRoomId } from '@/app/collab/room/id'

export const PROTOTYPE_ROUTE_PREFIX = '/proto/'

export interface PrototypeLink {
  roomId: string
  /** The page to play; null plays the page the file opens on. */
  pageId: string | null
  /** The frame to start from; null starts where the player would, from the first flow. */
  startId: string | null
}

export function prototypeRoutePath(roomId: string): string {
  return `${PROTOTYPE_ROUTE_PREFIX}${roomId}`
}

/** The link's address under `origin`, as a room link sits under it. */
export function prototypeLinkURL(origin: string, link: PrototypeLink): string {
  const query = new URLSearchParams()
  if (link.pageId) query.set('page', link.pageId)
  if (link.startId) query.set('start', link.startId)
  const search = query.size > 0 ? `?${query.toString()}` : ''
  return `${origin.replace(/\/+$/, '')}${prototypeRoutePath(link.roomId)}${search}`
}

/** A page or frame id from the query: one plain value, or null. */
function queryId(value: unknown): string | null {
  const first = Array.isArray(value) ? value[0] : value
  return typeof first === 'string' && first.length > 0 && first.length <= 64 ? first : null
}

/** The link a route's room and query make, or null when the room is no room ID. */
export function prototypeLinkFromRoute(
  roomId: unknown,
  query: Record<string, unknown>
): PrototypeLink | null {
  if (typeof roomId !== 'string' || !isRoomId(roomId)) return null
  return { roomId, pageId: queryId(query.page), startId: queryId(query.start) }
}

/**
 * The prototype link in what someone pasted: a whole address or only its path. Null when it is
 * not one, so a room link still joins as a room.
 */
export function parsePrototypeLink(text: string): PrototypeLink | null {
  const trimmed = text.trim()
  const index = trimmed.lastIndexOf(PROTOTYPE_ROUTE_PREFIX)
  if (index === -1) return null
  const rest = trimmed.slice(index + PROTOTYPE_ROUTE_PREFIX.length).split('#')[0] ?? ''
  const [path = '', search = ''] = rest.split('?', 2)
  const query = new URLSearchParams(search)
  return prototypeLinkFromRoute(path.replace(/\/+$/, ''), {
    page: query.get('page'),
    start: query.get('start')
  })
}

import { useMessages } from '@open-pencil/vue/i18n'

import { parseRoomInput } from '@/app/collab/room/id'
import { joinRoom } from '@/app/collab/rooms'
import { parsePrototypeLink } from '@/app/forevector/prototype/link'
import { openPrototypeLink } from '@/app/forevector/prototype/viewer'
import { keepLinkCapability } from '@/app/forevector/roles/rooms'

/**
 * Joins the room in a pasted link or ID, in a tab of its own. False when the text is not a room
 * link or ID, so the caller can say so instead of joining a room nobody shared.
 */
export function useJoinRoom() {
  const messages = useMessages('collaboration')
  return (input: string): boolean => {
    // Forevector: a prototype link joins its room read-only and plays the prototype over the tab.
    const prototype = parsePrototypeLink(input)
    if (prototype) {
      // Forevector: the access a link carries goes with it into the room.
      keepLinkCapability(prototype.roomId, input)
      const options = { tabName: messages.value.sharedFile, standalone: false }
      return openPrototypeLink(prototype, options) !== null
    }
    const roomId = parseRoomInput(input)
    if (!roomId) return false
    keepLinkCapability(roomId, input)
    return joinRoom(roomId, { tabName: messages.value.sharedFile }) !== null
  }
}

import { shallowRef, type ShallowRef } from 'vue'

import { roomForStore } from '@/app/collab/rooms'
import type { EditorStore } from '@/app/editor/active-store'

import { canSendChat } from './roles'
import { CHAT_CLOSED, chatWire, reduceChat, type ChatEvent, type ChatState } from './state'

/*
 * Forevector: this tab's cursor chat in its document's room: the state the bubble at your cursor
 * shows, put into the room's presence as it changes (`RoomSession.updateChat`), and taken out a
 * few seconds after it is sent. Nothing of it reaches the document.
 */

interface Controller {
  readonly state: ShallowRef<ChatState>
  timer: ReturnType<typeof setTimeout> | null
}

const controllers = new WeakMap<EditorStore, Controller>()

function controllerOf(store: EditorStore): Controller {
  let controller = controllers.get(store)
  if (!controller) {
    controller = { state: shallowRef(CHAT_CLOSED), timer: null }
    controllers.set(store, controller)
  }
  return controller
}

/** The cursor chat of `store`'s tab, as its bubble shows it. */
export function cursorChatState(store: EditorStore): Readonly<ShallowRef<ChatState>> {
  return controllerOf(store).state
}

/** Whether `store`'s tab may chat: it is in a room, with a role that sends. */
export function canChat(store: EditorStore): boolean {
  const room = roomForStore(store)
  return !!room && canSendChat(room.role.value)
}

/** Moves the chat on by `event`, and tells the room what it shows now. */
export function dispatchChat(store: EditorStore, event: ChatEvent): void {
  const controller = controllerOf(store)
  const previous = controller.state.value
  const next = reduceChat(previous, event)
  if (next === previous) return
  controller.state.value = next
  const wire = chatWire(next)
  const before = chatWire(previous)
  if (wire?.text !== before?.text || wire?.sent !== before?.sent) {
    roomForStore(store)?.updateChat(wire)
  }
  if (controller.timer !== null) {
    clearTimeout(controller.timer)
    controller.timer = null
  }
  if (next.kind === 'sent') {
    controller.timer = setTimeout(
      () => {
        controller.timer = null
        dispatchChat(store, { type: 'tick', now: Date.now() })
      },
      Math.max(0, next.until - Date.now())
    )
  }
}

/** Opens the bubble at the cursor, as `/` does; false when this tab may not chat here. */
export function openCursorChat(store: EditorStore): boolean {
  if (!canChat(store)) return false
  dispatchChat(store, { type: 'open', allowed: true })
  return true
}

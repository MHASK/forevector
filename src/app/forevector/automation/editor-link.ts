import { shallowRef } from 'vue'

/**
 * Forevector: this window's link to the MCP server, as its bridge (`connectAutomation`) last saw
 * it, so Settings can say whether agents reach this window rather than only that a server runs.
 *
 * - `registered`: the socket is open and the editor registered on it.
 * - `connecting`: the socket closed and the bridge is about to connect again.
 * - `taken`: another editor registered with the server since; this one waits to be used again.
 * - `off`: no bridge runs, as before the editor starts or after it stops.
 */
export type EditorLink = 'registered' | 'connecting' | 'taken' | 'off'

export const editorLink = shallowRef<EditorLink>('off')

/** The bridge that runs now, whose reports count; a restart's old one may still be closing. */
let owner: object | null = null
let reconnect: (() => void) | null = null

/** A bridge starts: its reports count from now on, and `again` registers it again. */
export function claimEditorLink(bridge: object, again: () => void): void {
  owner = bridge
  reconnect = again
  editorLink.value = 'connecting'
}

/** What the bridge saw; ignored from one a newer bridge replaced. */
export function reportEditorLink(bridge: object, state: EditorLink): void {
  if (owner === bridge) editorLink.value = state
}

/** The bridge stopped; another may have taken over already. */
export function releaseEditorLink(bridge: object): void {
  if (owner !== bridge) return
  owner = null
  reconnect = null
  editorLink.value = 'off'
}

/** Registers this window with the server again now, taking it back from another editor. */
export function reconnectEditor(): boolean {
  if (!reconnect) return false
  reconnect()
  return true
}

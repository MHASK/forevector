import type { CommentThread } from '@open-pencil/scene-graph'
import { messageStores } from '@open-pencil/vue/i18n'

import { cloudLayerLinkURL } from '@/app/cloud/documents/link'
import type { EditorStore } from '@/app/editor/active-store'
import { notificationMessages } from '@/app/i18n/notifications'
import { toast } from '@/app/shell/ui'
import { writeTauriClipboardText } from '@/app/tauri/clipboard'
import { isTauri } from '@/app/tauri/env'

/**
 * Copy link, as in Figma: a link that opens the document and selects a layer in it, always in
 * Tomadora's own format. A Cloud document links to its address on its own server with
 * `?node=…`; a file on this computer links through the desktop app's `tomadora://` scheme by its
 * name and the layer's, as the app's deep links do. A file the browser opened has no address.
 */

/** The desktop app's link to open a file by name and select a layer by name. */
export function desktopLayerLink(path: string, layerName: string): string {
  const url = new URL('tomadora://open')
  url.searchParams.set('file', path.split(/[\\/]/).pop() ?? path)
  if (layerName) url.searchParams.set('node', layerName)
  return url.href
}

/** The link to a layer of the document in `store`, or null when the document has no address. */
export function layerLink(store: EditorStore, nodeId: string, desktop = isTauri()): string | null {
  const cloud = cloudLayerLinkURL(store, nodeId)
  if (cloud) return cloud
  const path = store.getSourceIdentity().path
  const node = store.graph.getNode(nodeId)
  if (!desktop || !path || !node) return null
  return desktopLayerLink(path, node.name)
}

/**
 * The link to a comment thread (the comment menu's Copy link), or null when the document has no
 * address. A Cloud document's opens the thread: its address with `?node=<page>&comment=<id>`,
 * which its server's emails about comments use too. The desktop app's scheme names a file and a
 * layer or page only, so on a file on this computer the link opens the thread's page by name.
 */
export function commentLink(
  store: EditorStore,
  thread: Pick<CommentThread, 'id' | 'pageId'>,
  desktop = isTauri()
): string | null {
  const cloud = cloudLayerLinkURL(store, thread.pageId)
  if (cloud) {
    const url = new URL(cloud)
    url.searchParams.set('comment', thread.id)
    return url.href
  }
  const path = store.getSourceIdentity().path
  const page = store.graph.getNode(thread.pageId)
  if (!desktop || !path || !page) return null
  return desktopLayerLink(path, page.name)
}

/** Copies the link to a comment thread, saying when the document cannot be linked to. */
export async function copyCommentLink(
  store: EditorStore,
  thread: Pick<CommentThread, 'id' | 'pageId'>
): Promise<void> {
  const link = commentLink(store, thread)
  if (!link) {
    toast.info(messageStores['comments/panel'].get().linkUnavailable)
    return
  }
  await copyLink(link)
}

/** Copies the link to the first selected layer, saying when the document cannot be linked to. */
export async function copyLayerLink(store: EditorStore): Promise<void> {
  const [nodeId] = store.state.selectedIds
  if (nodeId) await copyNodeLink(store, nodeId)
}

/** Copies the link to a layer or a page (the Pages list's Copy link), as `copyLayerLink` does. */
export async function copyNodeLink(store: EditorStore, nodeId: string): Promise<void> {
  const messages = notificationMessages.get()
  const link = layerLink(store, nodeId)
  if (!link) {
    toast.info(messages.layerLinkUnavailable)
    return
  }
  await copyLink(link)
}

/** Puts a link on the clipboard and says so, or that the clipboard could not be reached. */
async function copyLink(link: string): Promise<void> {
  const messages = notificationMessages.get()
  try {
    if (isTauri()) await writeTauriClipboardText(link)
    else await navigator.clipboard.writeText(link)
    toast.info(messages.linkCopied)
  } catch (error) {
    console.warn('Copy link failed', error)
    toast.error(messages.clipboardAccessBlocked)
  }
}

/**
 * Forevector: "Fix with agent" on a comment thread (Wave 1 item 1.5). The thread goes to this
 * device's own agent, the editor's chat on the document in front, as one message: what the thread
 * asks, where it is pinned, the pictures people left in it, and how to answer: make the change,
 * reply in the thread with what changed, and resolve it. Everyone in the file sees the reply and
 * the thread resolve, as they see a person's. An outside agent (Claude Code, Codex) is handed a
 * thread the other way, by @-mentioning it there (`teammates/mentions.ts`, `get_mentions`).
 *
 * Nothing here moves the person's page, viewport or selection: the chat opens beside the canvas
 * and the agent works in its own view.
 */
import { nextTick } from 'vue'

import { resolveEditorProfile, type EditorProfileInputs } from '@open-pencil/core'
import { providerKind } from '@open-pencil/core/constants'
import type { CommentImage, CommentThread, SceneGraph } from '@open-pencil/scene-graph'
import { findLiveCommentThread, liveReplies, readComments } from '@open-pencil/scene-graph/comments'
import { messageStores } from '@open-pencil/vue/i18n'

import { createImagePreviewURL } from '@/app/ai/attachment/image/prepare'
import { MAX_IMAGE_ATTACHMENTS } from '@/app/ai/attachment/image/types'
import type { ReferencedNode } from '@/app/ai/chat/context'
import { floatingChatOpen } from '@/app/ai/chat/panel'
import { isConfigured } from '@/app/ai/chat/storage'
import type { ChatSubmission } from '@/app/ai/chat/submission/types'
import { editorChat } from '@/app/ai/chat/use'
import { designModelProfile, resolveAIModelRole } from '@/app/ai/models'
import { loadPromptEngine } from '@/app/ai/prompts/engine'
import commentFixTemplate from '@/app/ai/prompts/templates/comment-fix.knap.md?raw'
import { getActiveEditorStoreOrNull, type EditorStore } from '@/app/editor/active-store'
import { agentLabel } from '@/app/forevector/teammates/label'
import { showLeftPanel } from '@/app/forevector/workspace'

import { commentImageFile } from './images'

/** One message of the thread as the agent reads it. */
export interface CommentFixMessage {
  readonly author: string
  readonly text: string
  /** Its pictures, by name, in the order they are attached. */
  readonly images: readonly string[]
}

/** What the agent is told about a thread, in the shape `get_mentions` gives outside agents. */
export interface CommentFixBrief {
  readonly thread_id: string
  readonly page: { id: string; name: string }
  readonly layer: { id: string; name: string } | null
  readonly messages: readonly CommentFixMessage[]
  /** Every picture in the thread, first comment first; the chat attaches the first few. */
  readonly images: readonly CommentImage[]
}

function imageName(image: CommentImage, index: number): string {
  return image.name?.trim() || `image ${index + 1}`
}

/** What the agent is told about `thread` in `graph`. */
export function commentFixBrief(graph: SceneGraph, thread: CommentThread): CommentFixBrief {
  const entries = [
    { author: thread.author, text: thread.text, images: thread.images ?? [] },
    ...liveReplies(thread).map((entry) => ({
      author: entry.author,
      text: entry.text,
      images: entry.images ?? []
    }))
  ]
  const images = entries.flatMap((entry) => entry.images)
  let seen = 0
  const messages = entries.map((entry) => ({
    author: entry.author,
    text: entry.text,
    images: entry.images.map((image) => imageName(image, seen++))
  }))
  const layer = thread.nodeId ? graph.getNode(thread.nodeId) : undefined
  return {
    thread_id: thread.id,
    page: {
      id: thread.pageId,
      name: graph.getNode(thread.pageId)?.name ?? thread.pageName ?? ''
    },
    layer: layer ? { id: layer.id, name: layer.name } : null,
    messages,
    images
  }
}

/** The thread as the agent reads it: each message quoted under its author's name. */
export function commentFixConversation(brief: Pick<CommentFixBrief, 'messages'>): string {
  return brief.messages
    .map((message, index) => {
      const said = message.text
        .trim()
        .split('\n')
        .map((line) => `> ${line}`.trimEnd())
        .join('\n')
      const role = index === 0 ? 'commented' : 'replied'
      const pictures =
        message.images.length > 0 ? `\n>\n> (attached: ${message.images.join(', ')})` : ''
      return `**${message.author}** ${role}:\n${said}${pictures}`
    })
    .join('\n\n')
}

/** The layer a thread is pinned to as the chat links it, so the person can open it. */
function layerLink(layer: CommentFixBrief['layer']): string {
  return layer ? `[${layer.name}](tomadora://node/${layer.id})` : ''
}

/**
 * The message the agent gets, from its Knap template; `author` is how it signs its reply, and
 * `attached` how many of the thread's pictures go with it, the rest named but unseen.
 */
export async function renderCommentFix(
  brief: CommentFixBrief,
  author: string,
  attached = Math.min(brief.images.length, MAX_IMAGE_ATTACHMENTS)
): Promise<string> {
  const engine = await loadPromptEngine()
  const text = await engine.renderOrThrow(commentFixTemplate, {
    variables: {
      thread: brief.thread_id,
      page: brief.page.name,
      layer: layerLink(brief.layer),
      conversation: commentFixConversation(brief),
      images: attached,
      unseen: brief.images.length - attached,
      author
    }
  })
  return text.replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * Whether the thread may go to the agent: a model is set up, the tab in `state` can edit, and
 * the thread is open.
 */
export function canFixWithAgent(
  state: EditorProfileInputs | null | undefined,
  thread: Pick<CommentThread, 'resolved' | 'deleted'>,
  configured: boolean
): boolean {
  if (!state || !configured || thread.resolved || thread.deleted) return false
  return resolveEditorProfile(state).edits
}

/**
 * Whether the chat can be shown pictures: it hands them to the Vision model, and refuses a
 * message with pictures while none is set up.
 */
export function chatSeesImages(): boolean {
  const vision = resolveAIModelRole('vision')
  return vision !== null && providerKind(vision.connection.providerID) !== 'harness'
}

/** How this device's agent signs in a room: "Claude · Mo"; its name alone outside one. */
export function commentFixAuthor(agent: string | undefined, person: string | undefined): string {
  return agentLabel(agent?.trim() || 'Agent', person)
}

/** The first line of the thread, as the person's own message in the chat shows it. */
function displayLine(text: string): string {
  const line =
    text
      .split('\n')
      .find((entry) => entry.trim())
      ?.trim() ?? ''
  return line.length > 80 ? `${line.slice(0, 79)}…` : line
}

/** Shows the editor's chat: beside the canvas, or floating over it while the panels are hidden. */
function showChat(store: EditorStore): void {
  if (store.state.showUI) showLeftPanel('agents')
  else floatingChatOpen(store).value = true
}

/**
 * Hands the thread to this device's agent. The message waits behind a reply in progress, as a
 * follow-up does. False when the thread cannot go: it is gone, resolved, or the tab cannot edit.
 */
export async function fixWithAgent(threadId: string, person?: string): Promise<boolean> {
  const store = getActiveEditorStoreOrNull()
  const thread = store ? findLiveCommentThread(readComments(store.graph), threadId) : undefined
  if (!store || !thread || !canFixWithAgent(store.state, thread, isConfigured.value)) return false
  const brief = commentFixBrief(store.graph, thread)
  const author = commentFixAuthor(designModelProfile.value?.name, person)
  const files = chatSeesImages()
    ? brief.images
        .slice(0, MAX_IMAGE_ATTACHMENTS)
        .flatMap((image) => commentImageFile(store.graph, image) ?? [])
    : []
  const modelText = await renderCommentFix(brief, author, files.length)
  const layer = brief.layer ? store.graph.getNode(brief.layer.id) : undefined
  const nodes: ReferencedNode[] = layer
    ? [{ id: layer.id, name: layer.name, type: layer.type }]
    : []
  const messages = messageStores.comments.get()
  const submission: ChatSubmission = {
    modelText,
    displayText: messages.fixRequest({ text: displayLine(thread.text) }),
    images: files.map((file) => ({ file, previewURL: createImagePreviewURL(file) })),
    nodes
  }
  showChat(store)
  // The chat mounts with the pane; it sends a message queued while it is idle at once.
  await nextTick()
  await editorChat.history.initialize().catch(() => undefined)
  editorChat.queue.enqueueMessage(submission, 'follow-up')
  return true
}

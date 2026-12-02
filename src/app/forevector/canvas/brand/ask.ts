/**
 * What the canvas chat sends and where: the request, the kind of work, the selection it points at,
 * and the brand's rules, to the agent picked for that work. Shared by the chat's prompt box and
 * the toolbar's Ask agent, so both send the same way.
 *
 * - With the local bridge connected (`bun scripts/fv-bridge.ts <folder>`), the agent runs in the
 *   project folder and its progress streams into the chat; the files it changes reach the canvas.
 * - Without the bridge, sending copies a ready-to-run command for the agent's CLI.
 */
import { computed, shallowRef, watch } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { fvMessages } from '@/app/forevector/messages'

import { layerDetail, layerKind } from '../inspect'
import { boardSpec, project, revision, selectedBoard, selectedElement } from '../state'
import { cliCommand, taskPrompt, type TaskTarget } from './agents'
import { agentFor, startRun } from './runs'
import { type AgentID, type TaskKind } from './schema'
import { system, systemTokens } from './system'
import { resolveChoice } from './variables'

/** Markup longer than this is cut: the selector finds the rest in the file. */
const MARKUP_LIMIT = 600
/** Named in messages until a folder is known. */
const SOME_FOLDER = 'the project folder'

/** The kind of work the next request is, picked with the agent in the prompt box. */
export const askKind = shallowRef<TaskKind>('design')
/** Whether the next request carries the selection; picking something else brings it back. */
export const withSelection = shallowRef(true)
watch([selectedBoard, selectedElement], () => (withSelection.value = true))

export const bridge = computed(() => {
  const source = project.value?.source
  return source?.kind === 'url' ? (source.bridge ?? null) : null
})

export const projectFolder = computed(() => {
  const source = project.value?.source
  if (bridge.value) return bridge.value.folder
  if (source?.kind === 'directory') return source.folder.name
  if (source?.kind === 'url') return source.base
  return null
})

/** The command that serves the project folder to the canvas and runs agents there. */
export const bridgeCommand = computed(
  () => `bun scripts/fv-bridge.ts ${projectFolder.value ?? '<folder>'}`
)

/** The CLI's version on this machine, as the bridge found it; null without the bridge. */
export function installedVersion(id: AgentID): string | null {
  if (!bridge.value) return null
  return bridge.value.agents[id]?.version ?? null
}

/** A CSS path from the artboard's root to the element, which an agent can find in the file. */
export function cssPath(element: Element): string {
  const parts: string[] = []
  for (let at: Element | null = element; at && at.localName !== 'body'; at = at.parentElement) {
    const parent: Element | null = at.parentElement
    const index = parent ? [...parent.children].indexOf(at) + 1 : 1
    const id = at.id ? `#${at.id}` : ''
    const cls = at.classList[0] ? `.${at.classList[0]}` : ''
    parts.unshift(`${at.localName}${id || cls}:nth-child(${index})`)
  }
  return parts.join(' > ')
}

/** The selection a request points at: the artboard, and the element in it if one is picked. */
export const selectionTarget = computed<TaskTarget | null>(() => {
  void revision.value
  const board = selectedBoard.value
  if (!board) return null
  const element = selectedElement.value
  const html = element?.outerHTML ?? ''
  return {
    board,
    title: boardSpec(board)?.title ?? board,
    element: element
      ? {
          name: `${layerKind(element)} ${layerDetail(element)}`.trim(),
          path: cssPath(element),
          html: html.length > MARKUP_LIMIT ? `${html.slice(0, MARKUP_LIMIT)}…` : html
        }
      : null
  }
})

/** What the next request points at: the selection, unless it was left out. */
export const askTarget = computed(() => (withSelection.value ? selectionTarget.value : null))

/** A target as the chat names it: the element, or the artboard's title. */
export function targetName(target: TaskTarget): string {
  return target.element?.name ?? target.title
}

/**
 * Sends a request: runs the agent through the bridge, or copies its command. Resolves to a line
 * for the prompt box to show (the copy's outcome), or null once a run has started.
 */
export async function ask(request: string, kind = askKind.value): Promise<string | null> {
  const text = request.trim()
  if (!text) return null
  const target = askTarget.value
  const agent = agentFor(kind)
  const prompt = taskPrompt({
    kind,
    request: text,
    target,
    kit: system.value,
    folder: projectFolder.value,
    variables: systemTokens.value ? resolveChoice(systemTokens.value).length : 0
  })
  if (!bridge.value) {
    try {
      await navigator.clipboard.writeText(cliCommand(agent, prompt))
      return fvMessages.agent.copied(projectFolder.value ?? SOME_FOLDER)
    } catch (error) {
      return errorMessage(error)
    }
  }
  startRun({ agent, kind, request: text, target: target ? targetName(target) : null, prompt })
  return null
}

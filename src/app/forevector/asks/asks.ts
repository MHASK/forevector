/**
 * Forevector: every question an agent waits on the person for, as a card in the agent chat,
 * never a window over the file (user, 2026-12-04: "Card in the chat"). From the desktop app
 * (`desktop.ts`): an ACP agent's tool call or mode switch, an outside agent's file or work step
 * through the MCP server. From the page: a chat agent's risky work step
 * (`work/agent/approvals.ts`). Each asks under its call while that call is on screen, else in the
 * editor's chat or Home's agent pane (`placement.ts`); the agent waits until it is answered.
 */
import { computed, shallowRef, type ComputedRef } from 'vue'

import {
  answerApproval,
  approvalAnswer,
  pendingApprovals,
  type PendingApproval
} from '@/app/forevector/work/agent/approvals'
import { ALLOW_MODE } from '@/app/shell/permission/questions'

import { answerDesktopAsk, desktopAsks, followDesktopAsks, type DesktopAsk } from './desktop'

/** A question waiting for the person, wherever it came from. */
export type AgentAsk =
  | {
      readonly key: string
      readonly source: 'desktop'
      /** The tool call it is about, shown in a transcript, if any. */
      readonly toolCallId: string | null
      readonly ask: DesktopAsk
    }
  | {
      readonly key: string
      readonly source: 'work'
      readonly toolCallId: string
      readonly approval: PendingApproval
    }

/** The tool call a desktop question is about, as ACP names it. */
function callOf(ask: DesktopAsk): string | null {
  return ask.question.kind === 'tool' ? (ask.question.params.toolCall.toolCallId ?? null) : null
}

/** Every question waiting, the desktop app's first, each oldest first. */
export function listAsks(
  desktop: readonly DesktopAsk[],
  work: readonly PendingApproval[]
): AgentAsk[] {
  return [
    ...desktop.map((ask): AgentAsk => ({
      key: `desktop:${ask.question.id}`,
      source: 'desktop',
      toolCallId: callOf(ask),
      ask
    })),
    ...work.map((approval): AgentAsk => ({
      key: `work:${approval.toolCallId}`,
      source: 'work',
      toolCallId: approval.toolCallId,
      approval
    }))
  ]
}

const asks = computed(() => listAsks(desktopAsks.value, pendingApprovals.value))

/** The questions waiting, following the desktop app's from the first read on. */
export function useAgentAsks(): ComputedRef<AgentAsk[]> {
  followDesktopAsks()
  return asks
}

/** The question a tool call waits on, if any. */
export function askForCall(toolCallId: string): AgentAsk | undefined {
  return asks.value.find((ask) => ask.toolCallId === toolCallId)
}

/** What each desktop tool call was answered, so its card keeps saying so. */
const answeredCalls = shallowRef<ReadonlyMap<string, boolean>>(new Map())

/** Whether the person allowed a call's question, once answered. */
export function callAnswer(toolCallId: string): boolean | undefined {
  return approvalAnswer(toolCallId) ?? answeredCalls.value.get(toolCallId)
}

/** Whether a desktop question's option lets the agent go on. */
function allows(ask: DesktopAsk, option: string | null): boolean {
  if (option === null) return false
  const { question } = ask
  if (question.kind !== 'tool') return option === ALLOW_MODE
  return question.params.options.some(
    (entry) => entry.optionId === option && entry.kind.startsWith('allow')
  )
}

/** The person's answer from a card: one of the question's options, or null to refuse it. */
export async function answerAsk(ask: AgentAsk, option: string | null): Promise<void> {
  if (ask.source === 'work') {
    answerApproval(ask.toolCallId, option === ALLOW_MODE)
    return
  }
  const taken = await answerDesktopAsk(ask.ask, option)
  if (taken && ask.toolCallId) {
    answeredCalls.value = new Map(answeredCalls.value).set(ask.toolCallId, allows(ask.ask, option))
  }
}

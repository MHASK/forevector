/**
 * Forevector: asking the person before an agent takes a risky work step (plan section 6.5). The
 * question is always a card in the chat, never a window over the file: under the call that asks
 * while its chat is on screen (`ChatToolApprovalCard.vue`), else with the other agents' questions
 * in the editor's chat or Home's agent pane (`src/app/forevector/asks`). The agent waits until
 * the person answers, and a stopped reply refuses.
 */
import { shallowRef } from 'vue'

import { messageStores } from '@open-pencil/vue/i18n'

import type { WorkApproval } from '../tools/host'
import type { WorkRiskKind } from '../tools/risk'

/** A question waiting for the person. */
export interface PendingApproval {
  /** The tool call that asks, whose card shows the question. */
  readonly toolCallId: string
  readonly agent: string
  readonly question: string
  readonly detail: readonly string[]
}

type Answer = (allowed: boolean) => void

const pending = shallowRef<readonly PendingApproval[]>([])
const answers = new Map<string, Answer>()
/** What each call was answered, so its card keeps saying so. */
const answered = shallowRef<ReadonlyMap<string, boolean>>(new Map())

/** Questions waiting for the person, oldest first. */
export const pendingApprovals = pending

/** The question a call waits on, if any. */
export function approvalFor(toolCallId: string): PendingApproval | undefined {
  return pending.value.find((entry) => entry.toolCallId === toolCallId)
}

/** Whether the person allowed a call's step, once answered. */
export function approvalAnswer(toolCallId: string): boolean | undefined {
  return answered.value.get(toolCallId)
}

/** The person's answer from a card; the agent goes on, or reads that it was not allowed. */
export function answerApproval(toolCallId: string, allowed: boolean): void {
  answers.get(toolCallId)?.(allowed)
}

const QUESTIONS: Record<
  WorkRiskKind,
  | 'approveArchive'
  | 'approveMoveProject'
  | 'approveBulkStage'
  | 'approveAssignPeople'
  | 'approveStartAgent'
  | 'approveDiscardChanges'
  | 'approveSaveToPath'
> = {
  archive: 'approveArchive',
  'move-project': 'approveMoveProject',
  'bulk-stage': 'approveBulkStage',
  'assign-people': 'approveAssignPeople',
  'start-agent': 'approveStartAgent',
  'discard-changes': 'approveDiscardChanges',
  'save-to-path': 'approveSaveToPath'
}

/** The question for a step, in the person's language: "Let {agent} archive these files?". */
export function approvalQuestion(agent: string, approval: WorkApproval): string {
  const messages = messageStores['work/agent'].get()
  return messages[QUESTIONS[approval.risk.kind]]({ agent })
}

/**
 * Asks the person about `approval` for the call `toolCallId` of `agent`, and resolves whether
 * they allowed it. Aborting `signal`, as stopping the reply does, takes the question back and
 * refuses. It waits for the person however long.
 */
export function requestApproval(options: {
  toolCallId: string
  agent: string
  approval: WorkApproval
  signal?: AbortSignal
}): Promise<boolean> {
  const { toolCallId, agent, approval, signal } = options
  if (signal?.aborted) return Promise.resolve(false)
  const entry: PendingApproval = {
    toolCallId,
    agent,
    question: approvalQuestion(agent, approval),
    detail: approval.detail
  }
  pending.value = [...pending.value, entry]
  return new Promise<boolean>((resolve) => {
    let settled = false
    const settle = (allowed: boolean) => {
      if (settled) return
      settled = true
      answers.delete(toolCallId)
      signal?.removeEventListener('abort', refuse)
      pending.value = pending.value.filter((candidate) => candidate !== entry)
      answered.value = new Map(answered.value).set(toolCallId, allowed)
      resolve(allowed)
    }
    const refuse = () => settle(false)
    answers.set(toolCallId, settle)
    signal?.addEventListener('abort', refuse, { once: true })
  })
}

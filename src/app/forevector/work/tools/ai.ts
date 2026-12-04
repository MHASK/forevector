/**
 * Forevector: the work tools as the built-in chat's tools, for Home's chat and agent runs. A risky
 * step asks the person under the call that takes it (`agent/approvals.ts`).
 */
import { valibotSchema } from '@ai-sdk/valibot'
import { tool, type ToolResultPart, type ToolSet } from 'ai'

import { isRecord } from '@open-pencil/std/records'

import type { WorkStore } from '../types'
import { runWorkTool, TASK_TOOLS, WORK_TOOLS } from './catalog'
import type { WorkApproval, WorkHost } from './host'

/** What a call's question needs: which call asks, and the reply's stop. */
export interface WorkCall {
  readonly toolCallId: string
  readonly signal?: AbortSignal
}

export interface WorkAIToolOptions {
  store: () => WorkStore
  host: WorkHost
  approve(request: WorkApproval, call: WorkCall): Promise<boolean>
  /**
   * Forevector reviews: an agent run's chat also gets the task tools its task and split runs use
   * (`TASK_TOOLS`); Home's chat does not, as tasks left what people see.
   */
  tasks?: boolean
}

/** A preview image reaches the model as an image, with the rest of the answer as text. */
function modelOutput(output: unknown): ToolResultPart['output'] {
  if (
    isRecord(output) &&
    typeof output.base64 === 'string' &&
    typeof output.mimeType === 'string'
  ) {
    const { base64, mimeType, ...rest } = output
    return {
      type: 'content',
      value: [
        { type: 'text', text: JSON.stringify(rest) },
        { type: 'file', mediaType: mimeType, data: { type: 'data', data: base64 } }
      ]
    }
  }
  return { type: 'json', value: output as never }
}

/** Forevector versions: for agents outside the app only; an app agent's run has its task already. */
const OUTSIDE_ONLY: ReadonlySet<string> = new Set(['claim_task', 'finish_task'])

export function createWorkAITools(options: WorkAIToolOptions): ToolSet {
  return Object.fromEntries(
    [...WORK_TOOLS, ...(options.tasks ? TASK_TOOLS : [])]
      .filter((def) => !OUTSIDE_ONLY.has(def.name))
      .map((def) => [
        def.name,
        tool({
          description: def.description,
          inputSchema: valibotSchema(def.input),
          execute: (args: unknown, { toolCallId, abortSignal }) =>
            runWorkTool(def.name, args, {
              store: options.store(),
              host: options.host,
              approve: (request) => options.approve(request, { toolCallId, signal: abortSignal })
            }),
          toModelOutput: ({ output }) => modelOutput(output)
        })
      ])
  )
}

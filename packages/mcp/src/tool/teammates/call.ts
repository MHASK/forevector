/**
 * Forevector: the teammate tools as the server registers them (`./specs`). Each goes to the app
 * as a command on the document the call names, or the one the session works on, with the
 * session's stamp, so the app answers for that session's agent.
 */
import type { ServerContext } from '@modelcontextprotocol/server'
import * as v from 'valibot'

import { isRecord } from '@open-pencil/std/records'

import { fail, ok, type MCPResult } from '#mcp/result'
import {
  automationTargetSchema,
  sendCommand,
  splitAutomationTarget,
  withTarget,
  type RPCSender
} from '#mcp/tool/rpc'
import { TEAMMATE_TOOLS, type TeammateToolName } from '#mcp/tool/teammates/specs'

/** Has the app answer `name` for the document `args` names, on behalf of `agent`. */
export async function callTeammateTool(
  sendRPC: RPCSender,
  name: TeammateToolName,
  args: Record<string, unknown>,
  agent: unknown
): Promise<MCPResult> {
  try {
    const { target, args: rest } = splitAutomationTarget(args)
    const res = await sendCommand(sendRPC, name, { ...target, ...rest, agent })
    const body = isRecord(res.result) ? { ...res.result } : {}
    return ok(withTarget(body, res), name)
  } catch (e) {
    return fail(e)
  }
}

/** Every teammate tool as the server registers it, with the document target. */
export function teammateTools(
  sendRPC: RPCSender,
  agent: (meta: Record<string, unknown> | undefined) => unknown
) {
  return TEAMMATE_TOOLS.map(
    (spec) =>
      [
        spec.name,
        { inputSchema: v.strictObject({ ...spec.input.entries, ...automationTargetSchema }) },
        (args: Record<string, unknown>, context: ServerContext): Promise<MCPResult> =>
          callTeammateTool(sendRPC, spec.name, args, agent(context.mcpReq._meta))
      ] as const
  )
}

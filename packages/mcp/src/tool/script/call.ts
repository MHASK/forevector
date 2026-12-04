/**
 * Forevector: the script layer tools as the server registers them (`./specs`). Each goes to the
 * app as a command on the document the call names, or the one the session works on, with the
 * session's stamp, so a run says which agent made it.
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
import { SCRIPT_TOOLS, type ScriptToolName } from '#mcp/tool/script/specs'

/** Has the app answer `name` for the document `args` names, on behalf of `agent`. */
export async function callScriptTool(
  sendRPC: RPCSender,
  name: ScriptToolName,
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

/**
 * Every script tool as the server registers it: its name, its input with the document target,
 * and a handler that has the app answer for that document.
 */
export function scriptTools(
  sendRPC: RPCSender,
  agent: (meta: Record<string, unknown> | undefined) => unknown
) {
  return SCRIPT_TOOLS.map(
    (spec) =>
      [
        spec.name,
        { inputSchema: v.strictObject({ ...spec.input.entries, ...automationTargetSchema }) },
        (args: Record<string, unknown>, context: ServerContext): Promise<MCPResult> =>
          callScriptTool(sendRPC, spec.name, args, agent(context.mcpReq._meta))
      ] as const
  )
}

/**
 * Forevector: the design memory's tools as the server registers them (`./specs`). Each goes to
 * the app as a command on the document the call names, or the one the session works on, with the
 * session's stamp, so a suggestion says which agent made it. `get_design_memory` sends the
 * references' previews back as images, with the rest of the answer as text.
 */
import type { ServerContext } from '@modelcontextprotocol/server'
import * as v from 'valibot'

import { isRecord } from '@open-pencil/std/records'

import { fail, ok, type MCPContent, type MCPResult } from '#mcp/result'
import { MEMORY_TOOLS, type MemoryToolName } from '#mcp/tool/memory/specs'
import {
  automationTargetSchema,
  sendCommand,
  splitAutomationTarget,
  withTarget,
  type RPCSender
} from '#mcp/tool/rpc'

const imageSchema = v.object({
  node_id: v.string(),
  base64: v.string(),
  mimeType: v.pipe(v.string(), v.startsWith('image/'))
})
const imagesSchema = v.array(imageSchema)

/** The app's answer as text, and each reference preview it holds as an image after it. */
export function memoryResult(name: string, body: Record<string, unknown>): MCPResult {
  const images = v.safeParse(imagesSchema, body.images)
  if (!images.success) return ok(body, name)
  const text = ok(
    { ...body, images: images.output.map((image) => ({ node_id: image.node_id })) },
    name
  )
  if (text.isError) return text
  const pictures: MCPContent[] = images.output.map((image) => ({
    type: 'image',
    data: image.base64,
    mimeType: image.mimeType
  }))
  return { content: [...text.content, ...pictures] }
}

/** Has the app answer `name` for the document `args` names, on behalf of `agent`. */
export async function callMemoryTool(
  sendRPC: RPCSender,
  name: MemoryToolName,
  args: Record<string, unknown>,
  agent: unknown
): Promise<MCPResult> {
  try {
    const { target, args: rest } = splitAutomationTarget(args)
    const res = await sendCommand(sendRPC, name, { ...target, ...rest, agent })
    const body = isRecord(res.result) ? { ...res.result } : {}
    return memoryResult(name, withTarget(body, res))
  } catch (e) {
    return fail(e)
  }
}

/**
 * Every memory tool as the server registers it: its name, its input with the document target,
 * and a handler that has the app answer for that document.
 */
export function memoryTools(
  sendRPC: RPCSender,
  agent: (meta: Record<string, unknown> | undefined) => unknown
) {
  return MEMORY_TOOLS.map(
    (spec) =>
      [
        spec.name,
        { inputSchema: v.strictObject({ ...spec.input.entries, ...automationTargetSchema }) },
        (args: Record<string, unknown>, context: ServerContext): Promise<MCPResult> =>
          callMemoryTool(sendRPC, spec.name, args, agent(context.mcpReq._meta))
      ] as const
  )
}

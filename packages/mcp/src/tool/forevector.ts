import type { McpServer, ToolCallback } from '@modelcontextprotocol/server'
import type * as v from 'valibot'

import type { PathAccess, PathConsent } from '#mcp/consent'
import { importHTMLTool } from '#mcp/tool/html'
import { memoryTools } from '#mcp/tool/memory/call'
import type { RPCSender } from '#mcp/tool/rpc'
import type { toolInputSchema } from '#mcp/tool/schema'
import { scriptTools } from '#mcp/tool/script/call'
import { registerSkillPrompts } from '#mcp/tool/skills/prompts'
import { teammateTools } from '#mcp/tool/teammates/call'
import { workTools } from '#mcp/tool/work/call'

/**
 * Forevector: the tools Tomadora adds to the MCP server, registered through one call in
 * `registration.ts` so that upstream file keeps a single hook.
 */

/** `registerTools`'s own `register`. */
export type ToolRegistrar = <InputArgs extends v.GenericSchema>(
  name: string,
  toolOptions: { description?: string; inputSchema: InputArgs; advertised?: v.GenericSchema },
  handler: ToolCallback<ReturnType<typeof toolInputSchema<InputArgs>>>
) => unknown

/** What the tools need from `registerTools`, by the names it has there. */
export interface ForevectorToolContext {
  sendRPC: RPCSender
  options: { pathConsent?: PathConsent }
  mcpServer: McpServer
  resolvedRoot: string | null
  consent: (tool: string, access: PathAccess) => (path: string) => Promise<void>
  agent: (meta: Record<string, unknown> | undefined) => unknown
}

export function registerForevectorTools(
  register: ToolRegistrar,
  { sendRPC, options, mcpServer, resolvedRoot, consent, agent }: ForevectorToolContext
): void {
  // Home's work tools, a risky step asking the person first.
  for (const tool of workTools(sendRPC, options.pathConsent, mcpServer.server, agent)) {
    register(...tool)
  }
  // HTML as layers.
  register(...importHTMLTool(sendRPC, resolvedRoot, consent, agent))
  // A file's design memory, which agents read and only suggest rules to.
  for (const tool of memoryTools(sendRPC, agent)) register(...tool)
  // Who else works in the room, the frames agents hold, and comments addressed to an agent.
  for (const tool of teammateTools(sendRPC, agent)) register(...tool)
  // Script layers: frames whose children a script builds, read, written and run again.
  for (const tool of scriptTools(sendRPC, agent)) register(...tool)
  // The app's skills as prompts, and their files, the design memory and the brand as resources.
  registerSkillPrompts(mcpServer, { sendRPC, root: resolvedRoot, agent })
}

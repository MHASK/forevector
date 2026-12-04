/**
 * Forevector: the desktop app's record of approved stdio MCP servers
 * (`desktop/src/host/user_mcp.rs`): approve one after the person allowed its command line,
 * forget one they removed, and read what one was approved as.
 */
import { invoke } from '@tauri-apps/api/core'
import * as v from 'valibot'

import { IS_TAURI } from '@open-pencil/core/constants'

import type { MCPStdioApproval, MCPStdioServerID } from './types'

const approvalSchema = v.nullable(
  v.object({ command: v.string(), args: v.array(v.string()), envKeys: v.array(v.string()) })
)

function desktopOnly(): void {
  if (!IS_TAURI) throw new Error('MCP servers that run on this computer need the desktop app.')
}

/**
 * Records the person's approval. `env` replaces the server's variables; `keep` keeps the values
 * approved before, for an edit that left them alone.
 */
export async function approveMCPStdioServer(
  id: MCPStdioServerID,
  command: string,
  args: readonly string[],
  env: Record<string, string> | 'keep'
): Promise<void> {
  desktopOnly()
  // Kept values stay with the app; asking it to keep them sends none from here.
  await invoke('mcp_stdio_approve', {
    id,
    server: { command, args, env: env === 'keep' ? {} : env },
    keepEnv: env === 'keep'
  })
}

export async function forgetMCPStdioServer(id: MCPStdioServerID): Promise<void> {
  if (!IS_TAURI) return
  await invoke('mcp_stdio_forget', { id })
}

export async function readMCPStdioApproval(id: MCPStdioServerID): Promise<MCPStdioApproval | null> {
  if (!IS_TAURI) return null
  return v.parse(approvalSchema, await invoke<unknown>('mcp_stdio_approval', { id }))
}

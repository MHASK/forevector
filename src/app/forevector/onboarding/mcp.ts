import { getMCPClientToken } from '@/app/automation/mcp/client-token'
import { mcpRuntime } from '@/app/automation/mcp/runtime'
import { agentPairingSetup } from '@/app/cloud/pairing/setup'
import {
  launcherPort,
  readMCPLauncher,
  terminalAgentSetup
} from '@/app/forevector/automation/terminal-agents'

/**
 * Forevector: the command that adds this app's own MCP server to Claude Code, for the AI step's
 * "Copy the MCP command", as Settings › AI words it: on the desktop, the app's own launcher, which
 * needs no token and survives restarts; in a browser on the dev server, its address and the token
 * agents connect with when the server asks for one, as pairing words it.
 */
export async function localMCPCommand(): Promise<string> {
  const launcher = await readMCPLauncher()
  if (launcher) return terminalAgentSetup(launcher.path, launcherPort()).claudeCode
  const token = await getMCPClientToken()
  const { claudeCode } = agentPairingSetup(mcpRuntime.endpoint, token ?? '')
  // A server without authentication takes no header.
  return token ? claudeCode : claudeCode.replace(/ --header ".*"$/, '')
}

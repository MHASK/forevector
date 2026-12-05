import { agentDiscovery } from './discovery'

export { AgentNotInstalledError } from './not-installed'

/** What an agent chat needs before it can start; the chat names the fix. */
export type AgentSetupProblem = 'companion-missing' | 'pi-sign-in' | 'pi-model'

/** A chat that cannot start until setup is finished; the chat names the fix. */
export class AgentSetupError extends Error {
  constructor(readonly problem: AgentSetupProblem) {
    super(`Agent setup is incomplete: ${problem}`)
    this.name = 'AgentSetupError'
  }
}

type AgentDiscovery = Pick<
  typeof agentDiscovery,
  'supported' | 'refresh' | 'error' | 'harnessAvailable'
>

/**
 * Checks the companion an agent chat starts, so a Pi chat in a build without Pi's harness fails
 * with a reason instead of an opaque process error. A failed lookup does not block the chat. ACP
 * agents need nothing more: the MCP server the app ships always matches it.
 */
export async function assertAgentReady(
  agent: 'acp' | 'pi',
  discovery: AgentDiscovery = agentDiscovery
): Promise<void> {
  if (!discovery.supported || agent !== 'pi') return
  await discovery.refresh(true)
  if (discovery.error.value === 'lookup') return
  if (!discovery.harnessAvailable.value) throw new AgentSetupError('companion-missing')
}

import type { ACPAgentDef } from '@onnich/core/constants'

/** The command that installs an agent by hand, in the shell this platform opens by default. */
export function agentInstallCommand(agent: ACPAgentDef, windows: boolean): string | null {
  return (windows ? agent.windowsInstallCommand : undefined) ?? agent.installCommand ?? null
}

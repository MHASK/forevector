import { type ACPAgentDef } from '@onnich/core/constants'

import { isSignedIn } from '@/app/ai/agents/acp/auth/status'
import { detectUserAgent } from '@/app/tauri/command'

import { type AgentAccount } from './accounts'
import { agentInstallCommand } from './companions'
import { type DetectedAgent, type DiscoveryError } from './discovery'

/** What setup knows about one coding agent and the MCP server it needs. */
export interface AgentSetupState {
  /** False where agents cannot run, so only manual instructions apply. */
  supported: boolean
  /** A check has finished, so a later one keeps showing its results. */
  checked: boolean
  scanning: boolean
  detected: DetectedAgent | null
  /**
   * Onnich's MCP server, through which agents reach the canvas. The desktop app ships it, so
   * only a build without it, such as one made from source, lacks it; nothing installs it.
   */
  bridge: boolean
  /** npm, which one-click installation of an agent's adapter runs. */
  npm: boolean
  /** Installing the agent's adapter needs administrator rights; absent means no. */
  adapterNeedsAdmin?: boolean
  installingAgent: boolean
  error: DiscoveryError | null
  /** The account the agent uses, read from the agent once its adapter is installed. */
  account?: AgentAccount
}

/** What setup knows about Pi: whether this build ships the harness companion that runs it. */
export interface PiSetupState {
  supported: boolean
  checked: boolean
  /** The `onnich-harness` companion that runs Pi, which no release bundles yet. */
  companion: boolean
}

/** Why setup cannot finish on its own, in the order the person should address it. */
export type SetupProblem = 'needs-npm' | 'needs-admin' | 'install-failed' | 'lookup-failed'

function setupProblem(
  error: DiscoveryError | null,
  needsNpm: boolean,
  needsAdmin: boolean
): SetupProblem | null {
  if (error === 'npm' || needsNpm) return 'needs-npm'
  if (error === 'npm-admin' || needsAdmin) return 'needs-admin'
  if (error === 'install') return 'install-failed'
  if (error === 'lookup') return 'lookup-failed'
  return null
}

/** A coding agent's setup: its CLI and adapter, and what to run by hand. */
export interface AgentSetupView {
  /** The adapter can be installed with one click. */
  canInstallAdapter: boolean
  busy: boolean
  problem: SetupProblem | null
  /** The agent's install command, for where one-click installation cannot help. */
  manualAgentCommand: string | null
  /** The agent's account; null where the agent cannot run yet or does not report one. */
  account: AgentAccountView | null
  /**
   * The program on PATH under the adapter's name is another adapter, such as an older one
   * published under another package, so it neither reports nor signs in to the account.
   */
  adapterMismatch: boolean
}

/** The agent's account as setup shows it. */
export interface AgentAccountView {
  state: 'checking' | 'signed-in' | 'signed-out' | 'signing-in' | 'unknown'
  /** The plan or login type the agent names, such as "Claude Max". */
  label: string | null
  /** The account's email, or the agent's own detail line. */
  detail: string | null
  /** One click can sign in, through the agent's own login. */
  canSignIn: boolean
  /** A sign-in page to open by hand while signing in. */
  signInURL: string | null
  acceptsCode: boolean
  error: AgentAccount['error']
  /**
   * Whether a signed-in agent's session reached Onnich's tools, with the agent's reason when
   * it did not; null when signed out or when the MCP server cannot report it.
   */
  tools: { state: 'checking' | 'connected' | 'unreachable'; reason: string | null } | null
}

function toolsView(account: AgentAccount, signedIn: boolean): AgentAccountView['tools'] {
  if (!signedIn) return null
  if (account.checking) return { state: 'checking', reason: null }
  const tools = account.tools
  if (tools?.connected === true) return { state: 'connected', reason: null }
  if (tools?.connected === false) return { state: 'unreachable', reason: tools.reason }
  return null
}

function accountState(account: AgentAccount): AgentAccountView['state'] | null {
  if (account.signingIn) return 'signing-in'
  if (account.status === undefined) {
    if (account.checking) return 'checking'
    return account.error ? 'unknown' : null
  }
  if (account.status === null) return account.error ? 'unknown' : null
  return isSignedIn(account.status) ? 'signed-in' : 'signed-out'
}

function accountView(setup: AgentSetupState, mismatch: boolean): AgentAccountView | null {
  const account = setup.account
  if (!account || mismatch || setup.detected?.status !== 'available') return null
  const state = accountState(account)
  if (!state) return null
  const status = account.status
  const signedIn = state === 'signed-in'
  return {
    state,
    label: signedIn ? (status?.label ?? null) : null,
    detail: signedIn ? (status?.account?.email ?? status?.detail ?? null) : null,
    canSignIn: state === 'signed-out' && account.canSignIn,
    signInURL: account.signInURL,
    acceptsCode: account.acceptsCode,
    error: account.error,
    tools: toolsView(account, signedIn)
  }
}

function adapterMismatch(agent: ACPAgentDef, setup: AgentSetupState): boolean {
  const adapter = setup.account?.adapter
  return Boolean(agent.adapterPackage && adapter && adapter.name !== agent.adapterPackage)
}

/** The agent's install command to run by hand, or null where one click installs its adapter. */
function manualAgentCommand(
  agent: ACPAgentDef,
  setup: AgentSetupState,
  userAgent: string = detectUserAgent()
): string | null {
  const windows = userAgent.includes('Windows')
  const command = agentInstallCommand(agent, windows)
  if (!command || setup.detected?.status === 'available') return null
  const admin = setup.adapterNeedsAdmin === true
  const oneClick = setup.supported && setup.npm && !admin && setup.error !== 'install'
  if (oneClick && agent.adapterPackage) return null
  return admin && !windows ? `sudo ${command}` : command
}

export function agentSetupView(
  agent: ACPAgentDef,
  setup: AgentSetupState,
  userAgent: string = detectUserAgent()
): AgentSetupView {
  const adapterAdmin = setup.adapterNeedsAdmin === true
  const needsAdapter = setup.detected?.status === 'needs-adapter'
  const mismatch = setup.detected?.status === 'available' && adapterMismatch(agent, setup)
  return {
    canInstallAdapter: needsAdapter && setup.npm && !adapterAdmin,
    busy: setup.installingAgent,
    problem: setupProblem(setup.error, needsAdapter && !setup.npm, needsAdapter && adapterAdmin),
    manualAgentCommand: mismatch
      ? agentInstallCommand(agent, userAgent.includes('Windows'))
      : manualAgentCommand(agent, setup, userAgent),
    account: accountView(setup, mismatch),
    adapterMismatch: mismatch
  }
}

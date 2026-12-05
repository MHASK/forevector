import { computed, toValue, watch, type MaybeRefOrGetter } from 'vue'

import {
  acpAgentFor,
  type ACPAgentDef,
  type ACPAgentID,
  providerKind
} from '@onnich/core/constants'

import { agentAccounts } from './accounts'
import { agentDiscovery } from './discovery'
import type { AgentSetupState, PiSetupState } from './view'

type AgentDiscovery = typeof agentDiscovery
type AgentAccounts = typeof agentAccounts

/** Setup state of the coding agents and Pi, for guided setup and model settings. */
export function useAgentSetup(
  discovery: AgentDiscovery = agentDiscovery,
  accounts: AgentAccounts = agentAccounts
) {
  function agentID(providerID: string): ACPAgentID | null {
    return acpAgentFor(providerID)?.id ?? null
  }

  function agentSetup(providerID: string): AgentSetupState {
    const id = agentID(providerID)
    return {
      supported: discovery.supported,
      checked: discovery.checked.value,
      bridge: discovery.canvasBridgeAvailable.value,
      npm: discovery.npmAvailable.value,
      error: discovery.error.value,
      scanning: discovery.scanning.value,
      detected: discovery.agents.value.find((agent) => agent.definition.id === id) ?? null,
      adapterNeedsAdmin: discovery.adapterNeedsAdmin.value,
      installingAgent: discovery.installing.value === id,
      account: id ? accounts.account(id) : undefined
    }
  }

  function installedAgent(providerID: string): ACPAgentDef | undefined {
    const detected = agentSetup(providerID).detected
    return detected?.status === 'available' ? detected.definition : undefined
  }

  /**
   * Reads the account of each installed agent setup can sign in to, all at once. Others, such
   * as Gemini CLI, do not report a login, so starting them would show nothing.
   */
  function checkAccounts(): Promise<void> {
    const installed = discovery.agents.value.filter(
      (agent) => agent.status === 'available' && agent.definition.signIn
    )
    return Promise.all(installed.map((agent) => accounts.check(agent.definition))).then(
      () => undefined
    )
  }

  /** Pi, for a model that still names it; setup offers Pi again once a release bundles it. */
  function piSetup(providerID: string): PiSetupState | undefined {
    if (providerKind(providerID) !== 'harness') return undefined
    return {
      supported: discovery.supported,
      checked: discovery.checked.value,
      companion: discovery.harnessAvailable.value
    }
  }

  async function installAgent(providerID: string): Promise<void> {
    const detected = agentSetup(providerID).detected
    if (!detected) return
    await discovery.install(detected.definition.id)
    const installed = installedAgent(providerID)
    if (installed) await accounts.check(installed)
  }

  async function refreshAgents(): Promise<void> {
    if (!discovery.supported) return
    await discovery.refresh(true)
    await checkAccounts()
  }

  /**
   * Fills in what this session has not checked: the lookup, and the login of each agent nobody
   * has checked yet. Starting an agent takes seconds, so one already checked keeps its result
   * until someone checks it again.
   */
  async function checkOnce(): Promise<void> {
    if (!discovery.supported) return
    if (!discovery.checked.value) await discovery.refresh()
    const unchecked = discovery.agents.value.filter((agent) => {
      const account = accounts.account(agent.definition.id)
      return (
        agent.status === 'available' &&
        agent.definition.signIn &&
        account.status === undefined &&
        !account.checking &&
        !account.error
      )
    })
    await Promise.all(unchecked.map((agent) => accounts.check(agent.definition)))
  }

  /** Looks the agent up again and restarts it to read its login and reach Onnich's tools. */
  async function checkAgent(providerID: string): Promise<void> {
    if (!discovery.supported) return
    await discovery.refresh(true)
    const agent = installedAgent(providerID)
    if (agent?.signIn) await accounts.check(agent)
  }

  function signInAgent(providerID: string): Promise<void> {
    const agent = installedAgent(providerID)
    return agent ? accounts.signIn(agent) : Promise.resolve()
  }

  function agentAction(providerID: string, run: (id: ACPAgentID) => Promise<void>) {
    const id = agentID(providerID)
    return id ? run(id) : Promise.resolve()
  }

  return {
    agentSetup,
    piSetup,
    installAgent,
    refreshAgents,
    checkOnce,
    checkAgent,
    signInAgent,
    cancelAgentSignIn: (providerID: string) => agentAction(providerID, accounts.cancelSignIn),
    submitAgentSignInCode: (providerID: string, code: string) =>
      agentAction(providerID, (id) => accounts.submitCode(id, code))
  }
}

/**
 * A coding agent's setup while `providerID` names one, checked each time it does, so its model
 * settings show whether it is installed, signed in, and reaches Onnich's tools. Undefined
 * outside the desktop app, where agents cannot run.
 */
export function useCodingAgentSetup(providerID: MaybeRefOrGetter<string>, setup = useAgentSetup()) {
  const agent = computed(() => acpAgentFor(toValue(providerID)))
  const state = computed(() => {
    if (!agent.value) return undefined
    const current = setup.agentSetup(toValue(providerID))
    return current.supported ? current : undefined
  })
  const check = () => setup.checkAgent(toValue(providerID))
  watch(
    agent,
    (current) => {
      if (current) void check()
    },
    { immediate: true }
  )
  return {
    agent,
    state,
    check,
    install: () => setup.installAgent(toValue(providerID)),
    signIn: () => setup.signInAgent(toValue(providerID)),
    cancelSignIn: () => setup.cancelAgentSignIn(toValue(providerID)),
    submitSignInCode: (code: string) => setup.submitAgentSignInCode(toValue(providerID), code)
  }
}

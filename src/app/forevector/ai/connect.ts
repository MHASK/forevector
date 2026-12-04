import { useEventListener } from '@vueuse/core'
import { computed, shallowRef, watch } from 'vue'

import { acpAgentFor, IS_BROWSER, providerKind } from '@open-pencil/core/constants'

import { agentSetupView } from '@/app/ai/agents/setup/view'
import { isConfigured } from '@/app/ai/chat/storage'
import {
  aiModelSettings,
  designModelProfiles,
  resolveAIModelRole,
  setModelRoleAssignment
} from '@/app/ai/models'
import { modelProviderName } from '@/app/ai/models/provider-name'
import { existingOnboardingConnection } from '@/app/ai/models/settings/onboarding/connections'
import {
  ONBOARDING_AGENTS,
  ONBOARDING_API_PROVIDERS,
  ONBOARDING_MORE_API_PROVIDERS,
  ONBOARDING_SERVER_PROVIDER,
  ONBOARDING_SUBSCRIPTIONS,
  type OnboardingAccess
} from '@/app/ai/models/settings/onboarding/plan'
import { useAIOnboarding } from '@/app/ai/models/settings/onboarding/use'
import { detectUserAgent } from '@/app/tauri/command'

/**
 * Forevector: connecting AI, as Aura's first-run Agents step (aura-shell
 * `components/onboarding/ConnectAgentScreen.tsx`): one list of what can work on the canvas, each row
 * saying where it stands, and choosing one connects it then and there: an agent already signed in
 * is saved at once, one signed out signs in through its own browser login, a key gets one field,
 * a server its address. The first run's AI step, Settings > AI and the agent chat's empty state
 * share it, over the guided setup's own detection, sign-in, checks and saving.
 */
export type AIConnectPhase = 'choose' | 'connecting' | 'key' | 'server'

export type AIConnectRowState =
  | 'idle'
  | 'checking'
  | 'connecting'
  | 'connected'
  | 'failed'
  | 'missing'
  | 'broken'

export type AIConnectSection = 'computer' | 'agents' | 'keys' | 'network'

export type AIConnectRowKind = 'agent' | 'subscription' | 'key' | 'server' | 'desktop' | 'pair'

/** What a row's note says, beside its end mark. */
export type AIConnectNote =
  | 'signed-in'
  | 'connect'
  | 'sign-in'
  | 'waiting'
  | 'connected'
  | 'not-installed'
  | 'needs-reinstall'
  | 'didnt-finish'
  | 'add-key'
  | 'looking'
  | 'server'
  | 'desktop'
  | 'pair'

export type AIConnectEnd = 'go' | 'external' | 'check' | 'alert' | 'none'

export interface AIConnectRow {
  id: string
  /** What the row connects; null for the browser's pointers to the desktop app and pairing. */
  access: OnboardingAccess | null
  kind: AIConnectRowKind
  section: AIConnectSection
  name: string
  state: AIConnectRowState
  note: AIConnectNote
  end: AIConnectEnd
  /** Behind "More providers" until shown. */
  more: boolean
}

export interface AIConnectState {
  phase: AIConnectPhase
  busy: boolean
  connected: boolean
  connectedName: string | null
  connectingName: string | null
}

/** Why the last attempt did not connect, for the alert under the rows or the field. */
export type AIConnectFailure =
  | { kind: 'sign-in'; access: OnboardingAccess }
  | { kind: 'save'; access: OnboardingAccess }
  | { kind: 'check'; access: OnboardingAccess }

/** The agents shown even when not installed, so the list never reads empty on a fresh computer. */
const LEADING_AGENTS = new Set<OnboardingAccess>(['acp:claude-code', 'acp:codex', 'acp:gemini-cli'])

/** A key row the person can choose without "More providers". */
const KEY_PROVIDERS = new Set<OnboardingAccess>(['anthropic', 'openai', 'google'])

/** The key providers, the three most people have first, then the rest behind "More providers". */
const KEYS: OnboardingAccess[] = [
  ...ONBOARDING_API_PROVIDERS.filter((id) => KEY_PROVIDERS.has(id)),
  ...ONBOARDING_API_PROVIDERS.filter((id) => !KEY_PROVIDERS.has(id)),
  ...ONBOARDING_MORE_API_PROVIDERS
]

/** How long to wait before looking for agents again when the window comes back. */
const LOOK_AGAIN_MS = 2000

export function useAIConnect() {
  const setup = useAIOnboarding()
  // Looks for coding agents on this computer, as the guided setup's access step does.
  setup.step.value = 'access'

  const phase = shallowRef<AIConnectPhase>('choose')
  /** The key, server or sign-in being worked on. */
  const current = shallowRef<OnboardingAccess | null>(null)
  /** The agent whose install command shows, missing or needing a reinstall. */
  const fixing = shallowRef<OnboardingAccess | null>(null)
  const connectedNow = shallowRef<OnboardingAccess | null>(null)
  const failure = shallowRef<AIConnectFailure | null>(null)
  const saving = shallowRef(false)
  const showMore = shallowRef(false)
  /** Bumped by Cancel, so an attempt it outlived does not save. */
  let attempt = 0

  const desktop = setup.agentsAvailable || setup.subscriptionsAvailable

  function isConnected(access: OnboardingAccess): boolean {
    return existingOnboardingConnection(access) !== null
  }

  function agentView(access: OnboardingAccess) {
    const agent = acpAgentFor(access)
    return agent ? agentSetupView(agent, setup.agentSetup(access)) : null
  }

  function agentRow(access: OnboardingAccess): AIConnectRow | null {
    const base = {
      id: access,
      access,
      kind: 'agent' as const,
      section: 'computer' as const,
      name: modelProviderName(access),
      more: false
    }
    const detection = setup.detections.value[access]
    if (isConnected(access)) {
      return { ...base, state: 'connected', note: 'connected', end: 'check' }
    }
    const view = agentView(access)
    if (current.value === access && phase.value === 'connecting') {
      return { ...base, state: 'connecting', note: 'waiting', end: 'none' }
    }
    if (view?.account?.state === 'signing-in') {
      return { ...base, state: 'connecting', note: 'waiting', end: 'none' }
    }
    if (failure.value?.kind === 'sign-in' && failure.value.access === access) {
      return { ...base, state: 'failed', note: 'didnt-finish', end: 'alert' }
    }
    if (!detection || detection.state === 'checking') {
      return { ...base, state: 'checking', note: 'looking', end: 'none' }
    }
    if (detection.state === 'not-found') {
      if (!LEADING_AGENTS.has(access)) return null
      return { ...base, state: 'missing', note: 'not-installed', end: 'alert' }
    }
    if (view?.adapterMismatch) {
      return { ...base, state: 'broken', note: 'needs-reinstall', end: 'alert' }
    }
    if (detection.state === 'signed-in') {
      return { ...base, state: 'idle', note: 'signed-in', end: 'go' }
    }
    return { ...base, state: 'idle', note: 'connect', end: 'external' }
  }

  function subscriptionRow(access: OnboardingAccess): AIConnectRow {
    const base = {
      id: access,
      access,
      kind: 'subscription' as const,
      section: 'computer' as const,
      name: modelProviderName(access),
      more: false
    }
    if (isConnected(access)) return { ...base, state: 'connected', note: 'connected', end: 'check' }
    const status = setup.signInStatus(access)
    if (status === 'waiting' || status === 'verifying') {
      return { ...base, state: 'connecting', note: 'waiting', end: 'none' }
    }
    if (failure.value?.access === access) {
      return { ...base, state: 'failed', note: 'didnt-finish', end: 'alert' }
    }
    return { ...base, state: 'idle', note: 'sign-in', end: 'external' }
  }

  function keyRow(access: OnboardingAccess): AIConnectRow {
    const base = {
      id: access,
      access,
      kind: 'key' as const,
      section: 'keys' as const,
      name: modelProviderName(access),
      more: !KEY_PROVIDERS.has(access)
    }
    if (isConnected(access)) return { ...base, state: 'connected', note: 'connected', end: 'check' }
    return { ...base, state: 'idle', note: 'add-key', end: 'go' }
  }

  function serverRow(): AIConnectRow {
    const access: OnboardingAccess = ONBOARDING_SERVER_PROVIDER
    const base = {
      id: access,
      access,
      kind: 'server' as const,
      section: 'network' as const,
      name: '',
      more: false
    }
    if (isConnected(access)) return { ...base, state: 'connected', note: 'connected', end: 'check' }
    return { ...base, state: 'idle', note: 'server', end: 'go' }
  }

  const rows = computed<AIConnectRow[]>(() => {
    const list: AIConnectRow[] = []
    if (setup.agentsAvailable) {
      for (const access of ONBOARDING_AGENTS) {
        const row = agentRow(access)
        if (row) list.push(row)
      }
    }
    if (setup.subscriptionsAvailable) {
      for (const access of ONBOARDING_SUBSCRIPTIONS) list.push(subscriptionRow(access))
    }
    if (!desktop) {
      const pointer = { access: null, section: 'agents' as const, name: '', more: false }
      list.push(
        {
          ...pointer,
          id: 'desktop',
          kind: 'desktop',
          state: 'idle',
          note: 'desktop',
          end: 'external'
        },
        { ...pointer, id: 'pair', kind: 'pair', state: 'idle', note: 'pair', end: 'go' }
      )
    }
    for (const access of KEYS) list.push(keyRow(access))
    list.push(serverRow())
    return list
  })

  /** Looking for coding agents on this computer right now. */
  const looking = computed(
    () => setup.agentsAvailable && setup.agentSetup(ONBOARDING_AGENTS[0]).scanning
  )

  /** A row is pressed while nothing else is connecting or saving. */
  const busy = computed(
    () =>
      saving.value ||
      phase.value === 'connecting' ||
      rows.value.some((row) => row.state === 'connecting')
  )

  const connected = computed(
    () => isConfigured.value || rows.value.some((row) => row.state === 'connected')
  )

  function nameOf(access: OnboardingAccess | null): string | null {
    if (!access) return null
    return modelProviderName(access)
  }

  const state = computed<AIConnectState>(() => ({
    phase: phase.value,
    busy: busy.value,
    connected: connected.value,
    connectedName: nameOf(connectedNow.value),
    connectingName: phase.value === 'connecting' ? nameOf(current.value) : null
  }))

  /** The command that installs or repairs `access`, and whether it is installed but won't run. */
  function fixFor(access: OnboardingAccess) {
    const agent = acpAgentFor(access)
    const view = agentView(access)
    const row = rows.value.find((candidate) => candidate.access === access)
    const windows = detectUserAgent().includes('Windows')
    const command =
      view?.manualAgentCommand ??
      (agent ? ((windows ? agent.windowsInstallCommand : undefined) ?? agent.installCommand) : null)
    return {
      access,
      name: modelProviderName(access),
      broken: row?.state === 'broken',
      command: command ?? null
    }
  }

  /** The agent whose fix box shows, missing or needing a reinstall. */
  const fix = computed(() => (fixing.value ? fixFor(fixing.value) : null))

  /**
   * Saves the one connection as setup would, and runs the chat on it when nothing ran it before.
   * Returns whether it saved.
   */
  async function save(access: OnboardingAccess, started = attempt): Promise<boolean> {
    if (started !== attempt) return false
    saving.value = true
    failure.value = null
    try {
      setup.answers.access = [access]
      setup.answers.spending = 'existing'
      if (!setup.ready(access)) {
        await setup.testConnection(access)
        if (!setup.ready(access)) {
          failure.value = { kind: 'check', access }
          return false
        }
      }
      if (started !== attempt) return false
      const before = isConfigured.value
      if (!setup.hasDesign.value || (await setup.apply()) !== 'saved') {
        failure.value = { kind: 'save', access }
        return false
      }
      if (!before) runChatOn(access)
      connectedNow.value = access
      return true
    } finally {
      saving.value = false
    }
  }

  /** Makes the connection's model the one the chat asks first. */
  function runChatOn(access: OnboardingAccess): void {
    const connection = existingOnboardingConnection(access)
    const profile = aiModelSettings.value.models.find(
      (candidate) => candidate.connectionId === connection?.id
    )
    if (profile) setModelRoleAssignment('design', profile.id)
  }

  async function connectAgent(access: OnboardingAccess): Promise<void> {
    const started = ++attempt
    const detection = setup.detections.value[access]
    let view = agentView(access)
    // An agent whose adapter one click can add gets it first, then goes on as if installed.
    if (view?.canInstallAdapter) {
      current.value = access
      phase.value = 'connecting'
      try {
        await setup.installAgent(access)
      } finally {
        if (started === attempt) phase.value = 'choose'
      }
      if (started !== attempt) return
      view = agentView(access)
    }
    if (view?.manualAgentCommand && !view.account) {
      fixing.value = access
      return
    }
    const account = view?.account
    if (detection?.state === 'signed-out' && account?.canSignIn) {
      current.value = access
      phase.value = 'connecting'
      try {
        await setup.signInAgent(access)
      } finally {
        if (started === attempt) phase.value = 'choose'
      }
      if (started !== attempt) return
      const after = agentView(access)?.account
      if (after?.error === 'sign-in' || after?.state !== 'signed-in') {
        failure.value = { kind: 'sign-in', access }
        return
      }
    }
    await save(access, started)
  }

  /** Saves a key typed outside the key form, as Settings > AI's agent tabs take one. */
  function connectKey(access: OnboardingAccess, key: string): Promise<boolean> {
    if (busy.value) return Promise.resolve(false)
    failure.value = null
    setup.updateConnection(access, { apiKey: key })
    return save(access, ++attempt)
  }

  /** Whether new chats start on `access`: the chat's model runs on its connection. */
  function asksFirst(access: OnboardingAccess): boolean {
    const connection = existingOnboardingConnection(access)
    const design = resolveAIModelRole('design')?.profile
    return Boolean(connection && design?.connectionId === connection.id)
  }

  /** Starts new chats on `access`, or, turned off, on the next connected model. */
  function setAsksFirst(access: OnboardingAccess, first: boolean): void {
    if (first) {
      runChatOn(access)
      return
    }
    const connection = existingOnboardingConnection(access)
    const next = designModelProfiles().find((profile) => profile.connectionId !== connection?.id)
    if (next) setModelRoleAssignment('design', next.id)
  }

  /** Call directly from the click: the browser allows the sign-in page only then. */
  function connectSubscription(access: OnboardingAccess): void {
    const started = ++attempt
    failure.value = null
    current.value = access
    phase.value = 'connecting'
    setup.signIn(access, { keyLabel: 'Tomadora' })
    const stop = watch(
      () => setup.signInStatus(access),
      (status) => {
        if (status === 'waiting' || status === 'verifying') return
        stop()
        if (started !== attempt) return
        phase.value = 'choose'
        if (status === 'idle' && setup.connection(access).account) void save(access, started)
        else failure.value = { kind: 'sign-in', access }
      }
    )
  }

  function choose(row: AIConnectRow): void {
    if (busy.value || row.state === 'connected' || row.state === 'checking') return
    failure.value = null
    if (row.kind === 'desktop' || row.kind === 'pair') return
    const access = row.access
    if (!access) return
    fixing.value = null
    if (row.state === 'missing' || row.state === 'broken') {
      fixing.value = access
      return
    }
    if (row.kind === 'agent') {
      void connectAgent(access)
      return
    }
    if (row.kind === 'subscription') {
      connectSubscription(access)
      return
    }
    current.value = access
    phase.value = row.kind === 'server' ? 'server' : 'key'
  }

  /** Checks what the key or server form holds, then saves it and goes back to the rows. */
  async function submit(): Promise<boolean> {
    const access = current.value
    if (!access || saving.value) return false
    const saved = await save(access)
    if (saved) {
      phase.value = 'choose'
      current.value = null
    }
    return saved
  }

  /** Leaves a key or server form for the rows. */
  function back(): void {
    if (phase.value === 'connecting') return
    const access = current.value
    if (access) setup.updateConnection(access, { apiKey: '' })
    phase.value = 'choose'
    current.value = null
    failure.value = null
  }

  /** Stops waiting on a sign-in. */
  function cancel(): void {
    const access = current.value
    attempt++
    if (access && providerKind(access) === 'acp') void setup.cancelAgentSignIn(access)
    else if (access) setup.cancelSignIn(access)
    phase.value = 'choose'
    current.value = null
  }

  function refresh(): Promise<void> {
    return setup.refreshAgents()
  }

  // While an agent is missing or half installed, look again when the window comes back, as Aura's
  // picker does on focus, so one installed in a terminal shows without a button.
  let lastLook = 0
  useEventListener(IS_BROWSER ? window : null, 'focus', () => {
    if (!setup.agentsAvailable || busy.value) return
    if (!rows.value.some((row) => row.state === 'missing' || row.state === 'broken')) return
    const now = Date.now()
    if (now - lastLook < LOOK_AGAIN_MS) return
    lastLook = now
    void refresh()
  })

  return {
    setup,
    phase,
    current,
    rows,
    busy,
    looking,
    connected,
    state,
    connectedNow,
    failure,
    fix,
    fixFor,
    fixing,
    agentView,
    connectKey,
    asksFirst,
    setAsksFirst,
    showMore,
    saving,
    desktop,
    choose,
    submit,
    back,
    cancel,
    refresh,
    connectSubscription
  }
}

/** One connecting session, which a page can share with the `AIConnect` it shows. */
export type AIConnectSession = ReturnType<typeof useAIConnect>

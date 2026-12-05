import { computed, ref, shallowRef } from 'vue'

import { ACP_AGENTS, type ACPAgentDef, type ACPAgentID } from '@onnich/core/constants'

import { canRunHostProcesses } from '@/app/tauri/capabilities'

import { installAgentAdapter, lookupAgents, type AgentLookup } from './native'
import { AgentNotInstalledError } from './not-installed'

export type DetectedAgent = {
  definition: ACPAgentDef
  cliPath: string | null
  adapterPath: string | null
  status: 'available' | 'needs-adapter' | 'not-installed'
}

/**
 * The executable to start and the `PATH` it starts with. The lookup's `PATH` includes folders
 * created after the app started, such as an installer's own; `null` keeps the app's `PATH`.
 */
export interface SpawnTarget {
  command: string
  searchPath: string | null
}

/**
 * The executable to spawn from a finished lookup. `null` means the lookup itself failed, so the
 * command is tried anyway. A lookup that did not find it refuses to start, so a missing agent is
 * reported as such rather than as a shell that exited.
 */
export function spawnCommandFromLookup(
  agent: ACPAgentDef,
  executables: AgentLookup['executables'] | null
): string {
  if (executables && !executables[agent.command]) throw new AgentNotInstalledError(agent)
  return agent.command
}

export async function resolveSpawnTarget(agent: ACPAgentDef): Promise<SpawnTarget> {
  try {
    const lookup = await lookupAgents()
    return {
      command: spawnCommandFromLookup(agent, lookup.executables),
      searchPath: lookup.searchPath
    }
  } catch (error) {
    if (error instanceof AgentNotInstalledError) throw error
    return { command: agent.command, searchPath: null }
  }
}

export function detectedAgents(lookup: AgentLookup): DetectedAgent[] {
  return ACP_AGENTS.map((definition) => {
    const cliPath = lookup.executables[definition.cliCommand ?? definition.command] ?? null
    const adapterPath = lookup.executables[definition.command] ?? null
    // An adapter package carries its agent, so it installs whether or not the CLI is there.
    const unavailableStatus = definition.adapterPackage ? 'needs-adapter' : 'not-installed'
    return {
      definition,
      cliPath,
      adapterPath,
      status: adapterPath ? 'available' : unavailableStatus
    }
  })
}

/** What went wrong in the last lookup or installation. */
export type DiscoveryError =
  | 'lookup'
  | 'install'
  | 'npm'
  /** npm's global folder needs administrator rights, which the app never asks for. */
  | 'npm-admin'

export function createAgentDiscovery(options: {
  enabled: boolean
  lookup: () => Promise<AgentLookup>
  install: (agent: ACPAgentDef) => Promise<void>
}) {
  const snapshot = shallowRef<AgentLookup | null>(null)
  const scanning = ref(false)
  const installing = ref<ACPAgentID | null>(null)
  const error = ref<DiscoveryError | null>(null)
  let pending: Promise<void> | null = null
  const agents = computed(() => (snapshot.value ? detectedAgents(snapshot.value) : []))
  const availableAgents = computed(() =>
    agents.value.filter((agent) => agent.status === 'available')
  )
  const npmAvailable = computed(() => Boolean(snapshot.value?.executables.npm))
  /** A lookup has finished, so a later rescan can keep showing its results. */
  const checked = computed(() => snapshot.value !== null)
  /** npm installs global packages where this user cannot write, so only an administrator can. */
  function npmNeedsAdmin(): boolean {
    return snapshot.value?.npmGlobalWritable === false
  }
  /**
   * Onnich's MCP server, through which agents reach the canvas: only the one this build ships
   * (`desktop/src/host/bundled.rs`), never a program of that name on the PATH, which the app
   * would not start.
   */
  const canvasBridgeAvailable = computed(() => Boolean(snapshot.value?.mcpServer))
  /** Pi's harness companion, which only a build that bundles it has. */
  const harnessAvailable = computed(() => Boolean(snapshot.value?.harness))
  /** Agent adapters always come from npm. */
  const adapterNeedsAdmin = computed(npmNeedsAdmin)

  function refresh(force = false): Promise<void> {
    if (!options.enabled) return Promise.resolve()
    if (pending) return force ? pending.then(() => refresh()) : pending
    scanning.value = true
    error.value = null
    pending = options
      .lookup()
      .then((result) => {
        snapshot.value = result
        return undefined
      })
      .catch(() => {
        error.value = 'lookup'
      })
      .finally(() => {
        scanning.value = false
        pending = null
      })
    return pending
  }

  async function install(id: ACPAgentID): Promise<void> {
    if (!options.enabled || installing.value) return
    const agent = agents.value.find((candidate) => candidate.definition.id === id)
    if (!agent?.definition.adapterPackage || agent.status !== 'needs-adapter') return
    if (!snapshot.value || !npmAvailable.value) {
      error.value = 'npm'
      return
    }
    if (npmNeedsAdmin()) {
      error.value = 'npm-admin'
      return
    }
    installing.value = id
    error.value = null
    try {
      await options.install(agent.definition)
      await refresh(true)
      if (
        agents.value.find((candidate) => candidate.definition.id === id)?.status !== 'available'
      ) {
        error.value = 'install'
      }
    } catch {
      error.value = 'install'
    } finally {
      installing.value = null
    }
  }

  return {
    supported: options.enabled,
    agents,
    availableAgents,
    scanning,
    checked,
    installing,
    error,
    npmAvailable,
    canvasBridgeAvailable,
    harnessAvailable,
    adapterNeedsAdmin,
    refresh,
    install
  }
}

export const agentDiscovery = createAgentDiscovery({
  enabled: canRunHostProcesses(),
  lookup: lookupAgents,
  install: installAgentAdapter
})

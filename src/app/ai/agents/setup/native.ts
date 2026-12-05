import { invoke } from '@tauri-apps/api/core'
import * as v from 'valibot'

import type { ACPAgentDef } from '@onnich/core/constants'
import { createDeferred } from '@onnich/std/async'
import { MINUTE_MS } from '@onnich/std/timing'

import {
  startHostProgram,
  type HostChild,
  type HostClose,
  type HostPackage
} from '@/app/tauri/host'

const lookupSchema = v.object({
  executables: v.record(v.string(), v.nullable(v.string())),
  /** Onnich's MCP server and Pi's harness as this build bundles them; null without them. */
  mcpServer: v.nullable(v.string()),
  harness: v.nullable(v.string()),
  /** Whether this user can write npm's global folder; null without npm. */
  npmGlobalWritable: v.nullish(v.boolean()),
  searchPath: v.string()
})

export type AgentLookup = v.InferOutput<typeof lookupSchema>

export async function lookupAgents(): Promise<AgentLookup> {
  return v.parse(lookupSchema, await invoke<unknown>('agent_lookup'))
}

/** The folder coding agents start in, which the desktop shell creates in the app's data. */
export async function agentWorkspace(): Promise<string> {
  return v.parse(v.string(), await invoke<unknown>('agent_workspace'))
}

const INSTALL_TIMEOUT_MS = 2 * MINUTE_MS

export async function installAgentAdapter(agent: ACPAgentDef): Promise<void> {
  if (!agent.adapterPackage) throw new Error('This agent does not need an adapter.')
  return installPackage({ kind: 'adapter', agent: agent.id })
}

/**
 * Installs a package globally with npm. The desktop app holds the command line, from the public
 * registry, since a user's private project registry may not mirror these packages.
 */
async function installPackage(pkg: HostPackage): Promise<void> {
  const closed = createDeferred<HostClose>()
  let child: HostChild | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let finished = false
  try {
    child = await startHostProgram(
      { kind: 'install', package: pkg },
      { onClose: (event) => closed.resolve(event) }
    )
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('Adapter installation timed out.')),
        INSTALL_TIMEOUT_MS
      )
    })
    const { code } = await Promise.race([closed.promise, timedOut])
    finished = true
    if (code !== 0) throw new Error('Adapter installation failed.')
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('Adapter installation')) throw error
    throw new Error('Adapter installation failed.', { cause: error })
  } finally {
    clearTimeout(timer)
    if (!finished) await child?.kill().catch(() => undefined)
  }
}

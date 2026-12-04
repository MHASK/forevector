/**
 * Forevector: the three ways an agent run works (versions-build.md, Agent modes), chosen per run
 * in Start in agent, with each project's default remembered on this device:
 *
 * - `live` (the default): the agent edits the document the person is in, the task's branch, in
 *   real time like a teammate; every edit is its run's, and can go back per piece or per run.
 * - `suggest`: the agent edits a hidden copy of that document; its changes show as suggestions a
 *   person accepts or rejects, per piece or frame, into the document.
 * - `copy`: the agent works on a branch of its own, which a person reviews and merges.
 *
 * In every mode an agent never approves or merges a branch into main.
 */
import { useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'
import { ref, type Ref } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'

import type { AgentRun, SpaceId } from '@/app/forevector/work/types'

import { agentModeSchema } from './schema'

export type AgentMode = v.InferOutput<typeof agentModeSchema>

export const AGENT_MODES: readonly AgentMode[] = ['live', 'suggest', 'copy']

export const DEFAULT_AGENT_MODE: AgentMode = 'live'

/** How a run works; a run recorded before modes edited its file as Live does. */
export function runMode(run: Pick<AgentRun, 'mode'> | null | undefined): AgentMode {
  return run?.mode ?? DEFAULT_AGENT_MODE
}

const STORAGE_KEY = 'forevector:agent-mode'

const stored: Ref<Record<string, AgentMode>> = IS_BROWSER
  ? useLocalStorage<Record<string, AgentMode>>(
      STORAGE_KEY,
      {},
      {
        serializer: {
          read: (raw) => {
            const parsed = v.safeParse(
              v.pipe(v.string(), v.parseJson(), v.record(v.string(), agentModeSchema)),
              raw
            )
            return parsed.success ? parsed.output : {}
          },
          write: (value) => JSON.stringify(value)
        },
        writeDefaults: false
      }
    )
  : ref<Record<string, AgentMode>>({})

/** The mode a project's runs start in unless the person picks another. */
export function projectAgentMode(space: SpaceId): AgentMode {
  // Forevector: a project with no mode of its own takes this device's, from Settings > AI.
  return stored.value[space] ?? deviceAgentMode()
}

export function setProjectAgentMode(space: SpaceId, mode: AgentMode): void {
  stored.value = { ...stored.value, [space]: mode }
}

/** Forevector: the entry under which Settings > AI keeps the device's mode, beside the projects'. */
const DEVICE_KEY = '*'

/** How runs work on this device in a project that has no mode of its own (Settings > AI). */
export function deviceAgentMode(): AgentMode {
  return Object.hasOwn(stored.value, DEVICE_KEY) ? stored.value[DEVICE_KEY] : DEFAULT_AGENT_MODE
}

export function setDeviceAgentMode(mode: AgentMode): void {
  stored.value = { ...stored.value, [DEVICE_KEY]: mode }
}

/**
 * Forevector: the shared agent sessions of the active tab's room, for the Share popover
 * (`src/components/forevector/teammates/RoomAgentSession.vue`): our agents we may share, the one
 * we share with its transcript and controls, and the sessions others share with us.
 */
import { computed } from 'vue'

import { useActiveEditorStoreRef } from '@/app/editor/active-store'
import { presenceOf } from '@/app/presence/registry'

import { agentDisplayName } from '../label'
import type { ApprovalMode, EntryStatus, TranscriptEntry } from './protocol'
import {
  approvePrompt,
  declinePrompt,
  roomAgentOf,
  sendPrompt,
  setApproval,
  setSharePaused,
  shareAgent,
  sharedAgentName,
  stopSharing
} from './share'

export function useRoomAgent() {
  const storeRef = useActiveEditorStoreRef()
  const state = computed(() => (storeRef.value ? roomAgentOf(storeRef.value) : null))

  const localAgents = computed(() => {
    const store = storeRef.value
    if (!store) return []
    const presence = presenceOf(store)
    return presence.agents.value.map((agent) => ({
      id: agent.id,
      name: agentDisplayName(agent, presence.ownerName.value)
    }))
  })
  const share = computed(() => state.value?.share.value ?? null)
  const sharedName = computed(() =>
    storeRef.value && share.value ? sharedAgentName(storeRef.value) : null
  )
  const entries = computed(() => state.value?.entries.value ?? [])
  const remote = computed(() => [...(state.value?.remote.value.values() ?? [])])

  function act(run: (store: NonNullable<typeof storeRef.value>) => void) {
    const store = storeRef.value
    if (store) run(store)
  }

  return {
    localAgents,
    share,
    sharedName,
    entries,
    remote,
    shareAgent: (agentId: string) => act((store) => shareAgent(store, agentId)),
    stopSharing: () => act(stopSharing),
    setPaused: (paused: boolean) => act((store) => setSharePaused(store, paused)),
    setApproval: (approval: ApprovalMode) => act((store) => setApproval(store, approval)),
    approve: (id: string) => act((store) => approvePrompt(store, id)),
    decline: (id: string) => act((store) => declinePrompt(store, id)),
    /** Sends `text` to the session `hostPeerId` shares, or to our own when null. */
    send: (hostPeerId: string | null, text: string) =>
      act((store) => void sendPrompt(store, hostPeerId, text))
  }
}

/** Whether a transcript entry still waits for the agent, so its status shows beside it. */
export function showsStatus(status: EntryStatus): boolean {
  return status !== 'done'
}

/** A transcript to read: each prompt followed by the agent's answers to it, prompts in order. */
export function threaded(entries: readonly TranscriptEntry[]): TranscriptEntry[] {
  const prompts = new Set(entries.flatMap((entry) => (entry.kind === 'prompt' ? [entry.id] : [])))
  const answers = new Map<string, TranscriptEntry[]>()
  for (const entry of entries) {
    if (entry.replyTo === undefined || !prompts.has(entry.replyTo)) continue
    answers.set(entry.replyTo, [...(answers.get(entry.replyTo) ?? []), entry])
  }
  return entries.flatMap((entry) => {
    if (entry.replyTo !== undefined && prompts.has(entry.replyTo)) return []
    return entry.kind === 'prompt' ? [entry, ...(answers.get(entry.id) ?? [])] : [entry]
  })
}

/**
 * Forevector: everyone working on a room's file, as an agent asks with `get_collaborators`: the
 * people, each with the page they are on, what they selected and the frames that is in, and the
 * cursor chat they are typing (`forevector/presence/chat`), read only; and the agents, each with
 * whose it is, what it is doing, what it said it works on, and the frames it holds
 * (`claims.ts`). The agent asking is marked, and so is the person running it.
 */
import type { EditorStore } from '@/app/editor/active-store'
import { presenceOf } from '@/app/presence/registry'
import type { AgentPresence } from '@/app/presence/types'

import { ago, claimHolders, framesOf } from './claims'
import { agentDisplayName } from './label'
import { agentRole } from './role'

/** The most layers an answer names for one person's or agent's selection. */
const MAX_LISTED = 20

function layerRef(store: EditorStore, id: string) {
  const node = store.graph.getNode(id)
  return node ? { id, name: node.name } : null
}

function pageRef(store: EditorStore, id: string | undefined) {
  if (!id) return null
  const page = store.graph.getNode(id)
  return page?.type === 'CANVAS' ? { id, name: page.name } : null
}

function selectionRefs(store: EditorStore, ids: readonly string[] | undefined) {
  const list = ids ?? []
  return {
    selection: list.slice(0, MAX_LISTED).flatMap((id) => layerRef(store, id) ?? []),
    frames: [...framesOf(store, list).values()].map((frame) => ({ id: frame.id, name: frame.name }))
  }
}

function agentEntry(
  store: EditorStore,
  agent: AgentPresence,
  owner: string | null,
  extra: { yours: boolean; you: boolean }
) {
  const now = Date.now()
  return {
    name: agentDisplayName(agent, owner),
    program: agent.agent ?? agent.name,
    owner,
    you: extra.you,
    runs_in_this_app: extra.yours,
    status: agent.writing ? 'writing' : agent.status,
    page: pageRef(store, agent.pageId ?? agent.cursor?.pageId),
    ...selectionRefs(store, agent.selection),
    working_on: agent.task ?? null,
    claims: (agent.claims ?? []).map((claim) => ({
      frame: layerRef(store, claim.id) ?? { id: claim.id, name: null },
      since: ago(claim.since, now),
      last_edit: ago(claim.at, now)
    }))
  }
}

const GUIDANCE =
  'Stay in your lane: work only in frames you hold or nobody holds. Your first edit in a frame claims it for you (or call claim_frames first, with what you are doing), and release_frames when done. ' +
  'If another agent holds a frame you need, ask its owner or the agent with add_comment on the frame mentioning @<their name>, or wait; claims lapse after 3 minutes without edits. ' +
  'People are never blocked: if a person is editing where you work, give way. Check get_mentions for comments addressed to you.'

/** `get_collaborators` for `store`, asked by our agent `selfId`, if it has one there yet. */
export function collaboratorsAnswer(store: EditorStore, selfId: string | null) {
  const presence = presenceOf(store)
  const owner = presence.ownerName.value
  const now = Date.now()
  const people = [
    {
      name: owner ?? 'You',
      runs_you: true,
      page: pageRef(store, store.state.currentPageId),
      ...selectionRefs(store, [...store.state.selectedIds])
    },
    ...presence.peers.value.map((peer) => ({
      name: peer.name,
      page: pageRef(store, peer.cursor?.pageId),
      ...selectionRefs(store, peer.selection),
      cursor_chat: peer.chat?.text || null
    }))
  ]
  const agents = [
    ...presence.agents.value.map((agent) =>
      agentEntry(store, agent, owner, { yours: true, you: agent.id === selfId })
    ),
    ...presence.peers.value.flatMap((peer) =>
      peer.agents.map((agent) =>
        agentEntry(store, agent, agent.owner ?? peer.name, { yours: false, you: false })
      )
    )
  ]
  const claims = claimHolders(store, now).map((holder) => ({
    frame: layerRef(store, holder.claim.id) ?? { id: holder.claim.id, name: null },
    held_by: holder.name,
    yours: holder.agentId === selfId,
    working_on: holder.task,
    since: ago(holder.claim.since, now)
  }))
  return {
    in_room: owner !== null,
    your_role: agentRole(store),
    people,
    agents,
    claims,
    guidance: GUIDANCE
  }
}

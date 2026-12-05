/**
 * An agent acts with its owner's role. A person who may only view a room's file has
 * an agent that only reads it; one who may comment has an agent that reads and comments; only an
 * editor's agent edits. The role is the one the tab's room pass gives it
 * (`forevector/roles/access.ts`, as the room session binds it in `./room-role.ts`), whichever way the pass came: a team
 * server's, or a "Share live" link's key-signed one. Outside roles, a tab restricted some other way
 * (`store.state.hostRestrictions`) restricts its agent the same. Commands and tools that only read always run. While it works on a prompt from
 * the room's shared session (`room-agent/`), it also acts within that prompt's author's role.
 */
import { ALL_TOOLS, isToolExposed, toolChangesDocument } from '@onnich/core/tools'
import { isRecord } from '@onnich/std/records'

import { agentHandleOf, readAgentSession, withSubagent } from '@/app/automation/agents'
import type { EditorStore } from '@/app/editor/active-store'
import { presenceOf } from '@/app/presence/registry'

import { actingFor } from './room-agent/share'
import { roomRoleOf } from './room-role'

export type AgentRole = 'view' | 'comment' | 'edit'

/** The comment tools an agent of someone who may comment uses. */
const COMMENT_TOOLS: ReadonlySet<string> = new Set([
  'list_comments',
  'add_comment',
  'reply_to_comment',
  'resolve_comment',
  // Reviews: asking for one and deciding one are comments (`#core/tools/reviews`).
  'request_review',
  'review'
])

/** Commands besides `tool` that change the document; a script layer's set and run among them. */
const WRITE_COMMANDS: ReadonlySet<string> = new Set([
  'eval',
  'undo',
  'redo',
  'import_html',
  'set_script',
  'run_script'
])
/** Commands that suggest rather than change, as a comment does. */
const SUGGEST_COMMANDS: ReadonlySet<string> = new Set(['suggest_design_rule'])

/** What this tab may do in its document: its room pass's role, else as the tab is restricted. */
export function agentRole(store: EditorStore): AgentRole {
  const passRole = roomRoleOf(store)
  if (passRole) return passRole
  const { readOnly, comments } = store.state.hostRestrictions
  if (!readOnly) return 'edit'
  return comments ? 'comment' : 'view'
}

/** What a command needs: `view` reads, `comment` comments, `edit` changes the document. */
export function commandNeeds(command: string, args: unknown): AgentRole {
  if (WRITE_COMMANDS.has(command)) return 'edit'
  if (SUGGEST_COMMANDS.has(command)) return 'comment'
  if (command !== 'tool') return 'view'
  const name = (args as { name?: unknown } | null)?.name
  if (typeof name !== 'string') return 'view'
  if (COMMENT_TOOLS.has(name)) return name === 'list_comments' ? 'view' : 'comment'
  const def = ALL_TOOLS.find((tool) => tool.name === name && isToolExposed(tool, 'mcp'))
  // Moving the agent's own view, as zoom_to_fit does, changes nothing anyone else sees.
  return def && toolChangesDocument(def) ? 'edit' : 'view'
}

const RANK: Record<AgentRole, number> = { view: 0, comment: 1, edit: 2 }

/** Our agent the call came from, if any. */
function callingAgentId(store: EditorStore, args: unknown): string | null {
  const read = readAgentSession(isRecord(args) ? args.agent : undefined)
  return read ? (agentHandleOf(store, withSubagent(read))?.id ?? null) : null
}

/**
 * Why the agent may not run `command`, or null when its owner's role allows it, and the role of
 * whoever's shared-session prompt it works on now does too (`room-agent/share.ts`).
 */
export function roleRefusal(store: EditorStore, command: string, args: unknown): string | null {
  const needs = commandNeeds(command, args)
  const agentId = callingAgentId(store, args)
  const acting = agentId ? actingFor(store, agentId) : null
  if (acting && RANK[acting.role] < RANK[needs]) {
    const may = acting.role === 'comment' ? 'only comment' : 'only view'
    return `You are working on ${acting.name}'s prompt from the room's shared session, and ${acting.name} may ${may} here, so this is not allowed until you answer it with reply_room_message.`
  }
  const role = agentRole(store)
  if (RANK[role] >= RANK[needs]) return null
  const owner = presenceOf(store).ownerName.value ?? 'The person running you'
  if (role === 'comment') {
    return `${owner} may comment on this file but not edit it, so you can only read it, comment with list_comments, add_comment, reply_to_comment and resolve_comment, and ask for and decide reviews with request_review and review. Ask someone who can edit to change ${owner}'s role in Share if edits are needed.`
  }
  return `${owner} may only view this file, so you can only read it. Ask someone who can edit to change ${owner}'s role in Share if edits or comments are needed.`
}

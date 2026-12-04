/**
 * Forevector: the tools agents in one room learn about each other with. Two people, each with
 * their own agent, edit one file live; each agent sees who else is there, holds the frames it
 * works in so the others stay out, and reads the comments addressed to it. An agent its owner
 * shared with the room also takes the prompts people there send it, and answers them. The server sends them
 * to the app as commands on the document (`./call`), and the app answers in
 * `src/app/forevector/teammates/commands.ts`.
 */
import * as v from 'valibot'

import type { ToolDescriptor } from '#mcp/tool/metadata'

/** The longest note of what an agent works on (`MAX_AGENT_TASK` in the app's claims). */
export const TEAMMATE_TASK_MAX = 120
const MAX_IDS = 64

const ids = (description: string) =>
  v.optional(v.pipe(v.array(v.string()), v.maxLength(MAX_IDS), v.description(description)))

export const TEAMMATE_TOOLS = [
  {
    name: 'get_collaborators',
    description:
      'Who works on a document now, in its room: the people (page, selection and the frames it is in, cursor chat) and the agents (whose agent each is, status, what it works on, the frames it holds), with the frames agents hold and your own name and role. Call it before you start in a shared document, and when an edit you did not make shows up.',
    effect: 'read',
    input: v.strictObject({})
  },
  {
    name: 'claim_frames',
    description:
      'Hold frames while you work in them, so other agents stay out: the frames named, or the frames the layers named are in. Say what you are doing in task; everyone in the room sees it. Your first edit in a frame holds it anyway. Frames another agent holds are listed instead: ask its holder with a comment, or wait. People are never held back.',
    effect: 'write',
    input: v.strictObject({
      frame_ids: ids('Frames to hold, by layer ID'),
      node_ids: ids('Layers whose frames to hold'),
      task: v.optional(
        v.pipe(
          v.string(),
          v.maxLength(TEAMMATE_TASK_MAX),
          v.description('What you are doing there, in a few words')
        )
      )
    })
  },
  {
    name: 'release_frames',
    description:
      'Let go of frames you hold once your work there is done: the ones named, or all of them. Claims also lapse after 3 minutes without an edit there, and when your session ends.',
    effect: 'write',
    input: v.strictObject({ frame_ids: ids('Frames to let go of; all you hold if omitted') })
  },
  {
    name: 'get_mentions',
    description:
      'Comments and replies in a document addressed to you, written as @ and your name in the room (get_collaborators says it). Unanswered ones unless include_answered. Answer with reply_to_comment. Check it when you start, and between steps of longer work.',
    effect: 'read',
    input: v.strictObject({
      include_answered: v.optional(
        v.pipe(v.boolean(), v.description('Also list mentions you already replied to'))
      ),
      include_resolved: v.optional(
        v.pipe(v.boolean(), v.description('Also look in resolved threads'))
      )
    })
  },
  {
    name: 'get_room_messages',
    description:
      'When the person running you shared you with the room, the next prompt someone there sent you: who sent it, the role it runs with, and its text. Take one, do it within that role, then answer with reply_room_message before taking the next; others wait meanwhile. Call it when you start and between steps of longer work.',
    effect: 'read',
    input: v.strictObject({})
  },
  {
    name: 'reply_room_message',
    description:
      "Answer a prompt from the room's shared session; everyone in the room reads the answer. done (true by default) ends your work on it; send done false for a progress note.",
    effect: 'write',
    input: v.strictObject({
      id: v.pipe(v.string(), v.minLength(1), v.description('The prompt id get_room_messages gave')),
      text: v.pipe(
        v.string(),
        v.minLength(1),
        v.maxLength(4_000),
        v.description('Your answer, as you would tell the person')
      ),
      done: v.optional(v.pipe(v.boolean(), v.description('False for a progress note')))
    })
  }
] as const

export type TeammateToolName = (typeof TEAMMATE_TOOLS)[number]['name']

/** The teammate tools' descriptors, beside the app's own document tools. */
export function teammateToolDescriptors(): ToolDescriptor[] {
  return TEAMMATE_TOOLS.map((tool) => ({
    name: tool.name,
    description: tool.description,
    effect: tool.effect,
    availability: 'default',
    capabilities: [tool.effect === 'write' ? 'document:write' : 'document:read'],
    enabled: true
  }))
}

/**
 * Forevector: agents on branches (plan: `scratchpad/plans/versions-build.md`, scope A). Each run
 * has a mode, picked in the task's Start menu, the project's default Live (`mode.ts`):
 *
 * - Live: the agent edits the document the person has open (the task's branch), in real time and
 *   from a view of its own, so the person's page, selection and viewport never move. Each call's
 *   undo step is named for the run and its changes are logged with each piece's state before the
 *   agent first touched it (`live/`), so "Claude changed 14 layers · Undo" undoes the run; where
 *   the person changed the same property later, they are asked first. No review.
 * - Suggest: the agent edits a hidden copy; the document shows what it suggests, live, with a
 *   preview in place, and the person accepts or rejects each piece or frame (`suggest/`).
 * - Own copy: the agent works on a branch of its own, authored by it (`BranchAuthor {kind:
 *   'agent', runId, label}`), and hands over its summary, changed screens and chat (`packet.ts`),
 *   asking for review as the agent; the person opens its Review. Send back continues on the same
 *   branch, Take over makes a person its author, Revert run closes it (`flow.ts`).
 *
 * In every mode a run's calls reach its own document only (`pin.ts`), and an agent never approves
 * or merges into main. Directions: an exploration task starts N Own-copy runs, each a sub-task
 * (`parent`), sibling tasks each with its own Review (`directions.ts`); once one is merged the
 * rest are closed, archived and still browsable. Capacity: each reviewer has at most
 * `AGENT_RUNS_PER_REVIEWER` agent runs going or waiting on them; a run past that waits in the queue
 * (`capacity.ts`).
 */
import type * as v from 'valibot'

import type { packetFrameSchema, reviewPacketSchema, runApprovalSchema } from './schema'

export type PacketFrame = v.InferOutput<typeof packetFrameSchema>
export type ReviewPacket = v.InferOutput<typeof reviewPacketSchema>
export type RunApproval = v.InferOutput<typeof runApprovalSchema>

/**
 * Forevector: the shapes a space stores, as its Yjs maps hold them and as peers and the server
 * copy send them, so what arrives from outside is checked before it is read. `types.ts` explains
 * the model and derives its types from these.
 */
import * as v from 'valibot'

import {
  agentModeSchema,
  reviewPacketSchema,
  runApprovalSchema
} from '@/app/forevector/versions/agents/schema'

/**
 * Aura's five stages a file moves through, in the Board's column order (aura-shell
 * `components/ui/workspace-preview-card.tsx`, `WORKSPACE_STAGES`). A file nobody staged is Backlog.
 */
export const stageSchema = v.picklist(['backlog', 'in-progress', 'in-review', 'done', 'canceled'])

/**
 * Aura's four task statuses, in the board's lane order (aura-shell `lib/taskStatus.ts`), and
 * Canceled, which a task whose branch closed without merging is in (Forevector versions).
 */
export const taskStatusSchema = v.picklist([
  'backlog',
  'in_progress',
  'in_review',
  'done',
  'canceled'
])

/** A task's priority as Aura's glyph lights it: 0 none, 1 low, 2 medium, 3 high, 4 urgent. */
export const taskPrioritySchema = v.picklist([0, 1, 2, 3, 4])

/** Who did something, by user id, and when, in epoch milliseconds. */
export const stampSchema = v.object({ by: v.string(), at: v.number() })

/** A file's stage as stored, with who set it; absent means Backlog. */
export const stageMarkSchema = v.object({ id: stageSchema, ...stampSchema.entries })

/** One move of a file between stages, for its history. */
export const stageMoveSchema = v.object({
  from: stageSchema,
  to: stageSchema,
  ...stampSchema.entries
})

/** One file's entry in a space, keyed by its file key. */
export const fileRecordSchema = v.object({
  stage: v.optional(v.nullable(stageMarkSchema), null),
  archived: v.optional(v.nullable(stampSchema), null),
  /** The hash of its preview in the space's `previews`, a WebP of at most 48 KB. */
  previewHash: v.optional(v.nullable(v.string()), null),
  /** The last 20 stage moves, oldest first. */
  moves: v.optional(v.array(stageMoveSchema), []),
  /** The space the file was moved to; this entry then only records where it went. */
  movedTo: v.optional(v.nullable(v.string()), null)
})

/** What a task points at: a file, or a page or frame in it. */
export const taskTargetSchema = v.object({
  fileKey: v.string(),
  pageId: v.optional(v.string()),
  nodeId: v.optional(v.string()),
  /** What to call it while the file is not open, such as the frame's name. */
  label: v.string()
})

/** The agent a task is handed to, and whose device runs it. */
export const taskAgentSchema = v.object({
  /** The runner's model profile (`AIModelProfileId`): an API model, or an ACP agent on desktop. */
  profileId: v.string(),
  /** The profile's name as its runner calls it. */
  label: v.string(),
  runnerUser: v.string(),
  runnerDevice: v.string()
})

/** A teammate's claim to run a task its runner left: the first one stands. */
export const runClaimSchema = v.object({ user: v.string(), device: v.string(), at: v.number() })

/**
 * Where an agent run is: waiting its turn on its runner's device, waiting for its file to arrive
 * from a peer, running, waiting for its runner to approve a step, or over.
 */
export const runStateSchema = v.picklist([
  'queued',
  'waiting-file',
  'running',
  'needs-approval',
  'finished',
  'failed',
  'stopped'
])

/** A page or layer a run changed, named so a teammate can read the list without the file. */
export const runChangeSchema = v.object({
  kind: v.picklist(['page', 'node']),
  id: v.string(),
  pageId: v.optional(v.string()),
  label: v.string()
})

/** An agent's run of a task, as every member sees it; the conversation stays on the runner's device. */
export const agentRunSchema = v.object({
  id: v.string(),
  state: runStateSchema,
  /** The current tool's label, written at most every 5 seconds. */
  step: v.nullable(v.string()),
  /** The agent's last message once it finished, at most 2,000 characters. */
  summary: v.nullable(v.string()),
  /** What the reviewer said when they sent the task back, which this run starts from. */
  note: v.nullable(v.string()),
  changes: v.array(runChangeSchema),
  startedAt: v.number(),
  endedAt: v.nullable(v.number()),
  /** The version saved as "Agent: {title}" once the run ended, when versions exist. */
  versionId: v.nullable(v.string()),
  /** Written every 30 seconds while the runner's app is open; 2 minutes without one frees the run. */
  heartbeatAt: v.nullable(v.number()),
  /** Who took the run over from a runner who left it, and when. */
  claim: v.nullable(runClaimSchema),
  /** The runner chose "Pass it on": anyone may take the run now. */
  passed: v.nullable(stampSchema),
  /** Forevector versions: how the run works (Live unless recorded: `versions/agents/mode.ts`). */
  mode: v.optional(agentModeSchema),
  /** Forevector versions: each step the run asked about, and who allowed or refused it. */
  approvals: v.optional(v.array(runApprovalSchema)),
  /** Forevector versions: what the run handed its reviewer when it finished on its branch. */
  packet: v.optional(v.nullable(reviewPacketSchema))
})

/** One line of a task's history; the last 200 are kept. */
export const taskEventSchema = v.variant('kind', [
  v.object({ kind: v.literal('created'), ...stampSchema.entries }),
  v.object({
    kind: v.literal('status'),
    from: taskStatusSchema,
    to: taskStatusSchema,
    ...stampSchema.entries
  }),
  v.object({
    kind: v.literal('priority'),
    from: taskPrioritySchema,
    to: taskPrioritySchema,
    ...stampSchema.entries
  }),
  v.object({
    kind: v.literal('assignees'),
    added: v.array(v.string()),
    removed: v.array(v.string()),
    ...stampSchema.entries
  }),
  v.object({ kind: v.literal('target'), label: v.nullable(v.string()), ...stampSchema.entries }),
  /** Handed to an agent (its label), or taken back from it (null). */
  v.object({ kind: v.literal('agent'), agent: v.nullable(v.string()), ...stampSchema.entries }),
  /** Taken by `by` from the runner `from`, who had left it. */
  v.object({ kind: v.literal('taken'), from: v.string(), ...stampSchema.entries }),
  v.object({ kind: v.literal('run'), state: runStateSchema, ...stampSchema.entries }),
  v.object({ kind: v.literal('archived'), archived: v.boolean(), ...stampSchema.entries })
])

/** One task in a space, keyed by its id. */
export const taskRecordSchema = v.object({
  /** Its number in the space: the highest this copy had seen, plus one. */
  seq: v.number(),
  title: v.string(),
  /** Markdown; a `Y.Text` in the space, so edits merge character by character. */
  description: v.string(),
  status: taskStatusSchema,
  priority: taskPrioritySchema,
  /** People, by user id. An agent is `agent`, not an assignee. */
  assignees: v.array(v.string()),
  agent: v.nullable(taskAgentSchema),
  target: v.nullable(taskTargetSchema),
  createdBy: v.string(),
  createdAt: v.number(),
  updatedAt: v.number(),
  archived: v.nullable(stampSchema),
  run: v.nullable(agentRunSchema),
  activity: v.array(taskEventSchema),
  /** The branch the task owns (`@/app/forevector/versions`); absent or null until it starts. */
  branch: v.optional(v.nullable(v.string())),
  /**
   * Forevector versions: the exploration task this one is a direction of, one of N agent runs
   * each on a branch of its own (`versions/agents/directions.ts`).
   */
  parent: v.optional(v.nullable(v.string()))
})

/** A space's `meta` map. */
export const spaceMetaSchema = v.object({
  schema: v.literal(1),
  kind: v.picklist(['device', 'project']),
  projectId: v.optional(v.string()),
  /** The 2 to 4 capitals before a task's number, as `TMD-12`. */
  key: v.pipe(v.string(), v.regex(/^[A-Z]{2,4}$/u))
})

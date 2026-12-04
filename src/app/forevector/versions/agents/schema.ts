/**
 * Forevector: what an agent run records for its reviewer, as its task's run carries it to every
 * member (`agentRunSchema` in `work/schema.ts`). Text only: the screens' pictures are drawn from
 * the branch on the device that shows them, never stored here, since a space reaches the server's
 * text copy.
 */
import * as v from 'valibot'

/** How an agent run works: live in the document, as suggestions, or on a copy of its own. */
export const agentModeSchema = v.picklist(['live', 'suggest', 'copy'])

/** A screen the run changed, or one its changes reached through a component, variable or style. */
export const packetFrameSchema = v.object({
  id: v.string(),
  name: v.string(),
  pageId: v.string(),
  status: v.picklist(['added', 'deleted', 'modified', 'affected'])
})

/**
 * What an Own-copy run hands over (`plans/diff.md`, "Simplified for design"): what it says it did is the
 * run's `summary`; this holds the changed screens and the link to its chat, kept on the runner's
 * device under `conversation`. The Review screen draws the screens from the branch itself.
 */
export const reviewPacketSchema = v.object({
  branch: v.string(),
  /** The review round the run asked for. */
  round: v.number(),
  frames: v.array(packetFrameSchema),
  /** Screens past `PACKET_FRAMES_KEPT`. */
  moreFrames: v.number(),
  transcript: v.object({ conversation: v.string(), user: v.string(), device: v.string() }),
  at: v.number()
})

/** A step the run asked about, who answered, and how. */
export const runApprovalSchema = v.object({
  tool: v.string(),
  risk: v.string(),
  allowed: v.boolean(),
  by: v.string(),
  at: v.number()
})

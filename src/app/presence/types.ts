import type { Rect } from '@onnich/scene-graph/primitives'

import type { PagePoint } from '@/app/editor/pages/point'

export const AGENT_KINDS = ['chat', 'acp', 'harness', 'mcp'] as const
export type AgentKind = (typeof AGENT_KINDS)[number]

export const AGENT_STATUSES = ['thinking', 'editing', 'idle'] as const
export type AgentStatus = (typeof AGENT_STATUSES)[number]

/** A person's pointer, with the zoom they view it at so followers can match it. */
export interface PersonPoint extends PagePoint {
  zoom?: number
}

/** Who to keep in view: a person in the room, or any agent, ours or theirs. */
export type FollowTarget = { kind: 'person'; clientId: number } | { kind: 'agent'; agentId: string }

/**
 * An agent as its owner publishes it: metadata only, never prompts or tool arguments. What its
 * streamed `render` call builds travels apart from presence (`./preview-stream.ts`).
 */
export interface AgentPresence {
  id: string
  /** A callsign, unique among the agents in a room, such as "Fern". */
  name: string
  kind: AgentKind
  model?: string
  status: AgentStatus
  /** The page the agent works on, known before its first edit. */
  pageId?: string
  /**
   * Where the agent last worked, derived from the nodes it touched, or the middle of its own view
   * with its zoom once it scrolled or zoomed (`./agent-view.ts`), which followers match.
   */
  cursor?: PersonPoint
  selection?: string[]
  /** Outlines, in world coordinates on the cursor's page, of what is not a layer yet. */
  outline?: Rect[]
  /**
   * The board task the agent works on, by its title, shown muted after its name on
   * its cursor ("Codex  Align the pricing cards"), or what an outside agent says it is
   * working on as it claims frames (`forevector/teammates/claims.ts`).
   */
  task?: string
  /**
   * The program an agent from outside the app is, such as "Claude Code" or "Codex",
   * and in a room the person who runs it, by their name there. Published with the agent, whose
   * `name` then reads "Claude Code · Mo" for everyone (`forevector/teammates/label.ts`).
   */
  agent?: string
  owner?: string
  /** The frames and sections the agent holds for its work (`teammates/claims.ts`). */
  claims?: AgentClaim[]
  /**
   * The agent is writing an edit now, set just before its edit goes out and cleared
   * just after, so peers tell its edits from its owner's as they arrive (`teammates/writing.ts`).
   */
  writing?: boolean
  /**
   * The frames the edit it writes now works in, so an edit its owner makes elsewhere
   * meanwhile stays the owner's; absent when the edit may land anywhere, as a new frame does.
   */
  writingIn?: string[]
}

/** A frame or section an agent holds: since it took it, its last edit there, and what for. */
export interface AgentClaim {
  /** The frame's or section's layer id. */
  id: string
  since: number
  at: number
  /** What the agent said it holds the frame for, as it claimed it (`claim_frames`). */
  task?: string
}

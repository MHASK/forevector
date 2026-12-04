/**
 * Forevector: what the work tools need from the app around them, so they run the same from the
 * Home chat, an agent run, the automation bridge and MCP, and tests hand them a host of their own.
 * The app's host is `app-host.ts`.
 */
import type { DocumentKind } from '@open-pencil/scene-graph'

import type { AgentRun, FileKey, SpaceId, TaskId, WorkStore } from '../types'
import type { WorkRisk } from './risk'

/** Whether a file's tab comes to the front or opens behind the one in front. */
export type WorkShow = 'front' | 'background'

/** A file this device knows: open in a tab, opened lately, or staged on the Board. */
export interface WorkFile {
  readonly key: FileKey
  readonly name: string
  /** The space of its project, or the device's own. */
  readonly space: SpaceId
  readonly kind: DocumentKind | null
  /** The tab it is open in, which design tools take as `document_id`. */
  readonly documentId: string | null
  /** When it last changed or was opened, as an ISO time. */
  readonly updatedAt: string | null
}

/** A project files and tasks can be in, by its space. */
export interface WorkProject {
  readonly id: SpaceId
  readonly name: string
}

/** A document open in a tab. */
export interface WorkDocument {
  readonly documentId: string
  readonly name: string
  /** Its file key; none while it is an unsaved copy. */
  readonly key: FileKey | null
}

export interface WorkFileRequest {
  readonly name: string
  readonly space: SpaceId
  readonly kind: DocumentKind
  readonly show: WorkShow
}

export interface WorkHost {
  /** Every file this device knows, newest first. */
  files(): readonly WorkFile[]
  /** The projects whose spaces this device holds, the device's own first. */
  projects(): readonly WorkProject[]
  /** Opens a file, or finds the tab it is open in, front or behind. */
  open(file: WorkFile, show: WorkShow): Promise<WorkDocument>
  /** Makes a file in a project, or an unsaved draft on this device. */
  create(request: WorkFileRequest): Promise<WorkDocument>
  /** The brand guide the team's agents follow, as Markdown; null without a brand kit. */
  brand(): string | null
  /** Hands a task to this device's agent, as Start in agent does. */
  startRun(task: TaskId, note: string | undefined): Promise<AgentRun>
  /**
   * Forevector versions: an agent outside the app claims a task and works on it from `caller`'s
   * session, in `mode` (`versions/agents/app/outside.ts`); absent where none can.
   */
  claimTask?(
    task: TaskId,
    caller: WorkCaller,
    options: { mode?: 'live' | 'suggest' | 'copy'; note?: string }
  ): Promise<unknown>
  /** Forevector versions: the outside agent that claimed `task` is done with it. */
  finishTask?(task: TaskId, caller: WorkCaller, summary: string): Promise<unknown>
}

/** Forevector versions: the agent session a work tool call came from, outside the app. */
export interface WorkCaller {
  readonly session: string
  readonly label: string
}

/** A step the person is asked about before an agent takes it. */
export interface WorkApproval {
  readonly tool: string
  readonly risk: WorkRisk
  /** What it touches, one line each: file names, a task's title, a path. */
  readonly detail: readonly string[]
}

/** Where a work tool runs. */
export interface WorkToolContext {
  readonly store: WorkStore
  readonly host: WorkHost
  /** Resolves whether the person allowed a risky step; never resolves for them. */
  approve(request: WorkApproval): Promise<boolean>
  /** Forevector versions: the outside agent's session the call came from, if one. */
  readonly caller?: WorkCaller
}

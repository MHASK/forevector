/**
 * Forevector: what the work store needs of a team server, so it holds no Cloud code itself:
 * who is signed in and the projects they belong to, and the server's text copy of each project's
 * space. Cloud provides it (`cloudWorkLink` in `@/app/cloud/integration`); a build without Cloud,
 * or a test, gives none or a fake.
 */
import type { Ref } from 'vue'

import type { AccessRole } from '@open-pencil/cloud/contract'

/** A project the person belongs to, with their role over its files. */
export interface WorkProject {
  readonly projectId: string
  readonly workspaceId: string
  readonly name: string
  readonly role: AccessRole
}

/** Who is signed in to the server Home shows, and their projects as last listed. */
export interface WorkSession {
  readonly serverId: string
  readonly userId: string
  readonly projects: readonly WorkProject[]
}

/** Where a project's editors meet peer to peer, and the password that keeps others out. */
export interface WorkRoom {
  readonly id: string
  readonly key: string
}

/** The server's copy of a space, as far as the asking copy lacks it. */
export interface PulledSpace {
  readonly update: Uint8Array
  readonly stateVector: Uint8Array
  readonly epoch: number
  readonly role: AccessRole
  readonly room: WorkRoom | null
}

export interface ServerClaim {
  readonly won: boolean
  readonly claim: { user: string; device: string; at: number } | null
  /** What the claimer's copy lacks, the take among it. */
  readonly update: Uint8Array
}

export interface WorkLink {
  /** Null while signed out of the server Home shows, or with no server. */
  readonly session: Readonly<Ref<WorkSession | null>>
  /** Lists the person's projects again. */
  refresh(): Promise<void>
  pull(serverId: string, projectId: string, stateVector: Uint8Array): Promise<PulledSpace>
  push(
    serverId: string,
    projectId: string,
    update: Uint8Array,
    epoch: number
  ): Promise<{ stateVector: Uint8Array }>
  claim(
    serverId: string,
    projectId: string,
    taskId: string,
    input: {
      runId: string
      device: string
      expected: { user: string; device: string; at: number } | null
      stateVector: Uint8Array
    }
  ): Promise<ServerClaim>
}

/**
 * The server answered, and said no: the person may not, the project is gone, or the space
 * refused the update. Any other failure means the server is out of reach for now.
 */
export class WorkServerRefusedError extends Error {
  constructor(readonly code: string) {
    super(`The team server refused: ${code}`)
    this.name = 'WorkServerRefusedError'
  }
}

/**
 * Forevector: a team server's work routes in memory, for the work store's tests: the same merge,
 * refusals and claim compare-and-set the real server runs (`@open-pencil/cloud/server`), with
 * roles by user and a switch that takes it out of reach.
 */
import { shallowRef } from 'vue'
import * as Y from 'yjs'

import type { AccessRole } from '@open-pencil/cloud/contract'
import { claimInSpace, emptySpaceState, mergeSpaceUpdate } from '@open-pencil/cloud/server'

import {
  WorkServerRefusedError,
  type WorkLink,
  type WorkProject,
  type WorkSession
} from '@/app/forevector/work/sync/link'

export const SERVER_ID = 'server-1'

export type FakeWorkServer = ReturnType<typeof fakeWorkServer>

export function fakeWorkServer(options: { now?: () => number } = {}) {
  const spaces = new Map<string, Uint8Array>()
  const roles = new Map<string, AccessRole>()
  const now = options.now ?? Date.now
  let reachable = true
  let pushes = 0

  const stateOf = (projectId: string) => spaces.get(projectId) ?? emptySpaceState()
  function reach() {
    if (!reachable) throw new TypeError('Failed to fetch')
  }
  const roleOf = (userId: string) => roles.get(userId) ?? 'editor'
  function requireEditor(userId: string) {
    if (roleOf(userId) === 'viewer') throw new WorkServerRefusedError('forbidden')
  }

  /** A device's link to this server, signed in as `userId` with `projects`. */
  function link(
    userId: string,
    projects: readonly WorkProject[]
  ): WorkLink & {
    session: ReturnType<typeof shallowRef<WorkSession | null>>
  } {
    const session = shallowRef<WorkSession | null>({ serverId: SERVER_ID, userId, projects })
    return {
      session,
      refresh: () => Promise.resolve(),
      async pull(_serverId, projectId, stateVector) {
        await Promise.resolve()
        reach()
        const state = stateOf(projectId)
        const role = roleOf(userId)
        return {
          update: Y.diffUpdateV2(state, stateVector),
          stateVector: Y.encodeStateVectorFromUpdateV2(state),
          epoch: 0,
          role,
          room: role === 'viewer' ? null : { id: `fv:space:${projectId}:0`, key: 'room-key' }
        }
      },
      async push(_serverId, projectId, update) {
        await Promise.resolve()
        reach()
        requireEditor(userId)
        pushes++
        const merged = mergeSpaceUpdate(stateOf(projectId), update)
        if (merged.kind !== 'merged') throw new WorkServerRefusedError(merged.kind)
        spaces.set(projectId, merged.state)
        return { stateVector: Y.encodeStateVectorFromUpdateV2(merged.state) }
      },
      async claim(_serverId, projectId, taskId, input) {
        await Promise.resolve()
        reach()
        requireEditor(userId)
        const result = claimInSpace(
          stateOf(projectId),
          {
            taskId,
            runId: input.runId,
            claim: { user: userId, device: input.device, at: now() },
            expected: input.expected
          },
          input.stateVector
        )
        spaces.set(projectId, result.state)
        return { won: result.won, claim: result.claim, update: result.update }
      }
    }
  }

  return {
    link,
    setReachable(value: boolean) {
      reachable = value
    },
    setRole(userId: string, role: AccessRole) {
      roles.set(userId, role)
    },
    /** The server's copy of a project's space. */
    space(projectId: string): Y.Doc {
      const doc = new Y.Doc()
      Y.applyUpdateV2(doc, stateOf(projectId))
      return doc
    },
    pushes: () => pushes
  }
}

/** A project the tests' people belong to. */
export function project(name = 'Logos', role: AccessRole = 'editor'): WorkProject {
  return { projectId: `project-${name.toLowerCase()}`, workspaceId: 'workspace-1', name, role }
}

/** Waits until `condition` holds, a few milliseconds at a time. */
export async function until(condition: () => boolean, attempts = 500): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (condition()) return
    await new Promise((resolve) => {
      setTimeout(resolve, 2)
    })
  }
  throw new Error('Condition was not met')
}

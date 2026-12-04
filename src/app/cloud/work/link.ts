/**
 * Forevector: the work store's link to the server Home shows (`WorkLink`): who is signed in, the
 * projects they belong to with their role, and the server's text copy of each project's space.
 * The project list is remembered on this device, so project spaces open from their device copies
 * while the server is out of reach.
 */
import { useLocalStorage } from '@vueuse/core'
import { fromUint8Array, toUint8Array } from 'js-base64'
import * as v from 'valibot'
import { effectScope, shallowRef, watch } from 'vue'

import { CloudAPIError } from '@open-pencil/cloud/client'
import { errorMessage } from '@open-pencil/std/errors'

import {
  WorkServerRefusedError,
  type WorkLink,
  type WorkProject,
  type WorkSession
} from '@/app/forevector/work/sync/link'

import { homeCloudServer, findCloudServer } from '../servers/store'
import { cloudAPIClient, cloudConnection } from '../sessions/connection'
import { loadWorkspaceBrowser, teamsRevision, workspaceBrowser } from '../teams/browser'
import { storedWorkSessionSchema } from './schema'

const PROJECTS_KEY = 'forevector:work:projects'

/** The last session's projects, for opening project spaces before the server answers. */
const kept = useLocalStorage<WorkSession | null>(PROJECTS_KEY, null, {
  serializer: {
    read(raw) {
      const result = v.safeParse(storedWorkSessionSchema, raw)
      return result.success ? result.output : null
    },
    write: JSON.stringify
  }
})

/** Failures the server answered: refusals. Anything else means it is out of reach for now. */
function workFailure(error: unknown): Error {
  if (
    error instanceof CloudAPIError &&
    error.status >= 400 &&
    error.status < 500 &&
    ![401, 408, 429].includes(error.status)
  ) {
    return new WorkServerRefusedError(error.code ?? String(error.status))
  }
  return error instanceof Error ? error : new Error(errorMessage(error))
}

function clientFor(serverId: string) {
  const server = findCloudServer(serverId)
  const { discovery } = cloudConnection(serverId)
  if (!server || !discovery) throw new TypeError('The team server is out of reach')
  return cloudAPIClient(server, discovery)
}

async function attempt<T>(
  serverId: string,
  call: (client: ReturnType<typeof clientFor>) => Promise<T>
) {
  try {
    return await call(clientFor(serverId))
  } catch (error) {
    throw workFailure(error)
  }
}

/** The projects the person sees files of in their own workspaces, with their role. */
async function listProjects(serverId: string): Promise<WorkProject[]> {
  const connection = cloudConnection(serverId)
  const gallery = connection.discovery?.community?.workspaceId
  const workspaces = connection.workspaces.filter((workspace) => workspace.id !== gallery)
  const lists = await Promise.all(
    workspaces.map(async (workspace) => {
      await loadWorkspaceBrowser(serverId, workspace.id)
      return (workspaceBrowser(serverId, workspace.id)?.projects ?? []).flatMap((project) =>
        project.role
          ? [
              {
                projectId: project.id,
                workspaceId: workspace.id,
                name: project.name,
                role: project.role
              }
            ]
          : []
      )
    })
  )
  return lists.flat()
}

let link: WorkLink | null = null

/** The link the work store syncs project spaces through; one for the app. */
export function cloudWorkLink(): WorkLink | null {
  if (link) return link
  const session = shallowRef<WorkSession | null>(null)
  let listing = 0

  async function refresh() {
    const server = homeCloudServer.value
    const connection = server ? cloudConnection(server.id) : null
    const userId = connection?.account?.id ?? server?.account?.id ?? null
    if (!server || !connection || !userId) {
      session.value = null
      return
    }
    if (connection.state !== 'signed-in') {
      // Out of reach or still checking: the projects last listed, if they were this person's.
      const remembered = kept.value
      const known = remembered?.serverId === server.id && remembered.userId === userId
      const offline = connection.state === 'unreachable' || connection.state === 'checking'
      session.value = offline && known ? remembered : null
      return
    }
    const turn = ++listing
    try {
      const projects = await listProjects(server.id)
      if (turn !== listing) return
      session.value = { serverId: server.id, userId, projects }
      kept.value = session.value
    } catch (error) {
      console.warn('[Work] Could not list projects', error)
    }
  }

  effectScope(true).run(() => {
    watch(
      () => {
        const server = homeCloudServer.value
        const connection = server ? cloudConnection(server.id) : null
        return [server?.id, connection?.state, connection?.workspaces, teamsRevision.value]
      },
      () => void refresh(),
      { immediate: true }
    )
  })

  link = {
    session,
    refresh,
    pull: (serverId, projectId, stateVector) =>
      attempt(serverId, async (client) => {
        const space = await client.pullWorkSpace(projectId, fromUint8Array(stateVector))
        return {
          update: toUint8Array(space.update),
          stateVector: toUint8Array(space.stateVector),
          epoch: space.epoch,
          role: space.role,
          room: space.room
        }
      }),
    push: (serverId, projectId, update, epoch) =>
      attempt(serverId, async (client) => {
        const pushed = await client.pushWorkSpace(projectId, {
          update: fromUint8Array(update),
          epoch
        })
        return { stateVector: toUint8Array(pushed.stateVector) }
      }),
    claim: (serverId, projectId, taskId, input) =>
      attempt(serverId, async (client) => {
        const answer = await client.claimWorkTask(projectId, taskId, {
          ...input,
          stateVector: fromUint8Array(input.stateVector)
        })
        return { won: answer.won, claim: answer.claim, update: toUint8Array(answer.update) }
      })
  }
  return link
}

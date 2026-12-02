/**
 * Forevector: where a canvas project may be saved on the team servers this app is signed in to:
 * each workspace's drafts, and the projects whose files the person may create.
 */
import type { ProjectSummary, TeamSummary, WorkspaceSummary } from '@open-pencil/cloud/contract'

import { cloudServerHost } from '../servers/address'
import { cloudServers, type CloudServer } from '../servers/store'
import { cloudAPIClient, recheckedCloudConnection } from '../sessions/connection'
import { moveDestinations } from '../teams/structure'

/** A workspace a canvas may be saved in, with the projects it may be filed under there. */
export type CloudCanvasDestination = {
  serverId: string
  /** The server's host, to tell two servers' workspaces apart. */
  host: string
  workspace: WorkspaceSummary
  teams: { team: TeamSummary; projects: ProjectSummary[] }[]
}

async function destinationsOn(server: CloudServer): Promise<CloudCanvasDestination[]> {
  const connection = await recheckedCloudConnection(server)
  if (connection.state !== 'signed-in' || !connection.discovery) return []
  const client = cloudAPIClient(server, connection.discovery)
  const host = cloudServerHost(server.url)
  return Promise.all(
    connection.workspaces
      .filter((workspace) => workspace.role !== 'viewer')
      .map(async (workspace) => {
        const browser = await client.browseWorkspace(workspace.id).catch(() => null)
        return { serverId: server.id, host, workspace, teams: moveDestinations(browser) }
      })
  )
}

/** Every workspace a canvas may be saved in, on every server this app is signed in to. */
export async function cloudCanvasDestinations(): Promise<CloudCanvasDestination[]> {
  const found = await Promise.all(
    cloudServers.value.map((server) => destinationsOn(server).catch(() => []))
  )
  return found.flat()
}

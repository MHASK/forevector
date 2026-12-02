import type { DomainJoinProvider } from '#cloud/contract'
import type { CloudDatabase } from '#cloud/server/db'
import type { Kysely } from 'kysely'

import { createTeamDocumentsService } from './documents'
import { createGroupsService } from './groups'
import { createInviteLinkService } from './invite-links'
import { createProjectsService } from './projects'
import { createWorkspaceSignInService } from './sign-in'
import { createStarsService } from './stars'
import { createTeamsService } from './teams'

export type TeamServiceOptions = {
  publicURL: string
  /** The configured sign-in providers whose verified addresses join a workspace by domain. */
  domainJoinProviders: readonly DomainJoinProvider[]
  onSeatsChanged?: (accountIds: readonly string[]) => void
}

/** Forevector: every service of the workspace → teams → projects → files hierarchy. */
export function createTeamServices(database: Kysely<CloudDatabase>, options: TeamServiceOptions) {
  return {
    database,
    teams: createTeamsService(database),
    projects: createProjectsService(database),
    groups: createGroupsService(database),
    documents: createTeamDocumentsService(database),
    signIn: createWorkspaceSignInService(database, options.domainJoinProviders),
    stars: createStarsService(database),
    inviteLinks: createInviteLinkService(database, {
      publicURL: options.publicURL,
      onSeatsChanged: options.onSeatsChanged
    })
  }
}

export type TeamServices = ReturnType<typeof createTeamServices>

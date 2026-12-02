/** Forevector: the team, project, group, or workspace is not there, or not for this person. */
export class TeamNotFoundError extends Error {
  constructor() {
    super('Not found')
    this.name = 'TeamNotFoundError'
  }
}

/** The person sees it but may not change it. */
export class TeamForbiddenError extends Error {
  constructor() {
    super('Not allowed')
    this.name = 'TeamForbiddenError'
  }
}

/**
 * A team or project still holds files: live ones, or ones in Trash until they are restored or
 * deleted for good, which deleting it now would leave filed nowhere.
 */
export class TeamNotEmptyError extends Error {
  constructor(readonly reason: 'documents' | 'pending-cleanup') {
    super('Still holds documents')
    this.name = 'TeamNotEmptyError'
  }
}

/** Another workspace on the server already claims this email domain. */
export class WorkspaceDomainTakenError extends Error {
  constructor(readonly domain: string) {
    super(`Email domain is already claimed: ${domain}`)
    this.name = 'WorkspaceDomainTakenError'
  }
}

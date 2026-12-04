import { params } from '@nanostores/i18n'

/**
 * Forevector: copy for setting up a workspace or a team a step at a time, joining a workspace
 * from an invitation, and the full-window pages that manage a workspace's people and settings.
 */
export const cloudSetupMessageDefaults = {
  // The steps down the left
  newWorkspace: 'New workspace',
  newTeam: 'New team',
  joinWorkspace: 'Join a workspace',
  stepName: 'Name',
  stepInvite: 'Invite people',
  stepProject: 'First project',
  stepJoin: 'Join',

  // Name
  nameWorkspaceTitle: 'Name your workspace',
  nameWorkspaceDescription:
    'A workspace holds your team’s projects and files. Everyone you invite joins it.',
  nameTeamTitle: 'Name your team',
  nameTeamDescription: params(
    'A team keeps related projects together in {workspace}. Everyone in the workspace can join it.'
  ),
  workspaceName: 'Workspace name',
  workspaceNamePlaceholder: 'Your company or team',
  teamName: 'Team name',
  teamNamePlaceholder: 'Design',
  nameSuggested: params('Taken from {domain}. You can rename it later.'),
  signedInAs: params('Signed in as {email}'),

  // Invite
  inviteTitle: params('Invite people to {workspace}'),
  inviteDescription:
    'Each person gets an email with a link to join. Paste a list of addresses to add them all at once.',
  inviteEmail: params('Email address {number}'),
  inviteRole: params('Role for email address {number}'),
  invitePlaceholder: 'name@company.com',
  addAnother: 'Add another',
  removeRow: params('Remove email address {number}'),
  sendInvites: 'Send invites',
  invited: 'Invited',
  inviteSentNote:
    'Invitations are on their way. If an email doesn’t arrive, copy its link and send it yourself.',
  problemInvalid: 'Enter a full email address.',
  problemSelf: 'That’s your own address.',
  problemRateLimited: 'Too many invitations at once. Wait a minute, then send again.',
  problemUnavailable: 'Couldn’t send this one. Try again.',

  // First project
  projectTitle: 'Create your first project',
  projectDescription:
    'A project keeps the files of one piece of work together, like a product, a client, or a launch.',
  projectName: 'Project name',
  projectPlaceholder: 'Website redesign',
  projectTeamNote: params('It goes in a team called {team}, open to everyone in the workspace.'),
  createProject: 'Create project',

  // Failures under a step's field
  failedInvalid: 'The server didn’t accept that name. Try a shorter one.',
  failedUnavailable: 'Couldn’t reach the server. Check your connection and try again.',

  // Joining
  joinTitle: params('Join {workspace}'),
  joinDescription: params('{name} invited you to this workspace.'),
  joinDescriptionNoName: 'You’re invited to this workspace.',
  joinLinkDescription: params('{name} invited you to a workspace on {host}.'),
  invitations: 'Invitations',
  invitedBy: params('Invited by {name}'),
  join: 'Join',
  signInToJoin: 'Sign in to join',

  // Workspace pages
  workspacePages: 'Workspace pages',
  workspaceGroup: 'Workspace',
  adminGroup: 'Administration',
  general: 'General',
  generalDescription: 'The workspace’s name, and leaving or deleting it.',
  auditDescription: 'What changed in this workspace, who changed it, and when.'
}

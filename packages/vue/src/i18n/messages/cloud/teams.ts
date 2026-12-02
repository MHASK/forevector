import { count, params } from '@nanostores/i18n'

/**
 * Forevector: copy for a Cloud workspace's teams, projects, and groups in the editor's Home, who
 * holds which role in them, and the workspace settings its administrators keep.
 */
export const cloudTeamsMessageDefaults = {
  // Sidebar
  allFiles: 'All files',
  allProjects: 'All projects',
  drafts: 'Drafts',
  teams: 'Teams',
  newTeam: 'New team',
  noTeams: 'No teams yet',
  expandTeam: params('Show the projects of {name}'),
  collapseTeam: params('Hide the projects of {name}'),
  teamActions: params('Actions for {name}'),
  projectActions: params('Actions for {name}'),
  joinTeam: 'Join',
  askToJoin: 'Ask to join',
  newProject: 'New project',
  noProjects: 'No projects yet',
  members: 'Members',
  teamSettings: 'Team settings',
  rename: 'Rename',
  deleteTeam: 'Delete team',
  deleteProject: 'Delete project',
  groups: 'Groups',
  workspaceSettings: 'Workspace settings',

  // Files on Home
  moveToProject: 'Move to project…',
  libraryShareWorkspace: 'Share library with the workspace',
  libraryShareTeam: 'Share library with the team only',

  // Naming
  newTeamHeading: 'New team',
  teamSettingsHeading: 'Team settings',
  newProjectHeading: params('New project in {team}'),
  projectSettingsHeading: 'Project settings',
  teamDescription: 'A team gathers people and the projects they work on together.',
  projectDescription: 'A project holds files. Everyone with a role in its team can reach them.',
  nameLabel: 'Name',
  teamNamePlaceholder: 'Design team',
  projectNamePlaceholder: 'Website redesign',
  descriptionLabel: 'Description',
  visibilityLabel: 'Who can find it',
  visibilityOpen: 'Open',
  visibilityClosed: 'Closed',
  visibilitySecret: 'Secret',
  visibilityOpenDescription: 'Anyone in the workspace can find the team, view its files, and join.',
  visibilityClosedDescription:
    'Anyone in the workspace can find the team and ask to join. Only members see its files.',
  visibilitySecretDescription: 'Only members know the team exists.',
  create: 'Create',
  save: 'Save changes',

  // Deleting
  deleteHeading: params('Delete {name}?'),
  deleteTeamDescription:
    'The team and its projects are deleted. A team whose projects still hold files can’t be deleted: move or delete those files first.',
  deleteProjectDescription:
    'A project that still holds files can’t be deleted: move or delete those files first.',

  // Moving
  // Forevector: Figma's Move file wording.
  moveHeading: params('Move file {name}'),
  moveCurrentLocation: 'Current location',
  moveDescription: 'Everyone with a role in the project can reach the file there.',
  moveDestination: 'Destination',
  moveNoProjects: 'There is no project you can add files to yet.',
  // Forevector: saving a canvas project to a team server.
  saveToTeamHeading: 'Save to team',
  saveToTeamDescription:
    'Everyone with a role in the project can open the canvas there and work on it together.',
  saveToTeamNoServer: 'Sign in to a team server from Home to save canvases there.',
  move: 'Move',

  // Roles
  teamMembersHeading: params('Members of {name}'),
  teamMembersDescription: 'A team role reaches every project and file in the team.',
  projectMembersHeading: params('Access to {name}'),
  projectMembersDescription:
    'Roles here add to what people and groups may do in this project through its team.',
  roleViewerDescription: 'Views and comments',
  roleEditorDescription: 'Also creates and edits files',
  roleAdminDescription: 'Also manages members and settings',
  roleLabel: 'Role',
  roleOf: params('Role of {name}'),
  addPeopleOrGroups: 'Add people or groups',
  add: 'Add',
  remove: 'Remove',
  people: 'People',
  noPeople: 'No one holds a role here yet.',
  noGroupRoles: 'No group holds a role here yet.',
  joinRequests: 'Asking to join',
  approveRequest: 'Let in',
  declineRequest: 'Decline',
  loading: 'Loading…',

  // Groups
  groupsHeading: 'Groups',
  groupsDescription: 'Give many people a role at once, on teams, projects, and files.',
  newGroup: 'New group',
  createGroup: 'Create group',
  groupName: 'Group name',
  deleteGroup: 'Delete group',
  deleteGroupDescription: 'Its members lose the roles the group gave them.',
  noGroups: 'No groups yet',
  noGroupMembers: 'No one is in this group yet.',
  addToGroup: 'Add someone to the group',
  removeFromGroup: params('Remove {name} from the group'),

  // Workspace settings
  adminHeading: params('{workspace} settings'),
  adminDescription:
    'How people join, the invite links open now, and a record of what changed. Only administrators see these.',
  adminSections: 'Workspace settings sections',
  signInTab: 'Sign-in',
  inviteLinksTab: 'Invite links',
  auditTab: 'Audit log',
  domainsHeading: 'Email domains',
  domainsDescription:
    'People who sign in with a verified address at one of these domains join the workspace on their own.',
  domainsNoProviderHeading: 'No sign-in verifies domains yet',
  domainsNoProvider:
    'Once this server offers a sign-in that verifies email addresses, people at these domains can join on their own.',
  domainLabel: 'Email domain',
  addDomain: 'Add domain',
  removeDomain: params('Remove {domain}'),
  noDomains: 'No domains yet.',
  domainAdded: params('Added {date}'),
  domainJoinRole: 'Role for people who join by domain',
  domainJoinRoleHint: 'People already in the workspace keep their role.',
  inviteLinksDescription:
    'Anyone with a link joins at its role until the link expires or you revoke it.',
  linkJoins: 'Joins',
  linkWorkspaceOnly: 'The workspace',
  linkTeam: params('The workspace and {team}'),
  linkRole: 'Role',
  linkExpiresAfter: 'Expires after',
  linkDays: count({ one: '{count} day', many: '{count} days' }),
  linkExpiresOn: params('Expires {date}'),
  linkUses: count({ one: 'Used {count} time', many: 'Used {count} times' }),
  createLink: 'Create link',
  linkCreatedNote: 'Copy the link now. It isn’t shown again.',
  copyLink: 'Copy link',
  revokeLink: 'Revoke',
  noLinks: 'No invite links',

  // Audit log
  auditChange: 'Change',
  auditTarget: 'Changed item',
  auditAnyChange: 'Any change',
  auditAnyTarget: 'Anything',
  auditBy: params('{actor} · {date}'),
  auditSomeone: 'Someone',
  auditEmpty: 'Nothing recorded yet',
  auditEmptyDescription: 'Changes to members, roles, teams, projects, groups, and links show here.',
  auditMore: 'Show older',
  targetWorkspace: 'Workspace',
  targetMember: 'Member',
  targetInvitation: 'Invitation',
  targetTeam: 'Team',
  targetProject: 'Project',
  targetGroup: 'Group',
  targetDocument: 'File',
  targetShareLink: 'Share link',
  targetDomain: 'Domain',
  targetInviteLink: 'Invite link',
  targetLibrary: 'Library',

  // Failures
  failureNotEmpty: 'It still holds files. Move or delete them first.',
  failureCleanupPending:
    'Its deleted files are still being cleaned up. Try again in a few minutes.',
  failureAlreadyMember: 'They already belong here.',
  failureDomainTaken: 'Another workspace on this server already claims that domain.',
  failureInvalid: 'Check what you entered and try again.',
  failureForbidden: 'You don’t have permission to do that.',
  failureNotFound: 'It no longer exists. Someone may have deleted it.',
  failureUnavailable: 'Couldn’t reach the server. Try again.'
} as const

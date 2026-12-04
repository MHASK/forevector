/**
 * Forevector: what a live room's link lets people do, as Share says it: one link a role, each
 * carrying a pass of that role, which the room's other people check before they take anything.
 */
export const workRoomAccessMessageDefaults = {
  /** The choice of link, for screen readers. */
  linkAccess: 'What the link lets people do',
  linkCanEdit: 'Anyone with the link can edit',
  linkCanComment: 'Anyone with the link can comment',
  linkCanView: 'Anyone with the link can view',
  /** A project file's room: its project's server gives each member a pass of their role. */
  linkProject: 'People in the project, as their role allows'
}

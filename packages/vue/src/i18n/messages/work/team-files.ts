/**
 * Forevector: copy for where a team file lives: on members' devices, or also on the team server
 * when it stores team files (`capabilities.teamFileStorage`), and for files a server that stopped
 * storing them kept from before.
 */
export const workTeamFilesMessageDefaults = {
  // Where a team file lives, under its name in the file header
  onMembersDevices: 'On members’ devices',
  alsoOnServer: 'Also stored on the team server',
  keptOnServer: 'Kept on the team server from before, view only',
  /** A save the team server refuses, or is never sent, since it stores no team files. */
  serverKeepsNoFiles:
    'This team server keeps no files. Save a copy to this device to keep your changes.',
  /** A new design in a team whose server stores no team files. */
  startedOnDevice:
    'Started on this device. This team keeps its files on members’ devices: share it live to work on it together.',
  /** The version history of a file such a server kept from before. */
  historyKept:
    'The team server keeps these versions from before. Open one to look at it, or save a copy to this device.'
}

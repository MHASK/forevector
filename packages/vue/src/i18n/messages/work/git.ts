import { params } from '@nanostores/i18n'

/**
 * Forevector: copy for files kept in a git folder, on the desktop app: saving there, the file
 * header's repository and branch, Save version as a commit, and the commits Tomadora makes.
 * Commit subjects are in the person's language; trailers stay English, as git expects.
 */
export const workGitMessageDefaults = {
  // Saving to a git folder
  /** The folder picker's title. */
  chooseFolderTitle: 'Choose a folder in a git repository',
  /** Save to's place for it. */
  saveToDestination: 'Git folder…',
  /** Under Save to's places while the git folder is chosen. */
  saveToNote: 'Next, choose a folder in a git repository. The file is saved there as text files.',
  /** "Saved to brand-site on main". */
  saved: params('Saved to {repo} on {branch}'),
  saveFailed: 'Couldn’t save to the git folder',
  saveFailedWith: params('Couldn’t save to the git folder: {error}'),
  /** The file is in the folder, but its first commit failed. */
  commitFailed: params('Saved, not committed: {error}'),
  bareRepo: params('{repo} has no working folder to save into'),
  detachedHead: params('{repo} isn’t on a branch. Check out a branch, then try again.'),
  repoBusy: params('{repo} is in the middle of a merge or rebase. Finish it, then try again.'),
  newerFormat: 'This file was saved by a newer version of Tomadora, so it opens read only.',

  // Opening from a git folder
  /** The folder picker's title. */
  openFolderTitle: 'Open a .tomadora folder',
  notGitFile: 'Choose a folder whose name ends in .tomadora',
  notInRepository: 'That folder isn’t in a git repository',
  openFailedWith: params('Couldn’t open the git folder: {error}'),

  // Starting a repository
  initHeading: 'Start a git repository?',
  /** "Designs isn’t in a git repository…". */
  initDescription: params(
    '{folder} isn’t in a git repository. Start one there to save the file and keep its history.'
  ),
  initAction: 'Start repository',

  // The file header
  /** The repository and branch, quietly: "brand-site · main". */
  place: params('{repo} · {branch}'),
  /** In place of the branch while HEAD is detached. */
  detached: 'no branch',
  /** The place line's tooltip: "Git folder: /Users/mo/brand-site/Checkout.tomadora". */
  placeTitle: params('Git folder: {dir}'),
  /** After the place while the folder has changes not committed yet. */
  uncommitted: 'Not committed',
  /** The folder changed on disk while the tab kept what it shows. */
  changedOnDisk: 'Changed on disk',
  reload: 'Reload',

  // Save version
  versionHeading: 'Save version',
  versionTitle: 'Title',
  versionDescription: 'What changed',
  versionFailed: 'Couldn’t commit this version',
  commit: 'Commit',
  /** After committing: "Committed “Checkout v2”". */
  committed: params('Committed “{title}”'),
  nothingToCommit: 'Nothing new to commit',
  saveFirstFailed: 'Couldn’t save the file before committing',

  // Commit subjects
  /** The first commit of a file saved to a git folder: "Add Checkout". */
  addCommit: params('Add {name}'),
  /** Home's Rename of a file in a git folder: "Rename Checkout to Payment". */
  renameCommit: params('Rename {from} to {to}'),
  /** A timed checkpoint: "Checkpoint: Checkout". */
  checkpointCommit: params('Checkpoint: {name}'),
  /** A finished agent run without a summary: "Changes by Claude Code · Mo". */
  agentRunCommit: params('Changes by {agent}'),

  // Settings › Storage
  settingsHeading: 'Git folders',
  settingsDescription:
    'Files saved to a git folder are written as text and committed when you save a version, merge a branch, and every so often while you edit.',
  checkpointLabel: 'Checkpoint every',
  /** After the minutes field. */
  minutes: 'minutes of editing',
  checkpointHint: '0 turns checkpoints off.'
}

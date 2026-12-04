import { count, params, type TranslationFunction } from '@nanostores/i18n'

/**
 * Forevector: copy for versions: the branch menu, the Review, every file's version history and
 * "Used in", in Aura's words.
 */
export const workVersionsMessageDefaults = {
  // Branches: the file header's branch menu (Aura's branch switcher)
  /** The menu's button, for screen readers: "Branch: onboarding-dark". */
  branchMenuLabel: params('Branch: {name}'),
  branchesTitle: 'Branches',
  /** Under main in the menu, for a file edited alone. */
  mainDetail: 'Changes land here by merge',
  /** Under main in the menu, for a shared file: one in a room, which everyone there edits live. */
  mainDetailLive: 'Everyone in the room edits it live',
  current: 'Current',
  newBranch: 'New branch…',
  newBranchPlaceholder: 'Name the task, then press Return',
  startTasks: 'Start a task',
  reviewChanges: 'Review changes',
  requestReview: 'Request review',
  /** At the branch menu's top; opens the Review screen, whose Merge opens the merge dialog. */
  mergeIntoMain: 'Merge into main…',
  /** At the branch menu's top while the branch clashes with main; opens the Review screen. */
  resolveConflicts: 'Resolve conflicts…',
  closeBranch: 'Close branch',
  blockNotOpen: 'Already merged or closed',
  blockAgent: 'Agents don’t merge',
  blockNoApproval: 'Needs an approval',
  blockChangesRequested: 'Changes requested',
  blockConflicts: 'Resolve the conflicts first',
  /** A branch's round asked for review: "Round 2 sent for review". */
  reviewRequested: params('Round {n} sent for review'),
  merged: params('Merged {branch} into main'),
  mergeRefused: 'The merge didn’t apply, so main is unchanged',
  branchClosed: params('Closed {branch}'),
  /** The task an edit to main makes on its own: "Edits to Landing · Ana · Dec 3". */
  quickTaskTitle: params('Edits to {file} · {person} · {date}'),
  /** Beside the branch button once the tab's branch was closed or merged; opens main. */
  backToMain: 'Back to main',
  /** On a branch row shared in a room of its own, which choosing it joins. */
  joinLive: 'Join live',
  joinFailed: 'This room can’t be joined',

  // Version history: every file's versions, merges and agent runs
  versionHistory: 'Version history',
  closeHistory: 'Close version history',
  refreshHistory: 'Refresh',
  currentVersion: 'Current version',
  historyEmpty: 'No versions yet',
  historyEmptyBody:
    'Merges into main and agent runs show up here, with a team file’s saved versions.',
  historyFailed: 'Couldn’t load the saved versions',
  today: 'Today',
  yesterday: 'Yesterday',
  /** A merge: "Merged: Make onboarding dark". */
  mergedEntry: params('Merged: {title}'),
  /** Main just before a merge, the way back past it: "Before merging: Make onboarding dark". */
  beforeMergeEntry: params('Before merging: {title}'),
  /** An agent run: "Claude · 14 layers". */
  // Typed: `params(count(…))` infers a type `@nanostores/i18n` does not export, which the
  // package's built types cannot name (TS2883 in `build:packages`).
  runEntry: params<{ agent: string }>(
    count({ one: '{agent} · {count} layer', many: '{agent} · {count} layers' })
  ) as (input: { agent: string }) => TranslationFunction<[number], string>,
  autosaveEntry: 'Autosave',
  notOnDevice: 'Not on this device',
  notOnDeviceHint: 'The device that made it keeps this version; open it there',
  versionFailed: 'Couldn’t open this version',
  versionOptions: 'Version options',
  viewing: params('Viewing {title}'),
  backToCurrent: 'Back to current',
  restoreVersion: 'Restore this version',
  restoredVersion: params('Restored {title}'),
  restoreFailed: 'Couldn’t restore this version',
  nothingToRestore: 'This version is the same as now',
  restoreLayer: 'Restore this layer',
  restoredLayer: params('Restored {name}'),
  restoreLayerFailed: 'Couldn’t restore this layer',

  // Review: one screen, Changed screens · the screen · Notes and Conversation
  reviewPage: 'Review',
  /** The close chip, for screen readers: "Close (Esc)". */
  reviewClose: params('Close ({key})'),
  reviewBranchGone: 'This branch isn’t on this device anymore.',
  reviewComparing: 'Comparing…',
  reviewCompareFailed: 'Couldn’t compare the branch',
  reviewRetry: 'Retry',
  reviewYou: 'You',
  reviewJustNow: 'just now',
  reviewScreens: 'Changed screens',
  reviewSinceMyReview: 'Since my last review',
  reviewNoChanges: 'Nothing changed.',
  /** The folded group of screens changed only through shared pieces. */
  reviewAlsoAffected: count({ one: 'Also affected · {count}', many: 'Also affected · {count}' }),
  /** What reached an affected screen: "via Color/Surface". */
  reviewVia: params('via {names}'),
  /** A screen's Viewed tick, for screen readers. */
  reviewViewedScreen: params('Viewed: {name}'),
  reviewStatusAdded: 'Added',
  reviewStatusModified: 'Changed',
  reviewStatusDeleted: 'Deleted',
  reviewStatusRenamed: 'Renamed',
  reviewStatusMoved: 'Moved',
  reviewView: 'View',
  reviewSideBySide: 'Side by side',
  reviewSliderView: 'Slider',
  /** The slider's divider, for screen readers. */
  reviewSlider: 'Before and after divider',
  reviewZoomToFit: 'Zoom to fit',
  reviewPickChange: 'Pick a screen on the left.',
  reviewBefore: 'Before',
  reviewAfter: 'After',
  reviewDrawing: 'Drawing…',
  reviewNoRenderer: 'Open a file in a tab to draw screens here.',
  reviewDrawFailed: 'Couldn’t draw this screen',
  reviewComment: 'Comment',
  reviewCommentOn: params('On {target}'),
  reviewCommentPlaceholder: 'Leave a comment',
  reviewCancel: 'Cancel',
  reviewReply: 'Reply',
  reviewReplyPlaceholder: 'Write a reply…',
  reviewResolve: 'Resolve',
  reviewReopen: 'Reopen',
  reviewShowReplies: count({ one: 'Show {count} reply', many: 'Show {count} replies' }),
  reviewHideReplies: 'Hide replies',
  reviewOutdated: params('on round {n} · outdated'),
  reviewOnRound: params('on round {n}'),
  reviewPreviousComment: 'Previous comment',
  reviewNextComment: 'Next comment',
  reviewConversation: 'Conversation',
  reviewConversationEmpty: 'No reviews or comments yet.',
  /** A round marker: "Round 2". */
  reviewRoundMarker: params('Round {n}'),
  /** After the latest round's marker: "3 screens changed since your review". */
  reviewChangedSince: count({
    one: '{count} screen changed since your review',
    many: '{count} screens changed since your review'
  }),
  reviewSaidApprove: params('{name} approved'),
  reviewSaidChanges: params('{name} asked for changes'),
  reviewSaidComment: params('{name} commented'),
  /** The conversation's last line once merged: "You merged into main". */
  reviewMergedEvent: params('{name} merged into main'),
  reviewClosedEvent: params('{name} closed this branch'),
  /** The ripple note, before "via Color/Surface". */
  reviewRippleCount: count({
    one: 'Also changes {count} other screen',
    many: 'Also changes {count} other screens'
  }),
  /** Another branch changing the same layers: "Bea is changing Hero / CTA on hero-refresh". */
  reviewClashNote: params('{name} is changing {piece} on {branch}'),
  /** The viewer's own other branch changing the same layers. */
  reviewClashNoteMine: params('You’re also changing {piece} on {branch}'),
  reviewConflictsNote: count({
    one: '{count} conflict: main changed the same thing',
    many: '{count} conflicts: main changed the same thing'
  }),
  reviewKeepMain: 'Keep main',
  /** Where the header's actions were, once merged or closed. */
  reviewStateMerged: 'Merged',
  reviewStateClosed: 'Closed',
  reviewKeepThis: 'Keep this',
  reviewReRequest: 'Re-request review',
  reviewApprove: 'Approve',
  reviewApproved: 'Approved',
  reviewApproveOptions: 'More ways to approve',
  reviewApproveWithNote: 'Approve with a note…',
  reviewRequestChanges: 'Request changes',
  reviewMerge: 'Merge',
  reviewApproveTitle: params('Approve with a note · {handle}'),
  reviewApproveDescription: 'The author sees this note with your approval.',
  reviewNote: 'Note',
  reviewApprovePlaceholder: 'A note to go with your approval',
  reviewChangesDescription: 'The author sees this on the branch. Say what needs to change.',
  reviewWhatToChange: 'What to change',
  reviewChangesPlaceholder: 'What needs to change?',
  /** The merge dialog's title: "Merge 6 screens into main". */
  reviewMergeScreens: count({
    one: 'Merge {count} screen into main',
    many: 'Merge {count} screens into main'
  }),
  reviewMergeInto: 'Into main, as one step you can undo there.',
  reviewMergeNothing: 'Pick at least one screen.',
  reviewMergePlanning: 'Working out what this brings in…',
  /** What picked screens need comes along: "Also brings in what these need: Button". */
  reviewMergeNeeds: params('Also brings in what these need: {names}'),
  reviewMergeBlocked: 'This branch can’t merge yet',
  reviewMergeConflicts: count({
    one: '{count} conflict with main is unresolved.',
    many: '{count} conflicts with main are unresolved.'
  }),
  reviewMergeProblems: count({
    one: 'It would add {count} problem to main.',
    many: 'It would add {count} problems to main.'
  }),
  reviewMerging: 'Merging…',

  // Used in
  usedIn: 'Used in',
  usedInFiles: count({ one: '{count} file', many: '{count} files' }),
  usedInUses: count({ one: '{count} use', many: '{count} uses' }),
  usedInNone: 'Not used in any file this device has opened',
  usedInHint: 'Files this device has opened that use this component',
  outdatedComponents: count({
    one: '{count} outdated component',
    many: '{count} outdated components'
  }),
  outdatedHint: 'Instances in this frame lag behind their library’s latest version',

  // Where saved work went: a save on a branch, in the file header's status line
  /** "Saved to edits-to-landing · the file on disk updates when you merge". */
  savedToBranch: params('Saved to {branch}'),
  diskUpdatesOnMerge: 'the file on disk updates when you merge',
  /** For a file not on this device's disk, as a team file or a draft. */
  mainUpdatesOnMerge: 'main updates when you merge',
  reviewAndMerge: 'Review & merge',
  /** A line in the confirmation before closing a tab or quitting with a branch's work unmerged. */
  closeOnBranch: params(
    'Your edits are on the branch {branch}. The file on disk changes only when you merge it.'
  ),
  closeOnBranchMain: params(
    'Your edits are on the branch {branch}. Main changes only when you merge it.'
  )
}

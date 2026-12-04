import { count, params } from '@nanostores/i18n'

/**
 * Forevector: copy for the right panel's header and its review tabs (user, 2026-12-04: "Reviews";
 * RD's `plans/review-header-states.md`): each state's short title and its one action, the
 * `#12 ↗` pill, the Changes, Reviews and Checks tabs, and the Checks tab's facts and rows.
 */
export const reviewsPanelMessageDefaults = {
  checking: 'Checking where this stands',
  working: params('{agent} is working'),
  clashes: count({ one: '{count} layer clashes', many: '{count} layers clash' }),
  reopened: 'Reopened',
  layers: count({ one: '{count} layer', many: '{count} layers' }),
  changedAfterApprovalBy: params('Changed after approval: {layers} by {by}'),
  newChanges: 'New changes',
  newChangesHint: params('Changed since it was asked for: {layers}'),
  changesAsked: params('{name} asked for changes'),
  inReview: 'In review',
  waitingFor: params('Waiting for {name}'),
  waitingForReviewers: count({
    one: 'Waiting for {count} reviewer',
    many: 'Waiting for {count} reviewers'
  }),
  waitingForYou: 'Waiting for you',
  approved: 'Approved',
  branchEdits: 'Edits on your branch',
  deviceOnly: 'Only on this device',
  deviceOnlyHint: 'Nobody else can see this yet',
  changesToReview: count({ one: '{count} change to review', many: '{count} changes to review' }),
  upToDate: 'Up to date',
  reviewsOnPage: count({ one: '{count} review', many: '{count} reviews' }),
  pickReview: 'Pick a review',
  resolve: 'Resolve',
  askAgain: 'Ask again',
  approve: 'Approve',
  merge: 'Merge',
  mergeIntoMain: 'Merge into main',
  share: 'Share',
  requestReview: 'Request review',
  openReview: params('Open review #{number}'),
  openInHome: params('Open #{number} in Home, Reviews'),
  tabsLabel: 'Panel',
  changes: 'Changes',
  reviews: 'Reviews',
  checks: 'Checks',
  askedBy: 'Asked by',
  reviewers: 'Reviewers',
  frames: 'Frames',
  page: 'Page',
  status: 'Status',
  changedAfterApproval: 'Changed after approval',
  seeChanges: 'See changes',
  toAskAgain: count({
    one: '{count} reviewer to ask again',
    many: '{count} reviewers to ask again'
  }),
  moreReviews: count({
    one: '{count} more review on this page',
    many: '{count} more reviews on this page'
  }),
  open: 'Open',
  notShared: 'Not shared with the room yet',
  clashesWithMain: 'Clashes with main',
  sharedWithRoom: 'Shared with the room',
  /** The Reviews tab: its list of the page's reviews, each with where it stands for you. */
  reviewsOnThisPage: 'Reviews on this page',
  needsYou: 'Needs you',
  noReviews: 'No reviews on this page yet.',
  askedByLine: params('Asked by {name} · {age} · {page}'),
  /** The Changes tab: what it compares against, its groups and a frame's actions. */
  showChangesSince: 'Show changes since',
  sinceReviewOpened: 'Since review opened',
  sinceApproval: 'Since approval',
  sinceBranchStarted: 'Since branch started',
  afterApproval: 'After approval',
  changedLayers: 'Changed layers',
  countsLabel: params('{added} added, {changed} changed, {removed} removed'),
  added: 'Added',
  changed: 'Changed',
  removed: 'Removed',
  restore: 'Restore',
  showLayers: params('Show the layers in {name}'),
  noChanges: 'Nothing has changed here yet.'
}

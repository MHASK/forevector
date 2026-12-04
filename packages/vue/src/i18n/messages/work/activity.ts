import { params } from '@nanostores/i18n'

/**
 * Forevector: copy for a project's Activity on Home, each row "Name · did what · where · time", and
 * the "is editing" marks on frames and in the Layers panel.
 */
export const workActivityMessageDefaults = {
  activity: 'Activity',
  empty: 'No activity yet',
  emptyBody: 'Edits, comments, reviews, merges and agent runs on this project’s files show here.',
  today: 'Today',
  yesterday: 'Yesterday',
  /** Who did it, when nobody is named. */
  someone: 'Someone',
  edited: 'edited',
  commented: 'commented on',
  replied: 'replied on',
  branched: 'started branch',
  askedReview: 'asked for review of',
  approved: 'approved',
  askedChanges: 'asked for changes to',
  reviewed: 'reviewed',
  merged: 'merged',
  closed: 'closed',
  runStarted: 'started',
  runFinished: 'finished',
  runFailed: 'stopped',
  markedReady: 'marked ready for dev',
  savedVersion: 'saved version',
  /** A frame's mark in the Layers panel, for screen readers: "Ana is editing". */
  editingNow: params('{name} is editing')
}

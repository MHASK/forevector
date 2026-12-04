import { count, params, type TranslationFunction } from '@nanostores/i18n'

/**
 * Forevector: copy for reviews in the editor (user, 2026-12-04: "Reviews"): the canvas menu's
 * item, the request popover, the review's thread card and its lines in the comments list, and See
 * changes.
 */
export const reviewsEditorMessageDefaults = {
  requestReview: 'Request review…',
  /** The popover's name and its button. */
  request: 'Request review',
  reviewTitle: 'Title',
  addReviewer: 'Add a reviewer',
  addPeopleOrAgents: 'Add people or agents',
  add: 'Add',
  reviewers: 'Reviewers',
  removeReviewer: params('Remove {name}'),
  note: 'Note',
  notePlaceholder: 'What should they look at?',
  review: 'Review',
  /** The card's name for assistive technology: "Review: Cart, Shipping, Delivery". */
  reviewOf: params('Review: {title}'),
  changedAfterApproval: 'Changed after approval',
  /** "2 layers by Claude Code · Mo". */
  // Typed: `params(count(…))` infers a type `@nanostores/i18n` does not export (see versions.ts).
  layersBy: params<{ name: string }>(
    count({ one: '{count} layer by {name}', many: '{count} layers by {name}' })
  ) as (input: { name: string }) => TranslationFunction<[number], string>,
  seeChanges: 'See changes',
  /** After the name of the person reading: "Nblessing (you)". */
  you: '(you)',
  statusApproved: 'Approved',
  statusWaiting: 'Waiting',
  statusChanges: 'Asked for changes',
  approvedBy: params('{name} approved'),
  changesBy: params('{name} asked for changes'),
  reopened: 'Reopened',
  approve: 'Approve',
  askForChanges: 'Ask for changes',
  /** The comments list: "Replies: 1 · 1 of 2 approved". */
  approvedCount: params('{approved} of {total} approved'),
  waitingForYou: 'Waiting for you',
  changesAsked: 'Changes asked',
  changesSinceApproval: params('Changes to {title} since approval'),
  approvedAt: params('Approved {time}'),
  atApproval: 'At approval',
  now: 'Now',
  drawing: 'Drawing…',
  changedLayers: count({ one: '{count} layer changed', many: '{count} layers changed' }),
  nothingChanged: 'Nothing in these frames has changed since approval.',
  noCopyKept: 'No copy of these frames was kept at approval, so they can’t be shown as they were.',
  layerAdded: 'Added',
  layerRemoved: 'Removed',
  layerChanged: 'Changed'
}

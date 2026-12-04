import { params } from '@nanostores/i18n'

/**
 * Forevector: copy for Home › Reviews (user, 2026-12-04: "Reviews"): the sidebar's entry and the
 * list of reviews, grouped by what each asks of the person.
 */
export const reviewsHomeMessageDefaults = {
  reviews: 'Reviews',
  searchReviews: 'Search reviews',
  waitingForYou: 'Waiting for you',
  youAsked: 'You asked',
  reopened: 'Reopened',
  you: 'You',
  noReviews: 'No reviews wait for you, and none you asked for are open.',
  noMatchingReviews: 'No matching reviews',
  fileNotHere: params('{name} is not on this device, so its review cannot open here.')
}

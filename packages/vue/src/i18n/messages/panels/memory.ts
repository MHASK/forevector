import { params } from '@nanostores/i18n'

/**
 * Forevector: a file's design memory, a page of Brand in the Design editor's left pane: the rules
 * people and agents follow there, the frames pinned as its look, and the rules agents suggest for a
 * person to accept or dismiss.
 */
export const memoryPanelMessageDefaults = {
  /** Brand's page, beside Variables, Styles and Components. */
  title: 'Memory',
  /** Under the title: what the page is for. */
  description: 'Rules and style references for this file. Agents read them before they design.',

  suggestions: 'Suggestions',
  /** An agent's suggestion made after it reviewed a design. */
  suggestedAfterReview: params('{name}, after a review · {time}'),
  accept: 'Accept',
  dismiss: 'Dismiss',

  rules: 'Rules',
  addRule: 'Add rule',
  rulePlaceholder: 'Write a rule, such as “Body text is 14 px”',
  /** Under a rule field: how to keep it or leave it. */
  ruleKeys: 'Enter to save, Esc to cancel',
  editRule: 'Edit rule',
  deleteRule: 'Delete rule',
  noRules: 'No rules yet.',
  /** A rule someone changed after it was added. */
  editedBy: params('Edited by {name} · {time}'),
  /** A rule accepted from an agent's suggestion. */
  acceptedFrom: params('Suggested by {name}'),
  ruleExists: 'This file has that rule already.',
  rulesFull: params('A file keeps up to {count} rules.'),

  references: 'Style references',
  pinSelection: 'Pin selection',
  /** The Pin selection button's tooltip. */
  pinSelectionHint: 'Pin the selected frames as style references',
  noReferences: 'No references yet. Select frames that show the look, then pin them.',
  /** A reference whose frame was deleted. */
  referenceGone: 'Not in this file anymore',
  editNote: 'Edit note',
  notePlaceholder: 'What to take from it',
  unpin: 'Unpin',
  referencesFull: params('A file keeps up to {count} references.'),
  nothingToPin: 'Select frames or layers on a page to pin them.',

  /** In a file this person may only view. */
  readOnly: 'You can view this memory. People who can edit the file change it.'
} as const

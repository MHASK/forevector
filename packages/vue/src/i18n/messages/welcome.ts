import { params } from '@nanostores/i18n'

/**
 * Forevector: the words of the welcome file, the starter design file made on each device after
 * the first run (`src/app/forevector/welcome`). It is a tour in six lettered columns; each column
 * has a two-line lowercase heading (`\n` breaks it), a one-line intro, then numbered steps with
 * an example to select. Product and feature names (Tomadora, Claude Code, OKLCH…) and the names
 * of other screens are passed in, so they read the same here as everywhere else. Each column's
 * frame is named on the canvas by its letter and a one-word short name (`agentShort`…).
 */
export const welcomeMessageDefaults = {
  /** The file's name, as Home's Drafts and the tab show it. */
  fileName: params('Welcome to {product}'),
  title: params('Welcome to {product}'),
  subtitle: 'select anything here, then look at the panel on the right',

  /** A: working with a terminal agent. */
  agentHeading: 'design with\nyour agent',
  agentShort: 'agent',
  agentIntro: params('{claude} or {codex} can draw, edit and explain this file with you.'),
  agentConnect: params('Connect one in {path}.'),
  agentConnected: 'Connected',
  agentConnectAction: 'Connect',
  agentPrompt: 'Give it a first job. Double-click the prompt to edit or copy it.',
  agentPromptLabel: 'try this prompt',
  agentPromptText:
    'Make a pricing card for a small plant shop, with three plans, in the colours and type of this file. Put it to the right of this column.',
  agentCursor:
    'While it works, its cursor carries its name, and it follows the design memory you keep with the file.',

  /** B: branches and review. */
  branchHeading: 'branch, review\nand merge',
  branchShort: 'branches',
  branchIntro:
    'In a shared file everyone edits live. Give a task its own branch when it needs a review first.',
  branchStart: params(
    'Tasks live on {board}. Start a branch from a task there, then work on it here.'
  ),
  branchTask: 'Tighten the card spacing',
  branchReview: 'Review puts what changed side by side.',
  branchBefore: 'before',
  branchAfter: 'after',
  branchCardTitle: 'Morning blend',
  branchCardBody: 'Cocoa, orange and honey',
  branchCardAction: 'Add',
  branchMerge: 'Ask for a review, approve, then merge. History keeps every step.',
  branchRequested: 'Review requested',
  branchApproved: 'Approved',
  /** `main` is the name of the branch everything merges into. */
  branchMerged: params('Merged into {main}'),

  /** C: components and variables. */
  componentsHeading: 'components\nand variables',
  componentsShort: 'components',
  componentsIntro: 'Build a part once, use it everywhere, change it in one place.',
  componentsVariants: 'A button component with two variant properties, size and state.',
  /** The component set's name, and its variant properties and values, as the panels show them. */
  componentsSetName: 'Button',
  componentsSize: 'Size',
  componentsSmall: 'Small',
  componentsLarge: 'Large',
  componentsState: 'State',
  componentsDefault: 'Default',
  componentsHover: 'Hover',
  componentsButton: 'Continue',
  componentsBound: 'Its colour, corner radius and padding come from variables.',
  /** The collection that holds those variables, as the Variables panel lists it. */
  componentsCollection: 'Basics',
  componentsChange: params(
    'Change {variable} and every button follows. {brand}, in the left panel, keeps the variables, styles and components of the file.'
  ),

  /** D: prototype and hand off. */
  prototypeHeading: 'prototype\nand hand off',
  prototypeShort: 'handoff',
  prototypeIntro: 'Wire screens together, share the flow, mark it ready.',
  /** `column` is the letter of the column the screens sit beside. */
  prototypeFlow: params(
    'The two screens to the right of column {column} are wired with a click. Select one, then present the prototype from the top right.'
  ),
  prototypeFlowName: 'Sign in flow',
  /** The titled area the two screens sit in, beside the last column. */
  prototypeScreens: 'prototype screens',
  prototypeSignIn: 'Sign in',
  prototypeEmail: 'Email',
  prototypeSignedIn: 'You are in',
  prototypeSignedInBody: 'Good to see you again.',
  prototypeBack: 'Back',
  prototypeShare: params('Share the flow with a prototype link from {share}.'),
  prototypeCopyLink: 'Copy link',
  prototypeReady: params('Mark a screen {status}. Edits after that show as changed.'),
  prototypeCopy: params('Right-click any layer to copy it as {png}, {svg} or code.'),

  /** E: colour. */
  colorHeading: 'colour that\nbehaves',
  colorShort: 'colour',
  colorIntro: params('Pick colours in {oklch} and the wide {p3} gamut, and blend them cleanly.'),
  colorPicker: 'Select a swatch, then click its fill to open the colour picker.',
  colorBlend: 'The same two colours, blended two ways.',
  colorBlendPlain: params('blended in {space}: darker and duller in the middle'),
  colorBlendEven: params('blended in {space}: even all the way across'),

  /** F: working together. */
  teamHeading: 'work together,\nown your files',
  teamShort: 'team',
  teamIntro: 'Work live with your team, on files that stay yours.',
  teamLive: 'See where teammates are working and leave comments on any layer.',
  teamComment: 'Could the price sit a little lower?',
  teamRoles: 'Share with view, comment or edit access.',
  teamCanView: 'Can view',
  teamCanComment: 'Can comment',
  teamCanEdit: 'Can edit',
  teamOwn:
    'Files live on your devices and travel between them directly. Host the team server yourself if you like.',
  teamNext: 'coming next',
  teamNextActivity: 'An activity feed for every file',
  teamNextImport: 'Import a page from a web address',
  teamNextSignIn: 'Sign in with your company account',

  /** Opening it from the Help menu failed. */
  openFailed: params('Could not open the welcome file: {error}')
}

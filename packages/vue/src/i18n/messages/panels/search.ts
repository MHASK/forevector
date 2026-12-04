import { count } from '@nanostores/i18n'

/**
 * Forevector: the layers panel's search (find and replace across a file's layers and text), and
 * Replace color, which gives every use of a colour or variable another one.
 */
export const searchPanelMessageDefaults = {
  /** The Layers header's button that opens the search. */
  searchLayers: 'Search layers',
  /** The search field's placeholder. */
  find: 'Find…',
  /** The search field's name for screen readers. */
  findLabel: 'Find layers and text',
  /** The menu button beside the field: which pages, and which kinds of layer. */
  filter: 'Filter results',
  allPages: 'All pages',
  thisPage: 'This page',
  kindFrame: 'Frames',
  kindGroup: 'Groups',
  kindComponent: 'Components',
  kindInstance: 'Instances',
  kindText: 'Text layers',
  kindImage: 'Images',
  kindShape: 'Shapes and vectors',
  kindSection: 'Sections',
  /** The button that shows the replace field. */
  toggleReplace: 'Replace text',
  /** The replace field's placeholder. */
  replaceWith: 'Replace with…',
  replaceWithLabel: 'Replacement text',
  /** Replaces the matches in the selected results. */
  replace: 'Replace',
  /** Replaces every match in the results. */
  replaceAll: 'Replace all',
  previousResult: 'Previous result',
  nextResult: 'Next result',
  closeSearch: 'Close search',
  /** How many layers match: "12 results". */
  results: count({ one: '{count} result', many: '{count} results' }),
  searching: 'Searching…',
  noResults: 'No layers match',
  /** The results list's name for screen readers. */
  resultsLabel: 'Search results',
  /** Opens Replace color, from the search's menu and from Selection colors. */
  replaceColors: 'Replace colors…',

  // Replace color: a colour or colour variable, and what its uses get instead
  colorDialogTitle: 'Replace color',
  /** Where the colours are looked for: the selection or the whole file. */
  colorScope: 'Search in',
  scopeSelection: 'Selection',
  scopeFile: 'Whole file',
  /** The list of colours to choose the one to replace from. */
  colorList: 'Colors to replace',
  colorReplaceWith: 'Replace with',
  /** How many paints use a colour: "3 uses". */
  colorUses: count({ one: '{count} use', many: '{count} uses' }),
  noColors: 'No solid colors here',
  readingColors: 'Reading colors…',
  /** The variable button beside the new colour. */
  useVariable: 'Use a variable',
  /** Goes back from a variable to a colour of its own. */
  useColor: 'Use a color',
  noVariables: 'No variables found'
} as const

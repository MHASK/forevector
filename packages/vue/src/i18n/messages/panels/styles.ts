import { count } from '@nanostores/i18n'

/**
 * Forevector: making and managing local styles: the "+" and edit buttons of the style pickers,
 * the style editor, and the Local styles list shown with nothing selected.
 */
export const stylesPanelMessageDefaults = {
  /** The right panel's section listing the file's local styles. */
  styles: 'Styles',
  /** The list's name for screen readers. */
  localStyles: 'Local styles',
  textStyles: 'Text styles',
  colorStyles: 'Color styles',
  effectStyles: 'Effect styles',
  gridStyles: 'Layout guide styles',
  /** The "+" of a style picker and of the Styles section. */
  createStyle: 'Create style',
  /** Opens a style's editor. */
  editStyle: 'Edit style',
  /** Lets go of a layer's style; the layer keeps its values. */
  detachStyle: 'Detach style',
  /** Selects the layers on the page that use the style. */
  selectAllWithStyle: 'Select all with this style',
  /** Goes back from the style editor to the picker's list. */
  backToStyles: 'Back to styles',
  createColorStyle: 'Create color style',
  createTextStyle: 'Create text style',
  createEffectStyle: 'Create effect style',
  createGridStyle: 'Create layout guide style',
  editColorStyle: 'Edit color style',
  editTextStyle: 'Edit text style',
  editEffectStyle: 'Edit effect style',
  editGridStyle: 'Edit layout guide style',
  name: 'Name',
  /** The name field's placeholder: a slash puts the style in a group. */
  namePlaceholder: 'Group/Name',
  description: 'Description',
  descriptionPlaceholder: 'What’s it for?',
  /** The style's values, below its name and description. */
  properties: 'Properties',
  /** The kinds the Styles section's "+" makes. */
  colorStyle: 'Color style',
  textStyle: 'Text style',
  effectStyle: 'Effect style',
  gridStyle: 'Layout guide style',
  /** The name a style made from the Styles section starts with. */
  newColorName: 'Color',
  newTextName: 'Text',
  newEffectName: 'Effect',
  newGridName: 'Layout guide',
  rename: 'Rename',
  duplicate: 'Duplicate',
  delete: 'Delete',
  moveToGroup: 'Move to group',
  noGroup: 'No group',
  newGroup: 'New group',
  /** The name a new group starts with. */
  newGroupName: 'Group',
  /** Takes a group's styles out of it, one level up. */
  ungroup: 'Ungroup',
  /** Deletes every style in a group. */
  deleteGroup: count({ one: 'Delete {count} style', many: 'Delete {count} styles' }),
  /** A picker with no styles of its kind yet. */
  noStyles: 'No styles yet'
} as const

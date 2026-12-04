import { count, params } from '@nanostores/i18n'

/** Messages for the font, icon, and stock photo pickers, and the color editor. */
export const pickerPanelMessageDefaults = {
  searchFonts: 'Search fonts...',
  noFontsFound: 'No fonts found',
  searchIcons: 'Search icons...',
  searchingIcons: 'Searching…',
  loadingIcons: 'Loading icons…',
  loadingIconSets: 'Loading icon sets…',
  noIconsFound: 'No icons found',
  iconSearchHint: 'Type to search over 200,000 open-source icons',
  iconSearchFailed: 'Icons could not be loaded. Check your connection.',
  insertIconFailed: 'The icon could not be inserted.',
  iconSet: 'Icon set',
  allIconSets: 'All icon sets',
  searchIconSets: 'Search icon sets...',
  noIconSetsFound: 'No icon sets found',
  recentIcons: 'Recent',
  iconsInFile: 'In this file',
  otherIconSets: 'Other',
  /** The image fill's button that fills it with a photo from Unsplash or Pexels. */
  stockPhoto: 'Stock photo',
  searchPhotos: 'Search photos...',
  noPhotosFound: 'No photos found',
  photoSearchHint: params('Type to search free photos on {service}'),
  photoSearchFailed: params('{service} could not be searched. Check your connection and key.'),
  insertPhotoFailed: 'The photo could not be inserted.',
  photoService: 'Photo service',
  /** The picker's credit for a photo, as the services ask to be credited. */
  photoCredit: params('Photo by {photographer} on {service}'),
  photoKeyHeading: params('Connect {service}'),
  photoKeyDescription: params(
    '{service} photos are free to use. Add its free API key in Settings to search them here.'
  ),
  photoKeyAction: 'Open Settings',
  iconResultCount: count({ one: '{count} result', many: '{count} results' }),
  /** More icons match than a search returns. */
  iconResultCountCapped: params('{count}+ results'),
  noLocalFontsAvailable: 'No local fonts available.',
  localFontsAccessHint: 'Use the desktop app or Chrome/Edge to access system fonts.',
  editColor: 'Edit color',
  red: 'Red',
  green: 'Green',
  blue: 'Blue',
  hue: 'Hue',
  saturation: 'Saturation',
  brightness: 'Brightness',
  lightness: 'Lightness',
  chroma: 'Chroma',
  alpha: 'Alpha',
  /** Forevector: the picker's comparison swatch, the colour it opened with beside the new one. */
  previousColor: 'Previous',
  newColor: 'New',
  /** Forevector: a colour model row's button that copies that model's value as CSS. */
  copyColorAs: params('Copy {format} as CSS'),
  colorFormat: 'Color format',
  /** Forevector: the value field's format list names OkHCL by its CSS name, and adds Hex. */
  formatOklch: 'OKLCH',
  formatHex: 'Hex',
  /** Forevector: the picker's options menu: what a hue change does to a colour out of gamut. */
  pickerOptions: 'Picker options',
  whenChangingHue: 'When changing hue…',
  hueFindClosest: 'Find closest color',
  hueMaintainChroma: 'Maintain chroma',
  hueMaintainLightness: 'Maintain lightness',
  /** Forevector: a fill row's paint type segments. */
  fillType: 'Fill type',
  /** Forevector: the gradient maker's options popover and its actions. */
  gradientOptions: 'Gradient options',
  distributeStops: 'Distribute colors',
  flipGradient: 'Flip gradient',
  editGradientOnCanvas: 'Edit gradient on canvas',
  /**
   * Forevector: the space a gradient blends in, and its choices: the plain sRGB blend, OKLab
   * (keeps the middle as bright as the ends) and OKLCH (passes through the hues between).
   */
  gradientInterpolation: 'Interpolation',
  interpolationStandard: 'Standard',
  interpolationOklab: 'Average color',
  interpolationOklch: 'Nearest hue',
  /**
   * Forevector: an image, video or shader fill row: its thumbnail opens the fill picker, showing
   * Edit under the pointer; the image or clip is replaced or taken out from the row.
   */
  editFillShort: 'Edit',
  replaceImage: 'Replace image',
  removeImage: 'Remove image',
  replaceVideo: 'Replace video',
  removeVideo: 'Remove video',
  /** Forevector: an image or video fill's framing, as the row's Fit segments name it. */
  fit: 'Fit',
  fitContain: 'Contain',
  fitCover: 'Cover',
  fitCrop: 'Crop',
  fitTile: 'Tile'
} as const

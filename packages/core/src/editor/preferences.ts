export interface SnappingPreferences {
  geometry: boolean
  objects: boolean
  pixelGrid: boolean
}

export const DEFAULT_SNAPPING_PREFERENCES: Readonly<SnappingPreferences> = {
  geometry: true,
  objects: true,
  pixelGrid: true
}

/** Forevector: how far the arrow keys move the selection, as Figma's Nudge amount preferences. */
export interface NudgePreferences {
  /** An arrow key alone. */
  small: number
  /** An arrow key with Shift. */
  big: number
}

export const DEFAULT_NUDGE_PREFERENCES: Readonly<NudgePreferences> = { small: 1, big: 10 }

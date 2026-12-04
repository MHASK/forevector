export type ExportOptions = {
  scale?: number
  quality?: number
  /**
   * Forevector: what a layer's export setting adds: the file name's suffix, which takes the place
   * of `@2x`, and SVG's options.
   */
  suffix?: string
  svg?: {
    layerIds?: boolean
    useAbsoluteBounds?: boolean
    outlineText?: boolean
    simplifyStroke?: boolean
  }
}

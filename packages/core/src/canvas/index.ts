export { canMakeBooleanSourceNode, canMakeBooleanSourcePath, nodeHasVisibleStroke } from './boolean'
export { flattenNodesToVectorProps, type VectorFlattenProps } from './flatten'
export {
  canOutlineStroke,
  layersToOutline,
  outlineStrokeLayer,
  type OutlinedLayer,
  type OutlinePiece
} from './outline-stroke'
export {
  distanceToGuideSegment,
  getGuideScreenSegment,
  type GuideScreenSegment,
  type GuideViewport
} from './guides/geometry'
export { computeGuideRedline } from './guides/redlines'
export { hitTestGuides, type GuideHit } from './guides/hit-test'
export type { GuideOverlayState, GuidePreview, GuideSelection } from './guides/types'
export { canvasLabelForeground } from './labels/color'
export type { ImagePreview, ImagePreviewDecoder } from './images/previews'
export {
  SkiaRenderer,
  type PresenceCursor,
  type RenderOverlays,
  type RulerTheme,
  type SelectionTheme,
  type SizingWords
} from './renderer/skia'
export { createOffscreenRenderer, withOffscreenRenderer } from './renderer/offscreen'
export {
  hitTestIssueMarkers,
  issueMarkerLabel,
  issueSeverityRank,
  layoutIssueMarkers,
  type IssueMarkerLayoutOptions,
  type IssueMarkerView
} from './issues/layout'
export type {
  DesignIssueHighlight,
  DesignIssueMarker,
  DesignIssueOverlay,
  DesignIssueSeverity,
  PlacedIssueMarker
} from './issues/types'
export { groupMarks, marksOverlap, type MarkGroup, type ScreenMark } from './marks/group'
export { hitTestStatusLabels, type PlacedStatusLabel } from './labels/status'
// The app says what note a top-level frame's name carries (an open task's `#4`).
export { setFrameNotes, type FrameNote, type FrameNoteGlyph, type FrameNotes } from './labels/note'
// Who is editing inside a frame, on its title row.
export { setFrameEditors, type FrameEditor, type FrameEditors } from './labels/editing'
// How people's and agents' cursors are drawn (three directions, one in use), their
// chat bubble, the text colour that reads on a person's colour, the bevel their colour takes, and
// the logos of the AI systems agents are, which the app registers.
export type { PresenceChat } from './renderer/types'
export { PRESENCE_BEVEL } from './presence/bevel'
export { bevelColorAt, bevelRamp, mixColor, type PresenceBevel } from './presence/shading'
export {
  DEFAULT_PRESENCE_STYLE,
  PRESENCE_STYLES,
  presenceStyle,
  setPresenceStyle,
  type PresenceStyle,
  type PresenceStyleName
} from './presence/style'
export { presenceBubbleOrigin } from './presence/draw'
export { presenceInk } from './presence/label-text'
export {
  agentLogoArt,
  parseAgentLogo,
  registerAgentLogo,
  type AgentLogoArt,
  type AgentLogoPath
} from './presence/agent-logos'
export { LabelCache, type CachedComponent, type CachedSection } from './labels/cache'
// What the GPU scene renderer (packages/gpu-renderer) mirrors from the scene.
export {
  drawNode,
  drawnRectInParent,
  drawsLayoutGuides,
  fillOutlines,
  ownDrawnRect,
  setLayoutGuidesShown,
  textGlyphs,
  waitsForFonts,
  type LaidOutGlyph,
  type OutlinePath,
  type TextGlyphs
} from './scene-mirror'

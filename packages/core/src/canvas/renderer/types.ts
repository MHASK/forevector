import type { AnimatedLayer } from '@open-pencil/scene-graph/motion'
import type { Color, Rect, Vector } from '@open-pencil/scene-graph/primitives'
import type { SnapGuide } from '@open-pencil/scene-graph/snap'

import type { GuideOverlayState } from '#core/canvas/guides/types'
import type { DesignIssueOverlay } from '#core/canvas/issues/types'
import type { NodeEditOverlayState } from '#core/canvas/overlays/node-edit'
import type { ConnectorTarget } from '#core/editor/connectors/attach'
import type {
  BlurRampEdit,
  GradientEdit,
  MeshEdit,
  PencilState,
  ShapeHandleHover
} from '#core/editor/types'
import type { RotationPreview } from '#core/geometry'
import type { TextEditor } from '#core/text/editor'

/** Selection chrome on the canvas and the text drawn on it, such as size pills and ruler badges. */
export interface SelectionTheme {
  color: Color
  foreground: Color
}

/**
 * Forevector: the words the size label puts before a side that hugs its content or fills its
 * parent ("Hug 160"), in the interface language; a side with no word shows its number alone.
 */
export interface SizingWords {
  hug: string
  fill: string
}

export interface RulerTheme {
  background: Color
  tick: Color
  text: Color
}

export type MeasurementMode = 'off' | 'shallow' | 'deep'

/** Where a collaborator or an agent is working, in world coordinates. */
export interface PresenceCursor {
  /** Who it is, kept between updates; editors use it to glide a cursor rather than jump it. */
  id?: string
  kind: 'person' | 'agent'
  name: string
  /** A person's color, or the color of the person who runs the agent. */
  color: Color
  x: number
  y: number
  selection?: string[]
  /** Outlines in world coordinates of what is not a layer yet, such as streamed JSX. */
  outline?: Rect[]
  /** Forevector: how present the cursor is, 0 to 1, as it fades in on joining and out on leaving. */
  opacity?: number
  /** Forevector: how much of the name label shows, 0 to 1; it folds away while they idle. */
  label?: number
  /** Forevector: what an agent works on, in muted text after its name. */
  detail?: string
  /**
   * Forevector: the logo of the AI system an agent is, as registered with `registerAgentLogo`
   * (such as `claudecode`), shown before its name; without one it shows the agent glyph.
   */
  logo?: string
  /** Forevector: a cursor chat message beside the pointer, still being typed or sent. */
  chat?: PresenceChat
  /** Forevector: how far the pointer leans as it moves, in degrees clockwise about its tip. */
  tilt?: number
  /** Forevector: how far its label and chat bubble trail behind their place, in screen pixels. */
  trail?: Vector
}

/** Forevector: a cursor chat message as the canvas draws it (`canvas/presence/`). */
export interface PresenceChat {
  text: string
  /** Still being typed: the bubble shows a caret after the text. */
  typing: boolean
  /** 0 to 1, as the bubble fades in and out. */
  opacity: number
}

/** Where a presentation draws an animating layer, relative to where it is. */
export interface LayerMotion {
  x: number
  y: number
  opacity: number
}

export interface RenderOverlays {
  /** Whether the canvas previews: it draws the design without labels or editing outlines. */
  playing?: boolean
  /** Nodes a previewing canvas draws from its preview session instead of the document. */
  /** Layers a previewing canvas leaves to its live islands. */
  playIslands?: ReadonlySet<string>
  /**
   * Layers a presentation moves or fades as they animate onto or off their slide, by ID: an offset
   * in their parent's coordinates and an opacity the layer's own is multiplied by.
   */
  layerMotion?: ReadonlyMap<string, LayerMotion>
  /**
   * Layers a playing timeline animates, by ID: the fields their keyframes change at the moment
   * drawn, and the move, turn, and scale they have only while animating.
   */
  motion?: ReadonlyMap<string, AnimatedLayer>
  hoveredNodeId?: string | null
  /** Draw the pixel grid when zoomed in far enough. */
  showPixelGrid?: boolean
  /** Draw the selection's size under it; drawn unless false. */
  showSizeLabels?: boolean
  /** Forevector: the size label's Hug and Fill words; numbers alone when unset. */
  sizingWords?: SizingWords
  /** The gradient whose handles to draw in place of the selection. */
  gradientEdit?: GradientEdit | null
  /** The progressive blur whose start and end handles to draw in place of the selection. */
  blurRampEdit?: BlurRampEdit | null
  /** The mesh gradient whose points and handles to draw in place of the selection. */
  meshEdit?: MeshEdit | null
  transforming?: boolean
  measurementMode?: MeasurementMode
  editingTextId?: string | null
  /** The layer whose name a field over the canvas renames, whose title the canvas leaves out. */
  renamingLabelId?: string | null
  textEditor?: TextEditor | null
  marquee?: Rect | null
  snapGuides?: SnapGuide[]
  guides?: GuideOverlayState
  rotationPreview?: RotationPreview | null
  dropTargetId?: string | null
  layoutInsertIndicator?: {
    x: number
    y: number
    length: number
    direction: 'HORIZONTAL' | 'VERTICAL'
  } | null
  autoLayoutHover?: {
    nodeId: string
    kind: 'frame' | 'children' | 'spacing' | 'spacing-value' | 'padding' | 'padding-value'
    index?: number
    side?: 'top' | 'right' | 'bottom' | 'left'
  } | null
  /** The selected shape's handles and the label of the one in use. */
  shapeHandleHover?: ShapeHandleHover | null
  /** The layer a connector end would attach to, outlined with its magnets. */
  connectorTarget?: ConnectorTarget | null
  penState?: {
    vertices: Vector[]
    segments: Array<{
      start: number
      end: number
      tangentStart: Vector
      tangentEnd: Vector
    }>
    dragTangent: Vector | null
    oppositeDragTangent?: Vector | null
    closingToFirst: boolean
    pendingClose?: boolean
    closeTangent?: Vector | null
    cursorX?: number
    cursorY?: number
  } | null
  pencilState?: PencilState | null
  nodeEditState?: NodeEditOverlayState | null
  presenceCursors?: PresenceCursor[]
  designIssues?: DesignIssueOverlay | null
  codeFocusNodeId?: string | null
  /** The Scale tool hides the rotation handle, since it only scales. */
  scaleTool?: boolean
}

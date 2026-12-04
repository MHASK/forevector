/**
 * Forevector: the versions engine's public types (plans: `versions-build.md` § E, `diff.md` § The
 * engine). The engine is pure TypeScript over `SceneGraph`: no Vue, no app services.
 *
 * - A `DocSnapshot` is a whole document as plain JSON: every layer's own fields and place in the
 *   tree, the variables, collections and styles, and which instances use which component.
 * - `diffThreeWay(base, main, branch)` reads three snapshots into a `ChangeSet`: the branch's
 *   pieces (layers, components, variables, collections, styles), the frames they touch, the
 *   effects causes have on other layers, churn, nudges and conflicts with main.
 * - `planMerge` picks what lands, pulling in what it needs; `applyMerge` replays it onto main as
 *   one undo step; `validateGraph` guards it; `bringBack` restores one piece.
 * - `render.ts` draws a frame before and after and finds the regions that changed.
 *
 * These types are the contract. Change them only by adding.
 */
import type {
  ColorProfile,
  DocumentKind,
  NodeType,
  SceneGraph,
  SharedStyleType,
  Variable,
  VariableCollection
} from '@open-pencil/scene-graph'
import type { Rect } from '@open-pencil/scene-graph/primitives'

/** The version of the snapshot format; a snapshot of another version is read as unknown. */
export const SNAPSHOT_VERSION = 1

/**
 * A JSON value. Bytes, such as a geometry path's commands, are written as `{ "$bytes": base64 }`
 * (`encodeValue` / `decodeValue` in `snapshot.ts`).
 */
export type EncodedValue =
  | null
  | boolean
  | number
  | string
  | EncodedValue[]
  | { [key: string]: EncodedValue }

// ---------------------------------------------------------------------------------------------
// Snapshot
// ---------------------------------------------------------------------------------------------

/** A layer as a snapshot keeps it. */
export interface SnapshotNode {
  id: string
  type: NodeType
  /** Null only for the document root. */
  parentId: string | null
  /** Its place among its parent's children, bottom first (the graph's `childIds` order). */
  index: number
  /** The page (`CANVAS`) it is on; null for the root and for pages themselves. */
  pageId: string | null
  childIds: string[]
  /**
   * The layer's own fields that differ from a new layer of its type, JSON-safe. Tree fields
   * (`parentId`, `childIds`) and derived caches (`textPicture`) are left out; instance overrides
   * are written as their serialized entries, as collaboration writes them.
   */
  fields: Record<string, EncodedValue>
}

/** A shared style: a layer on the internal page whose `source.id` layers reference. */
export interface SnapshotStyle {
  /** The style id layers reference (`fillStyleId`, `textStyleId`, …). */
  id: string
  /** The style's layer, which is its piece id. */
  nodeId: string
  name: string
  type: SharedStyleType
}

/** A whole document as plain JSON, to store with a branch (its base) or send to a peer. */
export interface DocSnapshot {
  version: typeof SNAPSHOT_VERSION
  /** When it was taken, ms since the epoch. */
  takenAt: number
  rootId: string
  /** Every page in document order, internal pages included. */
  pageIds: string[]
  documentKind: DocumentKind
  colorSpace: ColorProfile
  nodes: Record<string, SnapshotNode>
  variables: Record<string, Variable>
  collections: Record<string, VariableCollection>
  /** By style id. */
  styles: Record<string, SnapshotStyle>
  /** Component layer id → the instances that use it. Derived from the layers, kept for lookups. */
  instances: Record<string, string[]>
  /**
   * Image hashes the layers paint with. Bytes are not kept: `graphFromSnapshot` borrows them from
   * a live graph, as images are stored by content hash.
   */
  imageHashes: string[]
}

// ---------------------------------------------------------------------------------------------
// Change set
// ---------------------------------------------------------------------------------------------

/** "+N −M": a property is a line (diff.md rule 1). */
export interface Churn {
  add: number
  del: number
}

/**
 * What a piece is. `component` is a component or a component set, `variant` a component inside a
 * set; `page` is a page added, removed or renamed.
 */
export type PieceKind =
  | 'layer'
  | 'component'
  | 'variant'
  | 'variable'
  | 'collection'
  | 'style'
  | 'page'

/**
 * A–D–M–R. `renamed` when only the name changed; `moved` when it changed parent or page, or only
 * its order among siblings (then a nudge unless that order shows).
 */
export type PieceStatus = 'added' | 'deleted' | 'modified' | 'renamed' | 'moved'

/**
 * `property`: main and the branch both changed the same property since the base, to different
 * values. `edit-delete`: one side deleted what the other edited; the piece is kept and flagged.
 */
export type ConflictKind = 'none' | 'property' | 'edit-delete'

/** Which part of the Design panel a property belongs to, for ordering and grouping rows. */
export type PropertyGroup =
  | 'identity'
  | 'tree'
  | 'position'
  | 'size'
  | 'layout'
  | 'appearance'
  | 'fill'
  | 'stroke'
  | 'effect'
  | 'text'
  | 'component'
  | 'variable'
  | 'style'
  | 'other'

/** One property of a piece that the branch changed: one line of churn each side. */
export interface PropertyChange {
  /**
   * The field: a layer field (`fills`, `cornerRadius`, `name`), `parent` or `order` for its place,
   * `page`; for a variable `value:<modeId>` per mode; for a collection `mode:<modeId>`.
   */
  key: string
  group: PropertyGroup
  /** Plain label, "Fill", "Corner radius", "Value · Dark". */
  label: string
  /** Encoded values on each side; `undefined` where the piece does not exist or lacks the field. */
  base: EncodedValue | undefined
  main: EncodedValue | undefined
  branch: EncodedValue | undefined
  /** Plain text of the base value and the branch value: "Neutral/900", "8", "'Get started'". */
  before: string | null
  after: string | null
  /** Plain text of main's value when main changed it since the base. */
  mainText: string | null
  /** "Fill Neutral/900 → Sand/500", "Corner radius 8 → 12", "Text 'Get started' → 'Start'". */
  sentence: string
  /** Main changed this property since the base too. */
  mainChanged: boolean
  /** Main changed it to something else: a `property` conflict. */
  conflict: boolean
  /** A position change under 1px, or an order change that shows nothing. */
  nudge: boolean
  /**
   * Fields this line stands for besides `key`, merged with it and never listed: the four corner
   * radii under "Corner radius", the sides under "Padding", strokes under "Stroke weight". `key`
   * may then be a name for the group rather than a field (`padding`, `paddingHorizontal`).
   */
  mirrored?: string[]
}

/** Where a piece sits in the branch (or in the base, for a deleted one). */
export interface PiecePlace {
  parentId: string | null
  index: number
  /** The sibling just below it and just above it, for replaying its place elsewhere. */
  afterId: string | null
  beforeId: string | null
}

/**
 * What applying a piece writes, captured at diff time so a plan is self-contained and can be
 * stored or sent. Values are encoded as in snapshots.
 */
export interface PieceReplay {
  /** A layer the branch added, or one to recreate: its whole branch record. */
  node?: SnapshotNode
  /**
   * Layers created with it that are not pieces of their own, parents first: an added instance's
   * layers, which come from its component.
   */
  subtree?: SnapshotNode[]
  /**
   * Bookkeeping written on other layers with it, such as the override record of the instance a
   * changed layer sits in, so a later sync keeps the change.
   */
  extra?: Array<{ id: string; fields: Record<string, EncodedValue> }>
  /** A layer's fields to write, cause fields and bookkeeping alike (`instanceOverrides`). */
  fields?: Record<string, EncodedValue>
  /** Fields to clear (absent on the branch). */
  absent?: string[]
  /** Its place in the branch, for added and moved layers. */
  place?: PiecePlace
  /** A variable or collection as the branch has it; null when the branch deleted it. */
  variable?: Variable | null
  collection?: VariableCollection | null
}

/** One stable-id object the branch changed (diff.md rule 3). */
export interface Piece {
  /** Its stable id: a layer's id, a variable's or collection's id; a style's layer id. */
  id: string
  kind: PieceKind
  status: PieceStatus
  /** Its name on the branch, or in the base for a deleted piece. */
  name: string
  /** The base name, when renamed. */
  previousName: string | null
  nodeType: NodeType | null
  /** Page / frame / … / layer; Variables / collection / group / name; Styles / name. */
  path: string[]
  pathText: string
  pageId: string | null
  /** The top-level frame or section it sits in (itself when it is one); null off the canvas. */
  frameId: string | null
  /** Its parent piece id in the change tree (a layer's parent layer), or null. */
  parentId: string | null
  /** The style id layers reference, for a style piece. */
  styleId: string | null
  /** Changed properties, causes only: what reached it as an effect is not listed. */
  properties: PropertyChange[]
  churn: Churn
  conflict: ConflictKind
  /** Keys of the properties in conflict; empty for an edit-delete. */
  conflictKeys: string[]
  /** Which side deleted it, for an `edit-delete`. */
  deletedOn: 'main' | 'branch' | null
  /** It reaches other layers: a component with instances, a bound variable, a used style. */
  isCause: boolean
  /** Every change is a nudge (the "Hide nudges" filter hides it). */
  nudge: boolean
  /** Ids into `ChangeSet.effects` that this piece causes. */
  effectIds: string[]
  replay: PieceReplay
}

/** A frame touched only by effects is `affected`. */
export type FrameStatus = 'added' | 'deleted' | 'modified' | 'affected'

/** A top-level frame or section a change reaches, directly or as an effect. */
export interface FrameChange {
  id: string
  name: string
  pageId: string
  pageName: string
  status: FrameStatus
  /** Pieces inside it, the frame's own first when it is one. */
  pieceIds: string[]
  /** Pieces elsewhere whose effects reach it. */
  causeIds: string[]
  /** Layers in it changed as effects (counted once). */
  affectedLayers: number
  churn: Churn
  conflicts: number
  /** Every change in it is a nudge and no effect reaches it. */
  nudgeOnly: boolean
  /** Hash of the frame's after state (branch), for Viewed marks; '' for a deleted frame. */
  viewKey: string
}

export type EffectKind = 'instance' | 'variable' | 'style' | 'layout'

/** Layers one cause changed in one frame. */
export interface EffectFrame {
  frameId: string
  layers: number
}

/** A cause piece and what it reached (diff.md rule 2: effects never count toward churn). */
export interface Effect {
  /** `<causeId>:<kind>`. */
  id: string
  causeId: string
  kind: EffectKind
  frames: EffectFrame[]
  /** Layers reached, across frames. */
  layers: number
  /** "Color/Primary · affects 340 layers in 12 frames". */
  sentence: string
}

export interface ChangeTotals {
  churn: Churn
  pieces: number
  frames: number
  /** Frames reached only by effects. */
  affectedFrames: number
  conflicts: number
  nudges: number
}

/** The branch's change against its base, three-way with main. */
export interface ChangeSet {
  /** Main is the base: no conflicts are possible. */
  twoWay: boolean
  pieces: Piece[]
  frames: FrameChange[]
  effects: Effect[]
  totals: ChangeTotals
}

export interface DiffOptions {
  /** Hash each touched frame's after state into `viewKey` (default true). */
  viewKeys?: boolean
}

// ---------------------------------------------------------------------------------------------
// Merge
// ---------------------------------------------------------------------------------------------

/** Which side wins a conflict. */
export type ConflictChoice = 'main' | 'branch'

/**
 * By piece id: one choice for the whole piece, or one per property key. An `edit-delete` takes
 * the whole-piece form.
 */
export type MergeResolutions = Record<string, ConflictChoice | Record<string, ConflictChoice>>

export interface MergeSelection {
  /** Piece ids to merge. Neither `pieces` nor `frames`: everything. */
  pieces?: string[]
  /** Frame ids: every piece in them. */
  frames?: string[]
  resolutions?: MergeResolutions
}

/**
 * Why a step is in the plan: picked (directly or in a picked frame), or pulled in because a
 * picked piece needs it.
 */
export type MergeReason =
  | 'picked'
  | 'in-frame'
  | 'parent'
  | 'component'
  | 'variable'
  | 'collection'
  | 'style'
  | 'child'

export type MergeOp = 'create' | 'update' | 'delete' | 'move'

export interface MergeStep {
  pieceId: string
  kind: PieceKind
  op: MergeOp
  reason: MergeReason
  /** The picked piece that needs it, for a dependency. */
  neededBy: string | null
  /** Property keys it writes, after resolutions; empty for create and delete. */
  keys: string[]
  /** Plain reason: "Needed by Hero / CTA: uses Button/Primary". */
  note: string
}

export interface UnresolvedConflict {
  pieceId: string
  kind: Exclude<ConflictKind, 'none'>
  keys: string[]
}

export interface MergePlan {
  /** In apply order: collections, variables, pages, styles, layers parents first; deletes last. */
  steps: MergeStep[]
  /** The steps pulled in as dependencies (also in `steps`). */
  dependencies: MergeStep[]
  /** Conflicts with no resolution; `applyMerge` refuses while any remain. */
  unresolved: UnresolvedConflict[]
  /** Pieces left out: not picked, or a conflict resolved to main's side. */
  skipped: string[]
  /** What each step writes, by piece id. */
  replay: Record<string, PieceReplay>
  churn: Churn
}

/** A layer document an edit is recorded in: the editor (`createEditor`) or a bare graph. */
export interface MergeEditor {
  graph: SceneGraph
  recordEdit<T>(options: { label: string; ownStep?: boolean }, run: () => T): T
  requestRender?(): void
}

export interface ApplyOptions {
  /** The undo step's label: "Merged Make onboarding dark (#4)". */
  label?: string
}

export interface MergeResult {
  /** True when the plan landed; false when it was refused and nothing changed. */
  applied: boolean
  /** Why it was refused: unresolved conflicts, or problems the merge would introduce. */
  refusal: 'unresolved' | 'problems' | 'failed' | null
  /** Problems the merge would have introduced (none when applied). */
  problems: GraphProblem[]
  /** Steps that wrote something. */
  steps: number
  /** The error message when it failed for another reason. */
  error: string | null
}

// ---------------------------------------------------------------------------------------------
// Validation
// ---------------------------------------------------------------------------------------------

export type GraphProblemKind =
  | 'cycle'
  | 'orphan'
  | 'missing-component'
  | 'missing-variable'
  | 'missing-style'
  | 'duplicate-child'

export interface GraphProblem {
  kind: GraphProblemKind
  /** The layer the problem is on. */
  nodeId: string
  /** What it references, for missing ones; the other parent, for a duplicate child. */
  ref: string | null
  message: string
}

// ---------------------------------------------------------------------------------------------
// Bring back
// ---------------------------------------------------------------------------------------------

export interface BringBackOptions {
  /** The undo step's label; default "Brought back <name>". */
  label?: string
}

export interface BringBackResult {
  /** True when something changed. */
  restored: boolean
  /** What it did: recreated a layer gone since, set fields back, removed one added since. */
  op: 'create' | 'update' | 'delete' | 'none'
  problems: GraphProblem[]
  refusal: 'problems' | 'missing' | 'failed' | null
}

// ---------------------------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------------------------

/** RGBA pixels, unpremultiplied, row by row. */
export interface FramePixels {
  width: number
  height: number
  data: Uint8Array
}

/**
 * Draws layers of one page offscreen. `headlessFrameRasterizer()` uses the app's own offscreen
 * CanvasKit renderer, `canvasKitFrameRasterizer(editor.renderer)` the canvas's; tests pass their
 * own. Either may answer now or later.
 */
export interface FrameRasterizer {
  render(
    graph: SceneGraph,
    pageId: string,
    nodeIds: string[],
    scale: number
  ): FramePixels | null | Promise<FramePixels | null>
  /** Encodes pixels for display or storage, when the renderer can (`webp`, else `png`). */
  encode?(pixels: FramePixels, format: 'webp' | 'png'): Uint8Array | null
}

/** One side of a frame drawn: pixels, and where they sit in frame coordinates. */
export interface FrameImage {
  pixels: FramePixels
  /** Encoded image when asked for (`RenderFrameOptions.encode`). */
  bytes: Uint8Array | null
  scale: number
  /** The drawn area in the frame's own coordinates (shadows can reach outside the frame). */
  bounds: Rect
}

export interface FrameDiffRender {
  frameId: string
  /** Null when the frame does not exist on that side. */
  before: FrameImage | null
  after: FrameImage | null
  /** Changed regions in frame coordinates, merged; empty when nothing shows a change. */
  regions: Rect[]
  /** The cache key: frame id and both sides' state hashes. */
  key: string
}

export interface RenderFrameOptions {
  /** Pixels per unit (default 1, lowered to keep within `maxPixels`). */
  scale?: number
  /** Largest side image, in pixels (default 4096 × 4096). */
  maxPixels?: number
  /** Changed layers whose bounds seed the regions (a piece's own layers). */
  seedNodeIds?: string[]
  /** Encode both sides too. */
  encode?: 'webp' | 'png'
  /** Per-channel tolerance 0–255 before a pixel counts as changed (default 8). */
  tolerance?: number
  /** Size of the cells changed pixels are gathered in, in pixels (default 8). */
  cell?: number
}

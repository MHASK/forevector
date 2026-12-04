/**
 * Forevector: an agent's own view of a document, apart from the person's. Nothing an agent does
 * moves the person's page, selection, or viewport: the page an agent switches to, the layers it
 * selects, and where it scrolls and zooms are its own, and people see them as its presence (its
 * cursor, its selection outline, and its page in the faces). Only following the agent moves the
 * person's view there (`./registry.ts`).
 */
import { ZOOM_MAX, ZOOM_MIN } from '@open-pencil/core/constants'
import type { FigmaAPI, FigmaViewportHost } from '@open-pencil/core/figma-api'
import { screenCenterInWorld, screenToWorld } from '@open-pencil/core/geometry'
import { computeContentBounds } from '@open-pencil/core/io/formats/raster'
import type { Rect, Vector } from '@open-pencil/scene-graph/primitives'

import type { EditorStore } from '@/app/editor/active-store'

import { agentPlacement } from './registry'
import type { AgentPresence, PersonPoint } from './types'

/** Room a fit leaves around the layers, as Zoom to selection does: its insets and the toolbar. */
const FIT_MARGIN = { width: 100, height: 160 }

/** An agent's pan and zoom: the world point at the middle of its view, on its page. */
export interface AgentViewport {
  pageId: string
  center: Vector
  zoom: number
}

/** What an agent's view shows people: where its cursor is, what it selected, on which page. */
export type AgentViewPresence = Partial<
  Pick<AgentPresence, 'pageId' | 'cursor' | 'selection' | 'outline'>
>

/**
 * Where an agent works and looks. Its calls read and write the graph by page id, so the page it
 * switches to is only its own; reading the selection still reads the person's, which is how a
 * person points an agent at layers, while selecting shows as the agent's own selection.
 */
export interface AgentView {
  /**
   * The page the agent's calls work on when they name none; null while it has not chosen one, so
   * they work where the person looks, as an MCP session's do until it switches page.
   */
  readonly pageId: string | null
  /** The layers the agent last selected, shown as its selection; null until it selects. */
  readonly selection: readonly string[] | null
  /** Where the agent last scrolled and zoomed; null until it moves its view. */
  readonly viewport: AgentViewport | null
  /** The agent switched to `pageId`: its selection and view there start afresh. */
  moveTo(pageId: string): void
  /** The agent selected `ids`; people see them outlined as its selection. */
  select(ids: readonly string[]): void
  /** The agent scrolled or zoomed its view; followers see what it sees. */
  look(viewport: AgentViewport): void
}

function clampZoom(zoom: number): number {
  return Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, zoom))
}

/** The middle of what a page holds, where an agent that switched to it is shown. */
function pageMiddle(store: EditorStore, pageId: string): Vector {
  const ids = store.graph.getChildren(pageId).map((node) => node.id)
  const bounds = computeContentBounds(store.graph, ids)
  if (!bounds) return { x: 0, y: 0 }
  return { x: (bounds.minX + bounds.maxX) / 2, y: (bounds.minY + bounds.maxY) / 2 }
}

/**
 * A new view for an agent working in `store`, starting on `pageId` (null: wherever the person
 * looks). Each change goes to `show`, which publishes it as the agent's presence. Without a store
 * the view only remembers where the agent is, for a run nobody sees on the canvas.
 */
export function createAgentView(
  store: EditorStore | null,
  pageId: string | null,
  show: (presence: AgentViewPresence) => void = () => undefined
): AgentView {
  let page = pageId
  let selection: readonly string[] | null = null
  let viewport: AgentViewport | null = null

  function enter(next: string): boolean {
    if (page === next) return false
    page = next
    selection = null
    viewport = null
    return true
  }

  return {
    get pageId() {
      return page
    },
    get selection() {
      return selection
    },
    get viewport() {
      return viewport
    },
    moveTo(next) {
      if (!enter(next) || !store) return
      const middle = pageMiddle(store, next)
      show({
        pageId: next,
        cursor: { ...middle, pageId: next },
        selection: undefined,
        outline: undefined
      })
    },
    select(ids) {
      if (!store) {
        selection = [...ids]
        return
      }
      const present = ids.filter((id) => store.graph.getNode(id))
      const placement =
        present.length > 0
          ? agentPlacement(store, present, page ?? store.state.currentPageId)
          : null
      if (placement?.pageId) enter(placement.pageId)
      selection = present
      show(placement ?? { selection: undefined, outline: undefined })
    },
    look(next) {
      enter(next.pageId)
      const zoom = clampZoom(next.zoom)
      viewport = { pageId: next.pageId, center: { ...next.center }, zoom }
      const cursor: PersonPoint = { ...next.center, pageId: next.pageId, zoom }
      show({ pageId: next.pageId, cursor, outline: undefined })
    }
  }
}

/** The view people get when they look at `pageId`, the person's own when it is on screen. */
function viewOf(
  store: EditorStore,
  pageId: string,
  own: AgentViewport | null
): { center: Vector; zoom: number } {
  if (own?.pageId === pageId) return { center: own.center, zoom: own.zoom }
  const { width, height } = store.getViewportSize()
  if (pageId === store.state.currentPageId) {
    return { center: screenCenterInWorld(store.state, width, height), zoom: store.state.zoom }
  }
  return { center: pageMiddle(store, pageId), zoom: 1 }
}

/**
 * `figma.viewport` for an agent: it reads the agent's own view, or the person's until the agent
 * moves its own, and moving it moves only the agent's, which `view` shows as its presence. A call
 * with no agent behind it keeps the move to itself. The person's canvas never moves.
 */
export function agentViewportHost(
  store: EditorStore,
  currentPageId: () => string,
  view?: AgentView
): FigmaViewportHost {
  // A call's own view when no agent keeps one, so what it set reads back within the call.
  let local: AgentViewport | null = null
  const own = () => view?.viewport ?? local
  function set(pageId: string, center: Vector, zoom: number) {
    if (!Number.isFinite(center.x) || !Number.isFinite(center.y) || !Number.isFinite(zoom)) return
    const next = { pageId, center: { x: center.x, y: center.y }, zoom: clampZoom(zoom) }
    if (view) view.look(next)
    else local = next
  }
  return {
    get: () => {
      const { width, height } = store.getViewportSize()
      const { center, zoom } = viewOf(store, currentPageId(), own())
      const topLeft = screenToWorld(
        { panX: width / 2 - center.x * zoom, panY: height / 2 - center.y * zoom, zoom },
        { x: 0, y: 0 }
      )
      return { center, zoom, bounds: { ...topLeft, width: width / zoom, height: height / zoom } }
    },
    set,
    fit: (pageId, bounds: Rect) => {
      // As Figma's `scrollAndZoomIntoView`: the layers fill the view, zoomed in no further than 100%.
      const { width, height } = store.getViewportSize()
      const fit = Math.min(
        (width - FIT_MARGIN.width) / bounds.width,
        (height - FIT_MARGIN.height) / bounds.height
      )
      const zoom = Math.min(Number.isFinite(fit) && fit > 0 ? fit : 1, 1)
      set(pageId, { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 }, zoom)
    }
  }
}

/** Where a call's API starts: its page, and the selection it was handed, the person's. */
export interface CallViewStart {
  pageId: string
  selection: readonly unknown[]
}

/** Notes where `figma` starts, before the call runs, for `settleAgentView`. */
export function callViewStart(figma: FigmaAPI): CallViewStart {
  return { pageId: figma.currentPageId, selection: figma.currentPage.selection }
}

/**
 * Hands what a finished call changed of where it looks to its agent's view: the page it switched
 * to and the layers it selected. The person's page and selection stay as they are.
 */
export function settleAgentView(view: AgentView, figma: FigmaAPI, start: CallViewStart): void {
  if (figma.currentPageId !== start.pageId) view.moveTo(figma.currentPageId)
  const selection = figma.currentPage.selection
  // The setter replaces the list, so the one the call started with means it selected nothing.
  if (selection !== start.selection) view.select(selection.map((node) => node.id))
}

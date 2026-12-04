import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { getAxisAlignedWorldBounds } from '@open-pencil/scene-graph/coordinate'
import type { VisualBounds } from '@open-pencil/scene-graph/geometry'
import { slideRows } from '@open-pencil/scene-graph/slides'

import { findPageId } from './subgraph'
import type { ExportRequest } from './types'

/** The layers an export draws, all on one page. */
export interface ExportNodes {
  pageId: string
  nodeIds: string[]
  /** Forevector: the area drawn, a slice's, in place of what the layers cover. */
  bounds?: VisualBounds
}

/**
 * Forevector: what a slice exports, as Figma's do: everything on its page that shows inside its
 * area, cut to it; other slices draw nothing and are left out.
 */
function sliceExportNodes(graph: SceneGraph, slice: SceneNode, pageId: string): ExportNodes | null {
  const page = graph.getNode(pageId)
  if (!page) return null
  const area = getAxisAlignedWorldBounds(slice, graph)
  const bounds = {
    minX: area.x,
    minY: area.y,
    maxX: area.x + area.width,
    maxY: area.y + area.height
  }
  const nodeIds = page.childIds.filter((id) => {
    const node = graph.getNode(id)
    if (!node?.visible || node.type === 'SLICE') return false
    const box = getAxisAlignedWorldBounds(node, graph)
    return (
      box.x < bounds.maxX &&
      box.x + box.width > bounds.minX &&
      box.y < bounds.maxY &&
      box.y + box.height > bounds.minY
    )
  })
  return { pageId, nodeIds, bounds }
}

/** The one layer an export target names, or null for a document, page, or several layers. */
export function singleExportNode(target: ExportRequest['target']): string | null {
  if (target.scope === 'node') return target.nodeId
  if (target.scope === 'selection' && target.nodeIds.length === 1) return target.nodeIds[0]
  return null
}

/**
 * The page and layers an export request draws: a document's first page, a page's layers, or the
 * layers selected, which must stay on one page; null when the target is gone.
 */
export function resolveExportNodes(request: ExportRequest): ExportNodes | null {
  switch (request.target.scope) {
    case 'document': {
      const page = request.graph.getPages()[0]
      return { pageId: page.id, nodeIds: page.childIds }
    }
    case 'page': {
      const page = request.graph.getNode(request.target.pageId)
      if (!page) return null
      return { pageId: page.id, nodeIds: page.childIds }
    }
    case 'selection': {
      const first = request.target.nodeIds[0]
      if (!first) return null
      const pageId = findPageId(request.graph, first)
      if (!pageId) return null
      if (!request.target.nodeIds.every((nodeId) => findPageId(request.graph, nodeId) === pageId)) {
        throw new Error('Export selection must stay on a single page')
      }
      return { pageId, nodeIds: request.target.nodeIds }
    }
    case 'node': {
      // Forevector: a slice exports the area it marks.
      const slice = request.graph.getNode(request.target.nodeId)
      if (slice?.type === 'SLICE') {
        const pageId = findPageId(request.graph, slice.id)
        return pageId ? sliceExportNodes(request.graph, slice, pageId) : null
      }
      return resolveExportNodes({
        ...request,
        target: { scope: 'selection', nodeIds: [request.target.nodeId] }
      })
    }
    default:
      return null
  }
}

/** A deck's slide an export makes a page or slide of, on the design page that holds it. */
export interface ExportSlide {
  pageId: string
  slide: SceneNode
}

/**
 * The deck's slides an export draws, in the deck's order: every slide of a document or page that
 * holds a deck, skipped ones included, or the layers selected when each is a slide. Null for any
 * other target, which exports as layers do.
 */
export function resolveExportSlides(request: ExportRequest): ExportSlide[] | null {
  const { graph, target } = request
  const ofPage = (pageId: string) =>
    slideRows(graph, pageId)
      .flat()
      .map((slide) => ({ pageId, slide }))
  let slides: ExportSlide[]
  if (target.scope === 'document') {
    slides = graph.getPages().flatMap((page) => ofPage(page.id))
  } else if (target.scope === 'page') {
    slides = ofPage(target.pageId)
  } else {
    const ids = target.scope === 'node' ? [target.nodeId] : target.nodeIds
    if (ids.length === 0 || !ids.every((id) => graph.getNode(id)?.type === 'SLIDE')) return null
    const named = new Set(ids)
    // The pages in the document's order, whatever order the slides were picked in.
    const holding = new Set(ids.flatMap((id) => findPageId(graph, id) ?? []))
    slides = graph
      .getPages()
      .filter((page) => holding.has(page.id))
      .flatMap((page) => ofPage(page.id).filter(({ slide }) => named.has(slide.id)))
  }
  return slides.length > 0 ? slides : null
}

/**
 * An artboard, or one element of it, as SVG of real vectors (rectangles, paths, text), as the
 * editor exports layers: the artboard's page is laid out by the browser at the artboard's size,
 * turned into layers as the editor imports HTML, and those layers are written as SVG with their
 * text set as the editor sets it. Not HTML wrapped in `<foreignObject>`, which design tools and
 * most SVG renderers do not draw.
 */
import { atPath } from './state'

export interface BoardSVGRequest {
  /** The artboard's page as the canvas shows it (`boardDocument`), which element paths point into. */
  source: string
  width: number
  height: number
  /** The layer name of what is exported, and the file's. */
  name: string
  /** Where the artboard's relative files (pictures, fonts, stylesheets) resolve. */
  baseURL?: string
  /** One element, by where it sits under the body (`pathOf`); the whole artboard without it. */
  path?: number[]
}

/** The id the element is found by among the layers, which name themselves by their element's id. */
const MARK_PREFIX = 'fv-export-'

/** The page with the element given an id to find it by: its own, or one made up. */
function markedSource(
  source: string,
  path: number[] | undefined
): { html: string; mark: string | null } {
  if (!path) return { html: source, mark: null }
  const doc = new DOMParser().parseFromString(source, 'text/html')
  const element = atPath(doc.body, path)
  if (!element) throw new Error('The element is no longer in the artboard’s file')
  if (!element.id) element.id = `${MARK_PREFIX}${crypto.randomUUID().slice(0, 8)}`
  return { html: `<!doctype html>\n${doc.documentElement.outerHTML}`, mark: element.id }
}

export async function boardSVG(request: BoardSVGRequest): Promise<string> {
  const [{ loadHTMLImporter }, { pageFetch }, { svgFormat }] = await Promise.all([
    import('@/app/document/io/importer'),
    import('@/app/document/io/url/fetch'),
    import('@open-pencil/core/io')
  ])
  const importer = await loadHTMLImporter()
  const { html, mark } = markedSource(request.source, request.path)
  const viewport = { width: request.width, height: request.height }
  const fetch = pageFetch(request.baseURL)
  const styled = await importer.browserHTMLToDesignDocument(html, {
    compute: { layout: true, viewport },
    baseURL: request.baseURL,
    importLinkedStylesheets: true,
    fetch
  })
  const pageFamilies = await importer.loadPageFontFaces(styled, fetch)
  const graph = await importer.sceneGraphFromStyledHTML(styled, {
    pageName: request.name,
    pageFamilies,
    // The whole artboard goes in one frame its size, which clips what it clips on the canvas.
    pageWindow: mark ? undefined : viewport
  })
  const page = graph.getPages()[0]
  if (!page) throw new Error('The artboard drew nothing')
  const target = mark
    ? [...graph.getAllNodes()].find((node) => node.name === mark)
    : graph.getChildren(page.id)[0]
  if (!target) throw new Error('The element drew nothing')
  target.name = request.name
  const result = await svgFormat.exportContent?.({
    graph,
    target: { scope: 'node', nodeId: target.id }
  })
  if (typeof result?.data !== 'string') throw new Error('The artboard drew nothing')
  return withGenericFamilies(result.data)
}

const GENERIC_FAMILY = /\b(?:sans-serif|serif|monospace|cursive|fantasy|system-ui)\b/
const MONOSPACED = /mono|code|courier|consol/i
const SERIFED = /(?<!sans[\s-]?)serif|times|georgia|garamond/i

function genericFamily(family: string): string {
  if (MONOSPACED.test(family)) return 'monospace'
  if (SERIFED.test(family)) return 'serif'
  return 'sans-serif'
}

/**
 * Each font the SVG names, followed by the generic family it belongs to, so a viewer without that
 * font (an `<img>`, a browser, a previewer) keeps sans text sans rather than falling back to serif.
 */
function withGenericFamilies(svg: string): string {
  return svg.replaceAll(/font-family="([^"]+)"/g, (whole, family: string) =>
    GENERIC_FAMILY.test(family) ? whole : `font-family="${family}, ${genericFamily(family)}"`
  )
}

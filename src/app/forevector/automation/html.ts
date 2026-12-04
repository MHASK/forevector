import * as v from 'valibot'

import type { SceneGraph } from '@open-pencil/scene-graph'
import { getAxisAlignedBoundsInParent } from '@open-pencil/scene-graph/coordinate'
import type { Vector } from '@open-pencil/scene-graph/primitives'
import { applyGraphTransfer, prepareGraphTransfer } from '@open-pencil/scene-graph/transfer'

import {
  agentFinished,
  agentStarted,
  readAgentSession,
  withSubagent
} from '@/app/automation/agents'
import type { AutomationTarget } from '@/app/automation/bridge/target'
import { automationUndoLabel, executeWithDocumentUndo } from '@/app/automation/execution/editor'
import { loadHTMLImporter } from '@/app/document/io/importer'
import { pageFetch } from '@/app/document/io/url/fetch'
import { importIconMatcher } from '@/app/editor/icons/provider'
import { fetchPublicPage } from '@/app/forevector/import-url/page'

/**
 * Forevector: `import_html`, how an agent's HTML becomes editable layers (the blend: layers are
 * the master copy, HTML only a way in). The page is laid out as the app's own browser lays it
 * out, at the width and height given, and its layers land in one frame the size of that window,
 * on the agent's page, as one undo step. Nothing moves the person's page, selection, or view.
 * A page can come as its `url` instead: a public web page the app fetches, read against its own
 * address, so its stylesheets, pictures and fonts come along (`forevector/import-url/page.ts`);
 * on the desktop its scripts build it first, in a hidden window held to public addresses.
 */

/** The window a page is laid out in unless the call names one: a laptop's, as HTML import uses. */
const DEFAULT_WINDOW = { width: 1440, height: 900 }
/** Room left between what a page holds and a frame placed beside it, as `import_mermaid` leaves. */
const BESIDE_GAP = 100

const sizeSchema = v.pipe(v.number(), v.integer(), v.minValue(16), v.maxValue(10_000))
const positionSchema = v.pipe(v.number(), v.minValue(-1_000_000), v.maxValue(1_000_000))

const importArgsSchema = v.object({
  html: v.optional(v.pipe(v.string(), v.minLength(1))),
  url: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(2048))),
  name: v.optional(v.pipe(v.string(), v.minLength(1))),
  parent_id: v.optional(v.pipe(v.string(), v.minLength(1))),
  x: v.optional(positionSchema),
  y: v.optional(positionSchema),
  width: v.optional(sizeSchema),
  height: v.optional(sizeSchema),
  agent: v.optional(v.unknown())
})

type ImportArgs = v.InferOutput<typeof importArgsSchema>

/** The page's title, which names its frame when the call names none. */
function htmlTitle(html: string): string | null {
  const title = new DOMParser().parseFromString(html, 'text/html').title.trim()
  return title.length > 0 ? title : null
}

/** The page to lay out: its HTML and, for a fetched page, the address it is read against. */
interface PageSource {
  html: string
  baseURL?: string
}

/** The layers the HTML lays out, in one frame named `name` the size of the window. */
async function layersOf(
  target: AutomationTarget,
  page: PageSource,
  window: { width: number; height: number },
  name: string,
  signal?: AbortSignal
): Promise<{ graph: SceneGraph; rootIds: string[] }> {
  const { browserHTMLToDesignDocument, loadPageFontFaces, sceneGraphFromStyledHTML } =
    await loadHTMLImporter()
  // A fetched page brings its stylesheets, pictures and fonts from where it lives.
  const fetch = pageFetch(page.baseURL)
  const styled = await browserHTMLToDesignDocument(page.html, {
    compute: { layout: true, viewport: window },
    baseURL: page.baseURL,
    importLinkedStylesheets: page.baseURL !== undefined,
    signal,
    fetch
  })
  signal?.throwIfAborted()
  const graph = await sceneGraphFromStyledHTML(styled, {
    pageName: name,
    matchIcon: importIconMatcher(target.store, signal),
    pageFamilies: await loadPageFontFaces(styled, fetch),
    pageWindow: window
  })
  return { graph, rootIds: [...graph.getPages()[0].childIds] }
}

/** Where the frame goes: the call's point, else beside what the parent already holds. */
function placement(graph: SceneGraph, parentId: string, args: ImportArgs): Vector {
  const content = (graph.getNode(parentId)?.childIds ?? []).flatMap((id) => graph.getNode(id) ?? [])
  const bounds = content.length > 0 ? getAxisAlignedBoundsInParent(content, parentId, graph) : null
  return {
    x: args.x ?? (bounds ? bounds.x + bounds.width + BESIDE_GAP : 0),
    y: args.y ?? bounds?.y ?? 0
  }
}

/** Lays the HTML out and adds its layers to the target page; the bridge's `import_html` command. */
export async function handleImportHTML(
  target: AutomationTarget,
  rawArgs: unknown,
  signal?: AbortSignal
): Promise<unknown> {
  const parsed = v.safeParse(importArgsSchema, rawArgs)
  if (!parsed.success) throw new Error(`Invalid import_html arguments: ${parsed.issues[0].message}`)
  const args = parsed.output
  const store = target.store
  const parentId = args.parent_id ?? target.pageId
  if (!store.graph.getNode(parentId)) throw new Error(`Parent ${parentId} not found`)
  const window = {
    width: args.width ?? DEFAULT_WINDOW.width,
    height: args.height ?? DEFAULT_WINDOW.height
  }
  if ((args.html === undefined) === (args.url === undefined)) {
    throw new Error('Invalid import_html arguments: pass exactly one of html and url.')
  }

  const read = readAgentSession(args.agent)
  const session = read && withSubagent(read)
  const reply = session ? agentStarted(store, session, target.pageId) : 0
  let created: string[] = []
  try {
    const page: PageSource = args.url
      ? // On the desktop the page's scripts build it first, in a window of the call's size.
        await fetchPublicPage(args.url, { signal, render: window }).then(({ html, url }) => ({
          html,
          baseURL: url
        }))
      : { html: args.html ?? '' }
    const name = args.name ?? htmlTitle(page.html) ?? 'HTML'
    const { graph: source, rootIds } = await layersOf(target, page, window, name, signal)
    if (rootIds.length === 0) throw new Error('The HTML shows nothing to import.')
    created = await executeWithDocumentUndo(
      store,
      target.pageId,
      automationUndoLabel('import_html'),
      async () => {
        const at = placement(store.graph, parentId, args)
        const plan = prepareGraphTransfer({
          source,
          rootIds,
          dependencyPageIds: [],
          target: store.graph,
          parentId
        })
        applyGraphTransfer(store.graph, plan)
        for (const id of plan.rootIds) store.graph.updateNode(id, at)
        return plan.rootIds
      },
      signal
    )
    store.requestRender()
  } finally {
    if (session) {
      agentFinished(store, session, {
        reply,
        pageId: target.pageId,
        nodeIds: created,
        edited: created.length > 0
      })
    }
  }
  const roots = created.flatMap((id) => store.graph.getNode(id) ?? [])
  return {
    ok: true,
    result: {
      ids: created,
      layers: roots.map((node) => ({
        id: node.id,
        name: node.name,
        x: node.x,
        y: node.y,
        width: node.width,
        height: node.height
      }))
    }
  }
}

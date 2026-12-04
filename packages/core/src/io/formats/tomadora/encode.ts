/**
 * Forevector: a whole document as a `.tomadora` folder of canonical JSON (plan:
 * `git-storage.md` §1). Same graph, same bytes: nothing written depends on time, the machine or
 * the order a map was filled in that a reader could not rebuild.
 *
 * - `document.json`: the format and its version, the document's kind and colour space, the root
 *   layer with its pages as references, and every other file the reader needs but cannot reach
 *   from a layer (variables, assets, comments, design memory, detached layers, Figma's schema).
 * - A page is a folder, `pages/<slug>_<id>/page.json` (internal pages under `internal/`). Its
 *   top-level frames, components, component sets and instances are a file each, nested whole;
 *   a section is a folder with `section.json` and its frames beside it; loose layers stay inline.
 *   One screen is one file, so two people on different screens never touch the same one.
 * - A layer is written where it is first reached from the root, children in order, as a
 *   snapshot of the document walks it; a child listed again elsewhere, or one the document
 *   lacks, is written as `{ "$id" }` so the child list survives as it is. Layers outside the tree
 *   go to `detached.json` with their parents named.
 * - Layout and text caches and raw Figma payloads go to each page's `derived.json` and
 *   `figma.json` (`fields.ts`).
 */
import type { PluginDataEntry, SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import {
  OPEN_PENCIL_PLUGIN_DATA,
  OPEN_PENCIL_PLUGIN_ID
} from '@open-pencil/scene-graph/plugin-data'

import { assetFileOf } from './assets'
import {
  ASSETS_DIR,
  BLOBS_DIR,
  COMMENTS_FILE,
  DERIVED_SIDECAR,
  DETACHED_FILE,
  DETACHED_VARIABLES_FILE,
  DOCUMENT_FILE,
  FIG_SCHEMA_FILE,
  FIGMA_SIDECAR,
  INTERNAL_DIR,
  MEMORY_FILE,
  PAGE_FILE,
  PAGES_DIR,
  SECTION_FILE,
  TOMADORA_FORMAT_ID,
  TOMADORA_FORMAT_VERSION,
  TOMADORA_SCHEMA_URL,
  VARIABLES_DIR
} from './constants'
import {
  compareFieldKeys,
  DERIVED_FIELDS,
  FIGMA_FIELDS,
  SOURCE_FIELD,
  sparseSource,
  storedFieldValues
} from './fields'
import { compareKeys, JSONObject, printJSON, type JSONValue } from './json'
import { baseName, FolderNames, refFrom } from './names'
import {
  encodePluginEntries,
  encodePluginValue,
  encodeRecord,
  encodeValue,
  type ValueSink
} from './values'

/** One file of the folder: its path inside it with `/` separators, JSON as text. */
export interface TomadoraFile {
  path: string
  data: string | Uint8Array
}

/** Top-level layers that get a file of their own on a page. */
const FILE_TYPES: ReadonlySet<SceneNode['type']> = new Set([
  'FRAME',
  'COMPONENT',
  'COMPONENT_SET',
  'INSTANCE'
])

/**
 * How a layer's children are written: pages as folders, frames as files, all inline, or (for a
 * detached layer) by id alone.
 */
type Placement = 'root' | 'container' | 'inline' | 'by-id'

/** The sidecar data of the layers under one page, or under the document outside pages. */
interface SidecarScope {
  readonly dir: string
  readonly derived: Map<string, Map<string, unknown>>
  readonly figma: Map<string, Map<string, unknown>>
}

function newScope(dir: string): SidecarScope {
  return { dir, derived: new Map(), figma: new Map() }
}

function dirOf(file: string): string {
  const slash = file.lastIndexOf('/')
  return slash === -1 ? '' : file.slice(0, slash)
}

function joinPath(dir: string, name: string): string {
  return dir ? `${dir}/${name}` : name
}

function isCommentsEntry(entry: PluginDataEntry): boolean {
  return (
    entry.pluginId === OPEN_PENCIL_PLUGIN_ID && entry.key === OPEN_PENCIL_PLUGIN_DATA.comments.key
  )
}

/** The design memory's document entries (plugin `tomadora`, keys `memory.*`). */
function isMemoryEntry(entry: PluginDataEntry): boolean {
  return entry.pluginId === 'tomadora' && entry.key.startsWith('memory.')
}

function pluginEntriesFile(entries: Array<{ at: number; entry: PluginDataEntry }>): JSONValue {
  return new JSONObject([
    [
      'entries',
      entries.map(
        ({ at, entry }) =>
          new JSONObject([
            ['at', at],
            ['key', entry.key],
            ['pluginId', entry.pluginId],
            ['value', encodePluginValue(entry.value)]
          ])
      )
    ]
  ])
}

/** A variable or collection: `id`, `name`, `type` first, the rest alphabetical. */
function recordJSON(record: object, sink: ValueSink): JSONValue {
  const encoded = encodeRecord(record, sink)
  if (!(encoded instanceof JSONObject)) return encoded
  const head = ['id', 'name', 'type']
  const rank = (key: string) => {
    const index = head.indexOf(key)
    return index === -1 ? head.length : index
  }
  return new JSONObject(
    encoded.entries.toSorted(([a], [b]) => rank(a) - rank(b) || compareKeys(a, b))
  )
}

class FolderWriter {
  readonly files = new Map<string, string | Uint8Array>()
  readonly sink: ValueSink = { blobs: new Map() }
  readonly written = new Set<string>()
  readonly #folders = new Map<string, FolderNames>()
  readonly #scopes: SidecarScope[] = []
  /** The document node's plugin data split into `comments.json` and `memory.json`. */
  readonly comments: Array<{ at: number; entry: PluginDataEntry }> = []
  readonly memory: Array<{ at: number; entry: PluginDataEntry }> = []

  constructor(readonly graph: SceneGraph) {}

  names(dir: string): FolderNames {
    let names = this.#folders.get(dir)
    if (!names) {
      names = new FolderNames()
      this.#folders.set(dir, names)
    }
    return names
  }

  scope(dir: string): SidecarScope {
    const scope = newScope(dir)
    this.#scopes.push(scope)
    return scope
  }

  /** The root's plugin data with comments and design memory taken out to their own files. */
  splitRootPluginData(entries: readonly PluginDataEntry[]): PluginDataEntry[] {
    const kept: PluginDataEntry[] = []
    entries.forEach((entry, at) => {
      if (isCommentsEntry(entry)) this.comments.push({ at, entry })
      else if (isMemoryEntry(entry)) this.memory.push({ at, entry })
      else kept.push(entry)
    })
    return kept
  }

  /** `node` as a layer object written in `file`, its children placed as `placement` says. */
  layer(
    node: SceneNode,
    enclosing: string | null,
    file: string,
    scope: SidecarScope,
    placement: Placement,
    ownScope: SidecarScope | null = null
  ): JSONObject {
    this.written.add(node.id)
    const fields = storedFieldValues(node)
    if (node.id === this.graph.rootId && fields.has('pluginData')) {
      const kept = this.splitRootPluginData(node.pluginData)
      if (kept.length > 0) fields.set('pluginData', kept)
      else fields.delete('pluginData')
    }
    fields.set('name', node.name)
    const entries: Array<[string, JSONValue]> = [
      ['id', node.id],
      ['type', node.type]
    ]
    const keys = [...fields.keys()].toSorted(compareFieldKeys)
    for (const key of keys) {
      const value = fields.get(key)
      if (DERIVED_FIELDS.has(key)) this.keepSidecar(scope.derived, node.id, key, value)
      else if (FIGMA_FIELDS.has(key)) {
        const kept = key === SOURCE_FIELD ? sparseSource(node.type, value) : value
        this.keepSidecar(scope.figma, node.id, key, kept)
      } else {
        entries.push([
          key,
          key === 'pluginData' && Array.isArray(value)
            ? encodePluginEntries(value, this.sink)
            : encodeValue(value, this.sink, key)
        ])
      }
    }
    const children = this.children(node, file, scope, placement)
    if (node.parentId !== enclosing) entries.push(['$parent', node.parentId])
    const sidecars = ownScope ? this.sidecarNames(ownScope) : []
    if (sidecars.length > 0) entries.push(['$sidecars', sidecars])
    if (children.length > 0) entries.push(['children', children])
    return new JSONObject(entries)
  }

  keepSidecar(
    into: Map<string, Map<string, unknown>>,
    id: string,
    key: string,
    value: unknown
  ): void {
    let fields = into.get(id)
    if (!fields) {
      fields = new Map()
      into.set(id, fields)
    }
    fields.set(key, value)
  }

  sidecarNames(scope: SidecarScope): string[] {
    const names: string[] = []
    if (scope.derived.size > 0) names.push(DERIVED_SIDECAR)
    if (scope.figma.size > 0) names.push(FIGMA_SIDECAR)
    return names
  }

  children(node: SceneNode, file: string, scope: SidecarScope, placement: Placement): JSONValue[] {
    const out: JSONValue[] = []
    for (const childId of node.childIds) {
      const child = this.graph.getNode(childId)
      if (placement === 'by-id' || !child || this.written.has(childId)) {
        out.push(new JSONObject([['$id', childId]]))
        continue
      }
      out.push(this.child(child, node.id, file, scope, placement))
    }
    return out
  }

  child(
    child: SceneNode,
    parentId: string,
    file: string,
    scope: SidecarScope,
    placement: Placement
  ): JSONValue {
    const dir = dirOf(file)
    if (placement === 'root' && child.type === 'CANVAS') {
      const top = child.internalOnly ? INTERNAL_DIR : PAGES_DIR
      const pageDir = joinPath(top, this.names(top).claim(baseName(child.name, child.id, 'page')))
      const pageFile = joinPath(pageDir, PAGE_FILE)
      const pageScope = this.scope(pageDir)
      this.unit(pageFile, this.layer(child, parentId, pageFile, pageScope, 'container', pageScope))
      return new JSONObject([['$file', refFrom(file, pageFile)]])
    }
    if (placement === 'container' && child.type === 'SECTION') {
      const sectionDir = joinPath(
        dir,
        this.names(dir).claim(baseName(child.name, child.id, 'section'))
      )
      const sectionFile = joinPath(sectionDir, SECTION_FILE)
      this.unit(sectionFile, this.layer(child, parentId, sectionFile, scope, 'container'))
      return new JSONObject([['$file', refFrom(file, sectionFile)]])
    }
    if (placement === 'container' && FILE_TYPES.has(child.type)) {
      const name = this.names(dir).claim(baseName(child.name, child.id, child.type), '.json')
      const frameFile = joinPath(dir, name)
      this.unit(frameFile, this.layer(child, parentId, frameFile, scope, 'inline'))
      return new JSONObject([['$file', refFrom(file, frameFile)]])
    }
    return this.layer(child, parentId, file, scope, 'inline')
  }

  unit(path: string, value: JSONValue): void {
    this.files.set(path, printJSON(value))
  }

  /** Layers the tree does not reach, flat, each with its parent and children by id. */
  detached(scope: SidecarScope): JSONValue[] {
    const out: JSONValue[] = []
    for (const node of this.graph.nodes.values()) {
      if (this.written.has(node.id)) continue
      // Children by id only: each detached child is written flat here as well.
      out.push(this.layer(node, null, DETACHED_FILE, scope, 'by-id'))
    }
    return out
  }

  writeSidecars(): void {
    for (const scope of this.#scopes) {
      for (const [name, data] of [
        [DERIVED_SIDECAR, scope.derived],
        [FIGMA_SIDECAR, scope.figma]
      ] as const) {
        if (data.size === 0) continue
        const ids = [...data.keys()].toSorted(compareKeys)
        const json = new JSONObject(
          ids.map((id): [string, JSONValue] => {
            const fields = data.get(id) ?? new Map<string, unknown>()
            const keys = [...fields.keys()].toSorted(compareKeys)
            return [
              id,
              new JSONObject(keys.map((key) => [key, encodeValue(fields.get(key), this.sink, key)]))
            ]
          })
        )
        this.files.set(joinPath(scope.dir, name), printJSON(json))
      }
    }
  }
}

/** Every collection as a file in `variables/`, in the document's order; strays in `_detached`. */
function writeVariables(writer: FolderWriter): string[] {
  const { graph, sink } = writer
  const listed: string[] = []
  const placed = new Set<string>()
  for (const collection of graph.variableCollections.values()) {
    const name = writer
      .names(VARIABLES_DIR)
      .claim(baseName(collection.name, collection.id, 'collection'), '.json')
    const path = joinPath(VARIABLES_DIR, name)
    const variables: JSONValue[] = []
    for (const variable of graph.variables.values()) {
      if (variable.collectionId !== collection.id) continue
      placed.add(variable.id)
      variables.push(recordJSON(variable, sink))
    }
    writer.unit(
      path,
      new JSONObject([
        ['collection', recordJSON(collection, sink)],
        ['variables', variables]
      ])
    )
    listed.push(path)
  }
  const strays = [...graph.variables.values()].filter((variable) => !placed.has(variable.id))
  if (strays.length > 0) {
    writer.unit(
      DETACHED_VARIABLES_FILE,
      new JSONObject([
        ['collection', null],
        ['variables', strays.map((variable) => recordJSON(variable, sink))]
      ])
    )
    listed.push(DETACHED_VARIABLES_FILE)
  }
  return listed
}

/** Images and clips as `assets/<sha1>.<ext>`; those kept under another name, with that name. */
function writeAssets(writer: FolderWriter): { assets: string[]; assetKeys: Map<string, string> } {
  const assets = new Set<string>()
  const assetKeys = new Map<string, string>()
  for (const [key, bytes] of writer.graph.images) {
    const { file, ownKey } = assetFileOf(key, bytes)
    writer.files.set(joinPath(ASSETS_DIR, file), bytes)
    if (ownKey) assetKeys.set(key, file)
    else assets.add(file)
  }
  return { assets: [...assets].toSorted(compareKeys), assetKeys }
}

/**
 * The document as the folder's files, sorted by path. The caller passes a whole graph: pages a
 * `.fig` has not loaded yet are not loaded here.
 */
export function encodeTomadoraFolder(graph: SceneGraph): TomadoraFile[] {
  const writer = new FolderWriter(graph)
  const top = writer.scope('')
  const root = graph.getNode(graph.rootId)
  if (!root) throw new Error('The document has no root layer')
  const rootLayer = writer.layer(root, null, DOCUMENT_FILE, top, 'root')
  const detached = writer.detached(top)
  const variables = writeVariables(writer)
  const { assets, assetKeys } = writeAssets(writer)

  const meta: Array<[string, JSONValue]> = []
  if (assetKeys.size > 0) {
    const keys = [...assetKeys.keys()].toSorted(compareKeys)
    meta.push(['assetKeys', new JSONObject(keys.map((key) => [key, assetKeys.get(key) ?? '']))])
  }
  if (assets.length > 0) meta.push(['assets', assets])
  if (writer.comments.length > 0) {
    writer.unit(COMMENTS_FILE, pluginEntriesFile(writer.comments))
    meta.push(['comments', COMMENTS_FILE])
  }
  if (detached.length > 0) {
    writer.unit(DETACHED_FILE, new JSONObject([['layers', detached]]))
    meta.push(['detached', DETACHED_FILE])
  }
  if (graph.figKiwiVersion !== null) meta.push(['figKiwiVersion', graph.figKiwiVersion])
  if (graph.figSchemaDeflated) {
    writer.files.set(FIG_SCHEMA_FILE, graph.figSchemaDeflated.slice())
    meta.push(['figSchema', FIG_SCHEMA_FILE])
  }
  if (graph.enabledLibraries.size > 0) {
    meta.push([
      'libraries',
      [...graph.enabledLibraries].map(([key, binding]) => [key, encodeValue(binding, writer.sink)])
    ])
  }
  if (writer.memory.length > 0) {
    writer.unit(MEMORY_FILE, pluginEntriesFile(writer.memory))
    meta.push(['memory', MEMORY_FILE])
  }
  if (variables.length > 0) meta.push(['variables', variables])

  // The top scope's sidecars hold the root's and detached layers' caches, known only now.
  const topSidecars = writer.sidecarNames(top)
  const rootEntries = rootLayer.entries.filter(([key]) => key !== 'children')
  if (topSidecars.length > 0) rootEntries.push(['$sidecars', topSidecars])
  const rootChildren = rootLayer.entries.find(([key]) => key === 'children')
  if (rootChildren) rootEntries.push(rootChildren)

  writer.unit(
    DOCUMENT_FILE,
    new JSONObject([
      ['$schema', TOMADORA_SCHEMA_URL],
      ['format', TOMADORA_FORMAT_ID],
      ['formatVersion', TOMADORA_FORMAT_VERSION],
      ['kind', graph.documentKind],
      ['colorSpace', graph.documentColorSpace],
      ...meta,
      ['root', new JSONObject(rootEntries)]
    ])
  )
  writer.writeSidecars()
  for (const [hash, bytes] of writer.sink.blobs) {
    writer.files.set(joinPath(BLOBS_DIR, `${hash}.bin`), bytes)
  }
  return [...writer.files]
    .toSorted(([a], [b]) => compareKeys(a, b))
    .map(([path, data]) => ({ path, data }))
}

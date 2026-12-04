/**
 * Forevector: a `.tomadora` folder back into a whole graph. It reads in three passes: every JSON
 * file the folder references, followed from `document.json` (no folder listing, so a host needs
 * only a way to read a path); then the large byte fields those files name, each checked against
 * its hash; then the graph, built in one synchronous walk. Every file is checked first: a path
 * must stay inside the folder, a file must not be too large, carry git's conflict markers, or
 * break its schema.
 */
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import * as v from 'valibot'

import {
  SceneGraph,
  type NodeType,
  type PluginDataEntry,
  type Variable,
  type VariableCollection
} from '@open-pencil/scene-graph'
import { deserializeInstanceOverrideState } from '@open-pencil/scene-graph/instances/overrides'
import { createDefaultNode } from '@open-pencil/scene-graph/node-defaults'
import { variableCollectionSchema, variableSchema } from '@open-pencil/scene-graph/variables'
import { errorMessage } from '@open-pencil/std/errors'

import { ASSET_FILE_NAME, BLOB_HASH } from './assets'
import {
  ASSETS_DIR,
  BLOBS_DIR,
  DOCUMENT_FILE,
  MAX_ASSET_BYTES,
  MAX_BLOB_BYTES,
  MAX_DEPTH,
  MAX_JSON_BYTES,
  TOMADORA_FORMAT_VERSION
} from './constants'
import { TomadoraFormatError } from './errors'
import { fullSource, OVERRIDES_FIELD, SOURCE_FIELD } from './fields'
import { FOLDER_MIGRATIONS, migrateFolder, type ParsedFolder } from './migrations'
import { resolveRef, safePath } from './names'
import {
  detachedFileSchema,
  fileRefSchema,
  idRefSchema,
  layerObjectSchema,
  manifestFileSchema,
  manifestHeadSchema,
  pluginEntriesFileSchema,
  sidecarFileSchema,
  variablesFileSchema,
  type LayerObject,
  type ManifestFile
} from './schema'
import { collectBlobRefs, decodeFields, decodeValue, type BlobSource } from './values'

/** Reads a file of the folder by its path inside it; null when there is none. */
export type TomadoraFileReader = (path: string) => Promise<Uint8Array | null>

export interface TomadoraReadResult {
  graph: SceneGraph
  /** The version the folder says it was written as. */
  formatVersion: number
  /** Written by a newer Tomadora: open read-only, since this one may not hold all it says. */
  readOnly: boolean
  /** The version a migration brought it up from; null when none ran. */
  migratedFrom: number | null
}

/** Git's conflict markers, at the start of a line; a checkout may end its lines in CRLF. */
const CONFLICT_MARKER = /^(?:<{7}|>{7}|\|{7})(?: |\r?$)|^={7}\r?$/m
const LAYER_META: ReadonlySet<string> = new Set(['id', 'type', 'children', '$parent', '$sidecars'])

function invalid(message: string, path: string | null): never {
  throw new TomadoraFormatError('invalid', message, path)
}

function check<const S extends v.GenericSchema>(
  schema: S,
  value: unknown,
  path: string
): v.InferOutput<S> {
  const parsed = v.safeParse(schema, value)
  if (!parsed.success) invalid(v.summarize(parsed.issues), path)
  return parsed.output
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function readBytes(read: TomadoraFileReader, path: string, max: number): Promise<Uint8Array> {
  const bytes = await read(safePath(path))
  if (!bytes) throw new TomadoraFormatError('missing-file', 'the folder has no such file', path)
  if (bytes.byteLength > max) {
    throw new TomadoraFormatError('too-large', `larger than ${max} bytes`, path)
  }
  return bytes
}

const utf8 = new TextDecoder('utf-8', { fatal: true })

/** A JSON file of the folder, parsed, after checking its size, encoding and conflict markers. */
export function parseJSONFile(bytes: Uint8Array, path: string): unknown {
  if (bytes.byteLength > MAX_JSON_BYTES) {
    throw new TomadoraFormatError('too-large', `larger than ${MAX_JSON_BYTES} bytes`, path)
  }
  let text: string
  try {
    text = utf8.decode(bytes)
  } catch {
    return invalid('not UTF-8 text', path)
  }
  if (CONFLICT_MARKER.test(text)) {
    throw new TomadoraFormatError('conflict-markers', 'git left a merge conflict in it', path)
  }
  try {
    return JSON.parse(text)
  } catch (error) {
    return invalid(`not JSON (${errorMessage(error)})`, path)
  }
}

/** Reads and parses every JSON file the folder references, from `document.json` down. */
class FolderLoader {
  readonly files = new Map<string, unknown>()
  readonly #loading = new Map<string, Promise<void>>()

  constructor(readonly read: TomadoraFileReader) {}

  async json(path: string): Promise<unknown> {
    return parseJSONFile(await readBytes(this.read, path, MAX_JSON_BYTES), path)
  }

  /** Loads `path` once, then what it references. */
  load(path: string, layers: boolean): Promise<void> {
    let loading = this.#loading.get(path)
    if (!loading) {
      loading = (async () => {
        const value = await this.json(path)
        this.files.set(path, value)
        if (layers) await this.follow(value, path)
      })()
      this.#loading.set(path, loading)
    }
    return loading
  }

  /** The files a unit's layers reference: other units and their sidecars. */
  async follow(value: unknown, path: string): Promise<void> {
    const pending: Array<Promise<void>> = []
    const visit = (layer: unknown, depth: number) => {
      if (!isObject(layer) || depth > MAX_DEPTH) return
      const sidecars = layer.$sidecars
      if (Array.isArray(sidecars)) {
        for (const name of sidecars) {
          if (typeof name === 'string') pending.push(this.load(resolveRef(path, name), false))
        }
      }
      const children = layer.children
      if (!Array.isArray(children)) return
      for (const child of children) {
        if (!isObject(child)) continue
        if (typeof child.$file === 'string') {
          pending.push(this.load(resolveRef(path, child.$file), true))
        } else visit(child, depth + 1)
      }
    }
    visit(value, 0)
    await Promise.all(pending)
  }
}

function isVariable(value: unknown): value is Variable {
  return v.is(variableSchema, value)
}

function isCollection(value: unknown): value is VariableCollection {
  return v.is(variableCollectionSchema, value)
}

/** Sidecar fields by layer id, for the layers under one page or under the document. */
type Sidecars = ReadonlyArray<ReadonlyMap<string, Readonly<Record<string, unknown>>>>

/** A document plugin data entry kept in its own file, with its place in the root's list. */
interface PlacedEntry {
  at: number
  entry: PluginDataEntry
}

/** `entries` with each placed entry put back at its place, in the order of their places. */
function withPlacedEntries(
  entries: readonly PluginDataEntry[],
  placed: readonly PlacedEntry[]
): PluginDataEntry[] {
  const out = [...entries]
  for (const { at, entry } of placed.toSorted((a, b) => a.at - b.at)) {
    out.splice(Math.min(at, out.length), 0, entry)
  }
  return out
}

class GraphBuilder {
  readonly graph = new SceneGraph()

  constructor(
    readonly folder: ParsedFolder,
    readonly blobs: BlobSource
  ) {
    this.graph.nodes = new Map()
  }

  file(path: string): unknown {
    if (!this.folder.files.has(path)) {
      throw new TomadoraFormatError('missing-file', 'the folder has no such file', path)
    }
    return this.folder.files.get(path)
  }

  sidecarsOf(layer: LayerObject, path: string, inherited: Sidecars): Sidecars {
    if (!layer.$sidecars) return inherited
    return layer.$sidecars.map((name) => {
      const sidecar = check(sidecarFileSchema, this.file(resolveRef(path, name)), name)
      return new Map(Object.entries(sidecar))
    })
  }

  /** A layer's fields as runtime values: its own, then its sidecars'. */
  fieldsOf(layer: LayerObject, path: string, sidecars: Sidecars): Record<string, unknown> {
    const fields: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(layer)) {
      if (!LAYER_META.has(key)) fields[key] = decodeValue(item, this.blobs, path)
    }
    for (const sidecar of sidecars) {
      Object.assign(fields, decodeFields(sidecar.get(layer.id) ?? {}, this.blobs, path))
    }
    if (SOURCE_FIELD in fields) {
      fields[SOURCE_FIELD] = fullSource(layer.type as NodeType, fields[SOURCE_FIELD])
    }
    if (OVERRIDES_FIELD in fields) {
      fields[OVERRIDES_FIELD] = deserializeInstanceOverrideState(fields[OVERRIDES_FIELD])
    }
    return fields
  }

  /** The ids of a layer's children, building those written here or in a file of their own. */
  childIdsOf(
    layer: LayerObject,
    parentId: string,
    path: string,
    sidecars: Sidecars,
    depth: number
  ): string[] {
    return (layer.children ?? []).map((child) => {
      if (isObject(child) && '$file' in child) {
        const childPath = resolveRef(path, check(fileRefSchema, child, path).$file)
        return this.layer(this.file(childPath), parentId, childPath, sidecars, depth + 1)
      }
      if (isObject(child) && '$id' in child) return check(idRefSchema, child, path).$id
      return this.layer(child, parentId, path, sidecars, depth + 1)
    })
  }

  /** Builds `value`, a layer written in `path`, and what it holds; returns its id. */
  layer(
    value: unknown,
    enclosing: string | null,
    path: string,
    inherited: Sidecars,
    depth: number
  ): string {
    if (depth > MAX_DEPTH) invalid('layers nest too deep', path)
    const layer = check(layerObjectSchema, value, path)
    const { graph } = this
    if (graph.nodes.has(layer.id)) invalid(`layer ${layer.id} is written twice`, path)
    const sidecars = this.sidecarsOf(layer, path, inherited)
    const node = createDefaultNode(
      () => layer.id,
      layer.type as NodeType,
      this.fieldsOf(layer, path, sidecars)
    )
    node.id = layer.id
    node.parentId = layer.$parent === undefined ? enclosing : layer.$parent
    // Registered before its children, so a child naming it again is found.
    graph.nodes.set(node.id, node)
    if (node.type === 'INSTANCE' && node.componentId) {
      const set = graph.instanceIndex.get(node.componentId) ?? new Set<string>()
      set.add(node.id)
      graph.instanceIndex.set(node.componentId, set)
    }
    if (node.type === 'CONNECTOR') graph.connectorIds.add(node.id)
    const childIds = this.childIdsOf(layer, node.id, path, sidecars, depth)
    if (childIds.length > 0) node.childIds = childIds
    return node.id
  }

  variables(paths: readonly string[]): void {
    const { graph } = this
    graph.variables = new Map()
    graph.variableCollections = new Map()
    for (const path of paths) {
      const file = check(variablesFileSchema, this.file(path), path)
      if (file.collection) {
        const collection = decodeValue(file.collection, this.blobs, path)
        if (!isCollection(collection)) invalid('not a collection', path)
        graph.variableCollections.set(collection.id, collection)
      }
      for (const item of file.variables) {
        const variable = decodeValue(item, this.blobs, path)
        if (!isVariable(variable)) invalid('not a variable', path)
        graph.variables.set(variable.id, variable)
      }
    }
  }
}

function pluginEntries(
  folder: ParsedFolder,
  path: string | undefined,
  blobs: BlobSource
): PlacedEntry[] {
  if (path === undefined) return []
  const file = check(pluginEntriesFileSchema, folder.files.get(path), path)
  return file.entries.map(({ at, pluginId, key, value }) => {
    const decoded = decodeValue(value, blobs, path)
    if (typeof decoded !== 'string') invalid(`plugin data ${key} is not text`, path)
    return { at, entry: { pluginId, key, value: decoded } }
  })
}

/** The images by their name in the graph: the file's hash, or the name kept beside it. */
async function readAssets(
  read: TomadoraFileReader,
  manifest: ManifestFile
): Promise<Map<string, Uint8Array>> {
  const assets = manifest.assets ?? []
  const assetKeys = Object.entries(manifest.assetKeys ?? {})
  const bytesOf = new Map<string, Uint8Array>()
  const files = new Set([...assets, ...assetKeys.map(([, file]) => file)])
  await Promise.all(
    [...files].map(async (file) => {
      const path = `${ASSETS_DIR}/${file}`
      if (!ASSET_FILE_NAME.test(file)) {
        throw new TomadoraFormatError('unsafe-path', 'not an asset name', path)
      }
      bytesOf.set(file, await readBytes(read, path, MAX_ASSET_BYTES))
    })
  )
  const images = new Map<string, Uint8Array>()
  for (const file of assets) {
    const bytes = bytesOf.get(file)
    if (bytes) images.set(file.slice(0, file.indexOf('.')), bytes)
  }
  for (const [key, file] of assetKeys) {
    const bytes = bytesOf.get(file)
    if (bytes) images.set(key, bytes)
  }
  return images
}

/** The large byte fields every file names, each checked against its hash. */
async function readBlobs(
  read: TomadoraFileReader,
  folder: ParsedFolder
): Promise<Map<string, Uint8Array>> {
  const hashes = new Set<string>()
  collectBlobRefs(folder.manifest, hashes)
  for (const value of folder.files.values()) collectBlobRefs(value, hashes)
  const blobs = new Map<string, Uint8Array>()
  await Promise.all(
    [...hashes].map(async (hash) => {
      const path = `${BLOBS_DIR}/${hash}.bin`
      if (!BLOB_HASH.test(hash)) {
        throw new TomadoraFormatError('unsafe-path', 'not a blob name', path)
      }
      const bytes = await readBytes(read, path, MAX_BLOB_BYTES)
      if (bytesToHex(sha256(bytes)) !== hash) invalid('its bytes do not match its name', path)
      blobs.set(hash, bytes)
    })
  )
  return blobs
}

/** Every JSON file `manifest` reaches, parsed. */
async function loadFolder(read: TomadoraFileReader, manifest: ManifestFile) {
  const loader = new FolderLoader(read)
  await loader.follow(manifest.root, DOCUMENT_FILE)
  const plain = [manifest.comments, manifest.memory, ...(manifest.variables ?? [])]
  await Promise.all(
    plain.filter((path) => path !== undefined).map((path) => loader.load(safePath(path), false))
  )
  if (manifest.detached !== undefined) {
    const path = safePath(manifest.detached)
    await loader.load(path, false)
    const { layers } = check(detachedFileSchema, loader.files.get(path), path)
    await Promise.all(layers.map((layer) => loader.follow(layer, path)))
  }
  return loader.files
}

/** Reads a `.tomadora` folder into a whole graph, every page loaded. */
export async function decodeTomadoraFolder(read: TomadoraFileReader): Promise<TomadoraReadResult> {
  const raw = parseJSONFile(await readBytes(read, DOCUMENT_FILE, MAX_JSON_BYTES), DOCUMENT_FILE)
  const head = check(manifestHeadSchema, raw, DOCUMENT_FILE)
  const { formatVersion } = head
  const readOnly = formatVersion > TOMADORA_FORMAT_VERSION
  const files = await loadFolder(read, check(manifestFileSchema, raw, DOCUMENT_FILE))

  let folder: ParsedFolder = { manifest: { ...head }, files }
  let migratedFrom: number | null = null
  if (formatVersion < TOMADORA_FORMAT_VERSION) {
    folder = migrateFolder(folder, formatVersion, TOMADORA_FORMAT_VERSION, FOLDER_MIGRATIONS)
    migratedFrom = formatVersion
  }
  const manifest = check(manifestFileSchema, folder.manifest, DOCUMENT_FILE)

  const [blobs, images, figSchema] = await Promise.all([
    readBlobs(read, folder),
    readAssets(read, manifest),
    manifest.figSchema === undefined ? null : readBytes(read, manifest.figSchema, MAX_BLOB_BYTES)
  ])
  const builder = new GraphBuilder(folder, blobs)
  const { graph } = builder
  graph.documentKind = manifest.kind
  graph.documentColorSpace = manifest.colorSpace
  graph.figKiwiVersion = manifest.figKiwiVersion ?? null
  graph.figSchemaDeflated = figSchema ? figSchema.slice() : null
  graph.enabledLibraries = new Map(manifest.libraries)
  graph.images = images

  graph.rootId = builder.layer(manifest.root, null, DOCUMENT_FILE, [], 0)
  const placed = [
    ...pluginEntries(folder, manifest.comments, blobs),
    ...pluginEntries(folder, manifest.memory, blobs)
  ]
  const root = graph.getNode(graph.rootId)
  if (root && placed.length > 0) root.pluginData = withPlacedEntries(root.pluginData, placed)
  if (manifest.detached !== undefined) {
    const path = manifest.detached
    const rootLayer = check(layerObjectSchema, manifest.root, DOCUMENT_FILE)
    const topSidecars = builder.sidecarsOf(rootLayer, DOCUMENT_FILE, [])
    for (const layer of check(detachedFileSchema, builder.file(path), path).layers) {
      builder.layer(layer, null, path, topSidecars, 1)
    }
  }
  builder.variables(manifest.variables ?? [])
  graph.clearAbsPosCache()
  return { graph, formatVersion, readOnly, migratedFrom }
}

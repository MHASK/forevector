/**
 * Forevector: the shapes of a `.tomadora` folder's files. A teammate's push is input from outside,
 * so every file is checked before anything is built from it. A layer is checked one level at a
 * time as the reader walks its children, which keeps a large page linear.
 */
import * as v from 'valibot'

import { DOCUMENT_KINDS } from '@open-pencil/scene-graph'

import { TOMADORA_FORMAT_ID } from './constants'

const versionSchema = v.pipe(v.number(), v.integer(), v.minValue(1))

/** A library the document has enabled, as `SceneGraph.enabledLibraries` holds it. */
const libraryBindingSchema = v.object({
  libraryId: v.string(),
  revisionId: v.string(),
  enabled: v.boolean()
})

/** What `document.json` holds before its version's migrations, read to find that version. */
export const manifestHeadSchema = v.looseObject({
  format: v.literal(TOMADORA_FORMAT_ID),
  formatVersion: versionSchema
})

/** `document.json`, the folder's manifest: the document's settings and every file it lists. */
export const manifestFileSchema = v.looseObject({
  $schema: v.optional(v.string()),
  format: v.literal(TOMADORA_FORMAT_ID),
  formatVersion: versionSchema,
  kind: v.picklist(DOCUMENT_KINDS),
  colorSpace: v.picklist(['srgb', 'display-p3']),
  assets: v.optional(v.array(v.string())),
  assetKeys: v.optional(v.record(v.string(), v.string())),
  comments: v.optional(v.string()),
  memory: v.optional(v.string()),
  detached: v.optional(v.string()),
  figKiwiVersion: v.optional(v.number()),
  figSchema: v.optional(v.string()),
  libraries: v.optional(v.array(v.tuple([v.string(), libraryBindingSchema]))),
  variables: v.optional(v.array(v.string())),
  root: v.unknown()
})
export type ManifestFile = v.InferOutput<typeof manifestFileSchema>

/** One layer, its fields unchecked here (they are decoded as values), its children one level. */
export const layerObjectSchema = v.looseObject({
  id: v.pipe(v.string(), v.minLength(1)),
  type: v.pipe(v.string(), v.minLength(1)),
  children: v.optional(v.array(v.unknown())),
  $parent: v.optional(v.nullable(v.string())),
  $sidecars: v.optional(v.array(v.string()))
})
export type LayerObject = v.InferOutput<typeof layerObjectSchema>

/** A child written in a file of its own. */
export const fileRefSchema = v.strictObject({ $file: v.string() })
/** A child written elsewhere: listed again, or one the document lacks. */
export const idRefSchema = v.strictObject({ $id: v.string() })

export const detachedFileSchema = v.strictObject({ layers: v.array(v.unknown()) })

const recordSchema = v.looseObject({ id: v.pipe(v.string(), v.minLength(1)) })

export const variablesFileSchema = v.strictObject({
  collection: v.nullable(recordSchema),
  variables: v.array(v.looseObject({ id: v.pipe(v.string(), v.minLength(1)) }))
})

/** Document plugin data split out of `document.json`, each with its place in the list. */
export const pluginEntriesFileSchema = v.strictObject({
  entries: v.array(
    v.looseObject({
      at: v.pipe(v.number(), v.integer(), v.minValue(0)),
      pluginId: v.string(),
      key: v.string(),
      value: v.unknown()
    })
  )
})

/** A page's sidecar: fields by layer id. */
export const sidecarFileSchema = v.record(v.string(), v.record(v.string(), v.unknown()))

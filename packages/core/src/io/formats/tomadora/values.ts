import { sha256 } from '@noble/hashes/sha2.js'
/**
 * Forevector: a layer's or record's values as canonical JSON and back, keeping the runtime types
 * JSON lacks, each as a one-key wrapper:
 *
 * - numbers JSON cannot hold: `{ "$num": "Infinity" }`;
 * - bytes: a geometry blob's `commandsBlob` as `{ "$path": "M0 0L1 0Z" }` when that reads back
 *   byte for byte, other bytes up to 1 KiB as `{ "$bytes": base64 }`, larger ones as
 *   `{ "$blob": sha256 }` naming `blobs/<sha256>.bin`;
 * - `Map` as `{ "$map": [[key, value], …] }`, `Set` as `{ "$set": […] }`, a bigint as `{ "$big" }`;
 * - plugin data whose value is JSON that prints back the same, as `{ "$json": value }`, held as
 *   written, so a shader's settings diff field by field;
 * - an object of the document's own with a `$` key, as `{ "$obj": … }`, so it is never taken for
 *   a wrapper.
 *
 * Plain objects print with their keys in order, as `sortedEntries` orders them; `undefined`
 * fields are left out, as a missing field reads as the default (the versions engine's codec does
 * the same).
 */
import { bytesToHex } from '@noble/hashes/utils.js'
import { fromUint8Array, isValid, toUint8Array } from 'js-base64'

import { INLINE_BYTES_MAX } from './constants'
import { TomadoraFormatError } from './errors'
import { JSONObject, sortedEntries, verbatimJSON, type JSONValue } from './json'
import { blobToPathText, pathTextToBlob } from './paths'

const NUM = '$num'
const BYTES = '$bytes'
const BLOB = '$blob'
const PATH = '$path'
const BIG = '$big'
const MAP = '$map'
const SET = '$set'
const OBJ = '$obj'
const RAW_JSON = '$json'

/** The geometry field whose bytes are path commands. */
const COMMANDS_BLOB = 'commandsBlob'

/** What encoding a document collects besides its JSON: the large byte fields, by SHA-256. */
export interface ValueSink {
  readonly blobs: Map<string, Uint8Array>
}

function wrap(key: string, value: JSONValue): JSONObject {
  return new JSONObject([[key, value]])
}

function encodeBytes(bytes: Uint8Array, sink: ValueSink, key: string | undefined): JSONValue {
  if (key === COMMANDS_BLOB) {
    const text = blobToPathText(bytes)
    if (text !== null) return wrap(PATH, text)
  }
  if (bytes.byteLength <= INLINE_BYTES_MAX) return wrap(BYTES, fromUint8Array(bytes))
  const hash = bytesToHex(sha256(bytes))
  if (!sink.blobs.has(hash)) sink.blobs.set(hash, bytes.slice())
  return wrap(BLOB, hash)
}

function isPluginEntry(value: unknown): value is { pluginId: string; key: string; value: string } {
  if (typeof value !== 'object' || value === null) return false
  return (
    typeof Reflect.get(value, 'pluginId') === 'string' &&
    typeof Reflect.get(value, 'key') === 'string' &&
    typeof Reflect.get(value, 'value') === 'string'
  )
}

/** A plugin data value: the JSON it holds when that prints back exactly, else the string. */
export function encodePluginValue(value: string): JSONValue {
  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    return value
  }
  // Only objects and lists: a bare number or string reads as plainly as its text.
  if (typeof parsed !== 'object' || parsed === null) return value
  return JSON.stringify(parsed) === value ? wrap(RAW_JSON, verbatimJSON(parsed)) : value
}

/** A list of plugin data entries, each value unwrapped where it is JSON. */
export function encodePluginEntries(entries: readonly unknown[], sink: ValueSink): JSONValue[] {
  return entries.map((entry) => {
    if (!isPluginEntry(entry)) return encodeValue(entry, sink)
    const fields = sortedEntries<unknown>({ ...entry }).map(([key, item]): [string, JSONValue] => [
      key,
      key === 'value' && typeof item === 'string'
        ? encodePluginValue(item)
        : encodeValue(item, sink)
    ])
    return new JSONObject(fields)
  })
}

/** `value` as canonical JSON; `key` is the field it is under, which picks a blob's form. */
export function encodeValue(value: unknown, sink: ValueSink, key?: string): JSONValue {
  if (value === null || value === undefined) return null
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value
    case 'number':
      return Number.isFinite(value) ? value : wrap(NUM, String(value))
    case 'bigint':
      return wrap(BIG, value.toString())
    case 'object':
      break
    default:
      return null
  }
  if (value instanceof Uint8Array) return encodeBytes(value, sink, key)
  if (Array.isArray(value)) return value.map((item) => encodeValue(item, sink))
  if (value instanceof Map) {
    return wrap(
      MAP,
      [...value].map(([entryKey, item]) => [encodeValue(entryKey, sink), encodeValue(item, sink)])
    )
  }
  if (value instanceof Set)
    return wrap(
      SET,
      [...value].map((item) => encodeValue(item, sink))
    )
  return encodeRecord(value, sink)
}

/** A plain object's defined fields in canonical order, wrapped when one of its keys starts `$`. */
export function encodeRecord(record: object, sink: ValueSink): JSONValue {
  const defined: Record<string, unknown> = {}
  let dollar = false
  for (const [key, item] of Object.entries(record)) {
    if (item === undefined) continue
    defined[key] = item
    if (key.startsWith('$')) dollar = true
  }
  const entries = sortedEntries(defined).map(([key, item]): [string, JSONValue] => [
    key,
    key === 'pluginData' && Array.isArray(item)
      ? encodePluginEntries(item, sink)
      : encodeValue(item, sink, key)
  ])
  const object = new JSONObject(entries)
  return dollar ? wrap(OBJ, object) : object
}

/** Large byte fields a decoded folder holds, by SHA-256, read before decoding starts. */
export type BlobSource = ReadonlyMap<string, Uint8Array>

function invalid(message: string, path: string | null): never {
  throw new TomadoraFormatError('invalid', message, path)
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeBytes(inner: unknown, _blobs: BlobSource, path: string | null): Uint8Array {
  if (typeof inner === 'string' && (inner === '' || isValid(inner))) return toUint8Array(inner)
  return invalid('"$bytes" is not Base64', path)
}

function decodeBlob(inner: unknown, blobs: BlobSource, path: string | null): Uint8Array {
  const bytes = typeof inner === 'string' ? blobs.get(inner) : undefined
  if (!bytes)
    throw new TomadoraFormatError('missing-file', `blob ${String(inner)} is missing`, path)
  return bytes.slice()
}

function decodeMap(inner: unknown, blobs: BlobSource, path: string | null): Map<unknown, unknown> {
  if (!Array.isArray(inner)) return invalid('"$map" is not a list', path)
  return new Map(
    inner.map((entry: unknown) => {
      if (!Array.isArray(entry) || entry.length !== 2) return invalid('"$map" entry', path)
      return [decodeValue(entry[0], blobs, path), decodeValue(entry[1], blobs, path)]
    })
  )
}

type WrapperDecoder = (inner: unknown, blobs: BlobSource, path: string | null) => unknown

/** How each wrapper reads back. */
const WRAPPER_DECODERS = new Map<string, WrapperDecoder>([
  [
    NUM,
    (inner, _blobs, path) =>
      inner === 'NaN' || inner === 'Infinity' || inner === '-Infinity'
        ? Number(inner)
        : invalid(`"$num" holds ${JSON.stringify(inner)}`, path)
  ],
  [BYTES, decodeBytes],
  [BLOB, decodeBlob],
  [
    PATH,
    (inner, _blobs, path) =>
      (typeof inner === 'string' ? pathTextToBlob(inner) : null) ??
      invalid('"$path" is not path text', path)
  ],
  [
    BIG,
    (inner, _blobs, path) =>
      typeof inner === 'string' && /^-?\d+$/.test(inner)
        ? BigInt(inner)
        : invalid('"$big" is not an integer', path)
  ],
  [MAP, decodeMap],
  [
    SET,
    (inner, blobs, path) =>
      Array.isArray(inner)
        ? new Set(inner.map((item: unknown) => decodeValue(item, blobs, path)))
        : invalid('"$set" is not a list', path)
  ],
  [
    OBJ,
    (inner, blobs, path) =>
      isObject(inner) ? decodeFields(inner, blobs, path) : invalid('"$obj" is not an object', path)
  ],
  [RAW_JSON, (inner) => JSON.stringify(inner)]
])

/** Each field of `record` decoded; its own keys are never taken for wrappers. */
export function decodeFields(
  record: object,
  blobs: BlobSource,
  path: string | null
): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(record)) out[key] = decodeValue(item, blobs, path)
  return out
}

/** The runtime value `encodeValue` wrote; `path` names the file for errors. */
export function decodeValue(value: unknown, blobs: BlobSource, path: string | null): unknown {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((item: unknown) => decodeValue(item, blobs, path))
  const keys = Object.keys(value)
  const decoder = keys.length === 1 ? WRAPPER_DECODERS.get(keys[0]) : undefined
  if (decoder) return decoder(Reflect.get(value, keys[0]), blobs, path)
  return decodeFields(value, blobs, path)
}

/** Every blob hash `value` names, for reading them before decoding. */
export function collectBlobRefs(value: unknown, into: Set<string>): void {
  if (value === null || typeof value !== 'object') return
  if (Array.isArray(value)) {
    for (const item of value) collectBlobRefs(item, into)
    return
  }
  const keys = Object.keys(value)
  if (keys.length === 1 && keys[0] === RAW_JSON) return
  if (keys.length === 1 && keys[0] === BLOB) {
    const hash: unknown = Reflect.get(value, BLOB)
    if (typeof hash === 'string') into.add(hash)
    return
  }
  for (const key of keys) collectBlobRefs(Reflect.get(value, key), into)
}

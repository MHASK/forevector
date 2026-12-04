/**
 * Forevector: values as plain JSON for snapshots. Bytes become `{ $bytes: base64 }` and numbers
 * JSON cannot hold become `{ $num: 'Infinity' }`, so a snapshot survives `JSON.stringify` whole.
 */
import { fromUint8Array, toUint8Array } from 'js-base64'

import type { EncodedValue } from './types'

const BYTES = '$bytes'
const NUMBER = '$num'

export function isEncodedObject(value: EncodedValue): value is { [key: string]: EncodedValue } {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/**
 * `value` as JSON: plain objects and arrays copied, bytes and non-finite numbers wrapped, maps as
 * their entries, `undefined` fields dropped (a missing field reads as the layer's default).
 */
export function encodeValue(value: unknown): EncodedValue {
  if (value === null || value === undefined) return null
  switch (typeof value) {
    case 'string':
    case 'boolean':
      return value
    case 'number':
      return Number.isFinite(value) ? value : { [NUMBER]: String(value) }
    case 'object':
      break
    default:
      return null
  }
  if (value instanceof Uint8Array) return { [BYTES]: fromUint8Array(value) }
  if (Array.isArray(value)) return value.map(encodeValue)
  if (value instanceof Map)
    return [...value].map(([key, item]) => [encodeValue(key), encodeValue(item)])
  if (value instanceof Set) return [...value].map(encodeValue)
  const out: { [key: string]: EncodedValue } = {}
  for (const [key, item] of Object.entries(value)) {
    if (item === undefined) continue
    out[key] = encodeValue(item)
  }
  return out
}

/** The value `encodeValue` wrote, bytes and numbers unwrapped. */
export function decodeValue(value: EncodedValue): unknown {
  if (value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map(decodeValue)
  const keys = Object.keys(value)
  if (keys.length === 1) {
    const bytes = value[BYTES]
    if (typeof bytes === 'string') return toUint8Array(bytes)
    const number = value[NUMBER]
    if (typeof number === 'string') return Number(number)
  }
  const out: Record<string, unknown> = {}
  for (const key of keys) out[key] = decodeValue(value[key])
  return out
}

/** The entry of `record` under `key`, when it has one of its own. */
export function entryOf<T>(
  record: Readonly<Record<string, T>>,
  key: string | null | undefined
): T | undefined {
  return key !== null && key !== undefined && Object.hasOwn(record, key) ? record[key] : undefined
}

/** Deep equality of two encoded values, cheapest checks first. */
export function encodedEqual(a: EncodedValue | undefined, b: EncodedValue | undefined): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined || a === null || b === null) return false
  if (typeof a !== 'object' || typeof b !== 'object') return false
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false
    for (let i = 0; i < a.length; i++) if (!encodedEqual(a[i], b[i])) return false
    return true
  }
  if (Array.isArray(b) || !isEncodedObject(a) || !isEncodedObject(b)) return false
  const keys = Object.keys(a)
  if (keys.length !== Object.keys(b).length) return false
  for (const key of keys) {
    if (!Object.hasOwn(b, key) || !encodedEqual(a[key], b[key])) return false
  }
  return true
}

/** A stable text of an encoded value, keys sorted, for hashing. */
export function stableEncoding(value: EncodedValue | undefined): string {
  if (value === undefined) return ''
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableEncoding).join(',')}]`
  const keys = Object.keys(value).sort()
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableEncoding(value[key])}`).join(',')}}`
}

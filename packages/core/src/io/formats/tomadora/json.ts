/**
 * Forevector: canonical JSON, so one document always prints the same bytes and a change prints as
 * few changed lines as it can: UTF-8, LF, two-space indent, a trailing newline, one property per
 * line. Lists of numbers and small well-known shapes (`{r,g,b,a}`, `{x,y}`, matrices) and the
 * format's one-key wrappers (`{ "$path": "M0 0Z" }`) stay on one line.
 *
 * Objects keep the order their entries were given in (`JSONObject`), since a JavaScript object
 * would move keys that look like integers first.
 */

export type JSONValue = null | boolean | number | string | JSONValue[] | JSONObject

/** An object whose entries print in the order given. */
export class JSONObject {
  constructor(readonly entries: Array<[string, JSONValue]>) {}
}

/** The orders the well-known shapes print their keys in, by their keys sorted. */
const SHAPES = new Map<string, readonly string[]>(
  [
    ['r', 'g', 'b', 'a'],
    ['r', 'g', 'b'],
    ['x', 'y'],
    ['x', 'y', 'width', 'height'],
    ['width', 'height'],
    ['m00', 'm01', 'm02', 'm10', 'm11', 'm12']
  ].map((order) => [order.toSorted().join(','), order])
)

/** The order a shape's keys print in, when `keys` are exactly a well-known shape's. */
export function shapeOrder(keys: readonly string[]): readonly string[] | undefined {
  return SHAPES.get(keys.toSorted().join(','))
}

/** Code-unit order, the same on every machine and locale. */
export function compareKeys(a: string, b: string): number {
  if (a === b) return 0
  return a < b ? -1 : 1
}

/** `record`'s entries in canonical order: a well-known shape's own, else alphabetical. */
export function sortedEntries<T>(record: Readonly<Record<string, T>>): Array<[string, T]> {
  const keys = Object.keys(record)
  const order = shapeOrder(keys) ?? keys.toSorted(compareKeys)
  return order.map((key) => [key, record[key]])
}

function printNumber(value: number): string {
  if (!Number.isFinite(value)) throw new Error(`JSON cannot hold ${value}`)
  return Object.is(value, -0) ? '0' : String(value)
}

function isPrimitive(value: JSONValue): value is null | boolean | number | string {
  return value === null || typeof value !== 'object'
}

function printPrimitive(value: null | boolean | number | string): string {
  if (typeof value === 'number') return printNumber(value)
  return JSON.stringify(value)
}

function inlineObject(value: JSONObject): boolean {
  const { entries } = value
  if (entries.length === 1) {
    const [key, item] = entries[0]
    if (key.startsWith('$') && isPrimitive(item)) return true
  }
  return (
    entries.length > 0 &&
    entries.every(([, item]) => typeof item === 'number') &&
    shapeOrder(entries.map(([key]) => key)) !== undefined
  )
}

function print(value: JSONValue, indent: string): string {
  if (isPrimitive(value)) return printPrimitive(value)
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    if (value.every((item) => typeof item === 'number')) {
      return `[${value.map((item) => printNumber(item)).join(', ')}]`
    }
    const inner = `${indent}  `
    return `[\n${value.map((item) => inner + print(item, inner)).join(',\n')}\n${indent}]`
  }
  const { entries } = value
  if (entries.length === 0) return '{}'
  if (inlineObject(value)) {
    const parts = entries.map(([key, item]) => `${JSON.stringify(key)}: ${print(item, indent)}`)
    return `{ ${parts.join(', ')} }`
  }
  const inner = `${indent}  `
  const lines = entries.map(
    ([key, item]) => `${inner}${JSON.stringify(key)}: ${print(item, inner)}`
  )
  return `{\n${lines.join(',\n')}\n${indent}}`
}

/** `value` as a canonical JSON file's text, with its trailing newline. */
export function printJSON(value: JSONValue): string {
  return `${print(value, '')}\n`
}

/**
 * Parsed JSON, `JSON.parse`'s own value, as `JSONValue` keeping the order its objects were read in;
 * used to print a value held verbatim (`$json`), whose key order is the value's own.
 */
export function verbatimJSON(value: unknown): JSONValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value
  if (typeof value === 'number') return value
  if (Array.isArray(value)) return value.map(verbatimJSON)
  if (typeof value === 'object') {
    return new JSONObject(Object.entries(value).map(([key, item]) => [key, verbatimJSON(item)]))
  }
  return null
}

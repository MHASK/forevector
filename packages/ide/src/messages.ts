/**
 * The messages between the extension and the page it shows in the editor (`webview/main.ts`),
 * which frames the web app and speaks `@open-pencil/embed` to it. Files travel as bytes, which
 * the editor passes across without encoding them. Each side checks what it hears against these
 * schemas and ignores anything else.
 */
import * as v from 'valibot'

const idSchema = v.pipe(v.number(), v.integer(), v.minValue(1))

/** Bytes, as the editor hands a typed array or its buffer across. */
const bytesSchema = v.pipe(
  v.union([v.custom<Uint8Array>((value) => value instanceof Uint8Array), v.instance(ArrayBuffer)]),
  v.transform((bytes) => (bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)))
)

/** What the extension tells the page. */
const hostMessageSchema = v.variant('type', [
  /** Open these bytes as the document, kept through the extension. */
  v.object({ type: v.literal('open'), name: v.string(), bytes: bytesSchema }),
  /** Send the open document's file back, answered with `exported` or `export-failed`. */
  v.object({ type: v.literal('export'), id: idSchema }),
  /** The save the page asked for with this id was kept. */
  v.object({ type: v.literal('saved'), id: idSchema }),
  /** The save the page asked for with this id was not kept, and why. */
  v.object({ type: v.literal('save-failed'), id: idSchema, message: v.string() })
])

/** What the page tells the extension. */
const viewMessageSchema = v.variant('type', [
  /** The app answers; the extension sends the document. Said again when the app starts again. */
  v.object({ type: v.literal('connected') }),
  /** The document opened, or failed to, with the app's reason. */
  v.object({ type: v.literal('opened') }),
  v.object({ type: v.literal('open-failed'), message: v.string() }),
  /** The document's edits are, or are no longer, unsaved in the app. */
  v.object({ type: v.literal('edited'), edited: v.boolean() }),
  /** The app saved the document, from its menu, a key, or autosave: keep these bytes. */
  v.object({ type: v.literal('save'), id: idSchema, bytes: bytesSchema }),
  /** The file the extension asked for with `export`, or why there is none. */
  v.object({ type: v.literal('exported'), id: idSchema, bytes: bytesSchema }),
  v.object({ type: v.literal('export-failed'), id: idSchema, message: v.string() })
])

export type HostMessage = v.InferInput<typeof hostMessageSchema>
export type ViewMessage = v.InferInput<typeof viewMessageSchema>
export type HeardHostMessage = v.InferOutput<typeof hostMessageSchema>
export type HeardViewMessage = v.InferOutput<typeof viewMessageSchema>

/** The message, when it is one the page sends; null otherwise. */
export function readViewMessage(data: unknown): HeardViewMessage | null {
  const parsed = v.safeParse(viewMessageSchema, data)
  return parsed.success ? parsed.output : null
}

/** The message, when it is one the extension sends; null otherwise. */
export function readHostMessage(data: unknown): HeardHostMessage | null {
  const parsed = v.safeParse(hostMessageSchema, data)
  return parsed.success ? parsed.output : null
}

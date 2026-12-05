import type { SceneGraph, SceneNode } from '@onnich/scene-graph'

import { fontManager } from '#core/text/font/manager'
import { textFontFace } from '#core/text/requirements/collect'

const fontDigestCache = new Map<string, Uint8Array>()

async function computeFontDigest(data: ArrayBuffer): Promise<Uint8Array> {
  if (typeof crypto !== 'undefined') {
    const hash = await crypto.subtle.digest('SHA-1', data)
    return new Uint8Array(hash)
  }
  return new Uint8Array(20)
}

async function getFontDigest(family: string, style: string): Promise<Uint8Array | null> {
  const key = `${family}|${style}`
  const cached = fontDigestCache.get(key)
  if (cached) return cached
  const data = fontManager.loadedData(family, style)
  if (!data) return null
  const digest = await computeFontDigest(data)
  fontDigestCache.set(key, digest)
  return digest
}

/** Every `family|style` the document's text uses, read synchronously. */
function documentFontKeys(graph: SceneGraph): Set<string> {
  return nodeFontKeys(graph.getAllNodes())
}

/** Every `family|style` the text among `nodes` uses. */
function nodeFontKeys(nodes: Iterable<SceneNode>): Set<string> {
  const fontKeys = new Set<string>()
  for (const node of nodes) {
    if (node.type !== 'TEXT') continue
    fontKeys.add(`${node.fontFamily}|${textFontFace(node).style}`)
    for (const run of node.styleRuns) {
      const family = run.style.fontFamily ?? node.fontFamily
      fontKeys.add(`${family}|${textFontFace(node, run.style).style}`)
    }
  }
  return fontKeys
}

export async function buildFontDigestMap(graph: SceneGraph): Promise<Map<string, Uint8Array>> {
  const result = new Map<string, Uint8Array>()
  await addFontDigests(result, documentFontKeys(graph))
  return result
}

async function addFontDigests(
  digests: Map<string, Uint8Array>,
  keys: Iterable<string>
): Promise<void> {
  for (const key of keys) {
    const [family, style] = key.split('|')
    const digest = await getFontDigest(family, style)
    if (digest) digests.set(key, digest)
  }
}

/**
 * Digests for every font the document uses, read again after each wait: an edit made while
 * digests load can bring a new font in. Resolves only when a synchronous check finds none
 * missing, so a caller that continues without awaiting writes records that every digest covers.
 * Each round looks up only fonts it has not seen, and a font with no digest is looked up once, so
 * it ends once edits stop bringing in new fonts.
 */
export async function settleFontDigestMap(graph: SceneGraph): Promise<Map<string, Uint8Array>> {
  const digests = new Map<string, Uint8Array>()
  const looked = new Set<string>()
  for (;;) {
    const missing = [...documentFontKeys(graph)].filter((key) => !looked.has(key))
    if (missing.length === 0) return digests
    for (const key of missing) looked.add(key)
    await addFontDigests(digests, missing)
  }
}

/**
 * `known`, the digests settled for a document, with those of the fonts `nodes` use
 * added: digests for a copy of the document that differs from it only in those nodes, as the
 * document as its archive holds it does (`export/patch/fields.ts`), without walking every layer
 * of the copy again. A digest the copy does not need does no harm, as text looks its fonts up.
 */
export async function withFontDigestsOf(
  known: ReadonlyMap<string, Uint8Array>,
  nodes: Iterable<SceneNode>
): Promise<Map<string, Uint8Array>> {
  const digests = new Map(known)
  await addFontDigests(
    digests,
    [...nodeFontKeys(nodes)].filter((key) => !digests.has(key))
  )
  return digests
}

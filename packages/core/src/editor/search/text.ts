import type { SceneGraph, SceneNode } from '@open-pencil/scene-graph'
import { paragraphStylesAfterEdit } from '@open-pencil/scene-graph/text'

import { getNodeEditCapability } from '#core/editor/capabilities'
import { runsAfterTyping } from '#core/text/style-runs'

/**
 * Forevector: find and replace in a text's characters, as Figma's Find and replace does: without
 * regard to case, and a replacement taking the style of the characters it replaces.
 */

/** A piece of a text: from `start` to before `end`. */
export type TextRange = readonly [start: number, end: number]

/** What a search looks for, without regard to case; empty or blank text finds nothing. */
export function searchNeedle(query: string): string {
  return query.trim() === '' ? '' : query.toLowerCase()
}

/** Whether `needle` (from `searchNeedle`) is in `text`, without regard to case. */
export function includesNeedle(text: string, needle: string): boolean {
  return needle !== '' && text.toLowerCase().includes(needle)
}

/**
 * Where `needle` (from `searchNeedle`) is in `text`, without regard to case, each match after the
 * last. The ranges are in `text` itself, also where lower-casing a character changes its length.
 */
export function findTextRanges(text: string, needle: string): TextRange[] {
  if (needle === '') return []
  const ranges: TextRange[] = []
  const lower = text.toLowerCase()
  if (lower.length === text.length) {
    for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, at + needle.length))
      ranges.push([at, at + needle.length])
    return ranges
  }
  // A character such as İ lower-cases to two, so the lower-cased text's places are not the text's.
  for (let start = 0; start < text.length;) {
    const end = matchEnd(text, start, needle)
    if (end === null) start++
    else {
      ranges.push([start, end])
      start = end
    }
  }
  return ranges
}

/** Where a match of `needle` starting at `start` ends in `text`, or null when none starts there. */
function matchEnd(text: string, start: number, needle: string): number | null {
  let folded = ''
  for (let end = start; end < text.length; end++) {
    folded += text[end].toLowerCase()
    if (folded === needle) return end + 1
    if (!needle.startsWith(folded)) return null
  }
  return null
}

/** How many times `needle` (from `searchNeedle`) is in `text`, without regard to case. */
export function countTextMatches(text: string, needle: string): number {
  return findTextRanges(text, needle).length
}

/** The fields a text replacement writes. */
export type TextReplacementChanges = Pick<SceneNode, 'text' | 'styleRuns' | 'textParagraphs'>

/**
 * The changes that replace every match of `query` in a text layer's characters with
 * `replacement`, or null where it has none. Each replacement takes the style of the first
 * character it replaces, and every other character keeps its own, as do the paragraphs.
 */
export function textReplacementChanges(
  node: Pick<SceneNode, 'type' | 'text' | 'styleRuns' | 'textParagraphs'>,
  query: string,
  replacement: string
): TextReplacementChanges | null {
  if (node.type !== 'TEXT') return null
  const ranges = findTextRanges(node.text, searchNeedle(query))
  if (ranges.length === 0) return null
  let text = node.text
  let styleRuns = node.styleRuns
  let textParagraphs = node.textParagraphs
  // From the last match back, so the places of those before it stay as found.
  for (const [start, end] of ranges.toReversed()) {
    textParagraphs = paragraphStylesAfterEdit(textParagraphs, text, start, end, replacement)
    styleRuns = runsAfterTyping(styleRuns, text.length, start, end, replacement.length)
    text = text.slice(0, start) + replacement + text.slice(end)
  }
  return text === node.text ? null : { text, styleRuns, textParagraphs }
}

/** The editor's actions a text replacement takes, each recorded in the history. */
export interface TextReplaceEditor {
  graph: SceneGraph
  undo: { runBatch<T>(label: string, run: () => T): T }
  updateNodeWithUndo(id: string, changes: Partial<SceneNode>, label?: string): void
}

/** What a replacement changed: the text layers, and the matches replaced across them. */
export interface TextReplaceResult {
  layers: number
  matches: number
}

/**
 * Replaces every match of `query` in the characters of the text layers among `ids` with
 * `replacement`, as one undo step labelled `label`, each keeping its styles. A layer of a library
 * that is open read-only is left as it is, as is any layer that is no longer text.
 */
export function replaceTextInLayers(
  editor: TextReplaceEditor,
  ids: readonly string[],
  query: string,
  replacement: string,
  label: string
): TextReplaceResult {
  const needle = searchNeedle(query)
  const result: TextReplaceResult = { layers: 0, matches: 0 }
  if (needle === '') return result
  editor.undo.runBatch(label, () => {
    for (const id of new Set(ids)) {
      const node = editor.graph.getNode(id)
      if (!node || !getNodeEditCapability(editor.graph, id).editable) continue
      const changes = textReplacementChanges(node, query, replacement)
      if (!changes) continue
      result.layers++
      result.matches += countTextMatches(node.text, needle)
      editor.updateNodeWithUndo(id, changes, label)
    }
  })
  return result
}

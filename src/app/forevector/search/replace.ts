import {
  replaceTextInLayers,
  type TextReplaceEditor,
  type TextReplaceResult
} from '@open-pencil/core'

import type { LayerSearchGroup } from './run'

/**
 * Forevector: replacing text found by the layers panel's search. Every page a replacement touches
 * is made ready first (its fonts and layout), so a text that grows or shrinks is measured, and the
 * whole replacement is then one undo step.
 */

export interface TextReplaceStore extends TextReplaceEditor {
  /** Loads a page's layers with their fonts and layout without showing it. */
  preparePageNodes(pageId: string): Promise<boolean>
}

/** The label of a text replacement's undo step. */
export const REPLACE_TEXT_LABEL = 'Replace text'

/**
 * Replaces `query` with `replacement` in the characters of the matches among `groups` whose ids
 * `ids` names, or of every match with `ids` left out.
 */
export async function replaceTextMatches(
  store: TextReplaceStore,
  groups: readonly LayerSearchGroup[],
  query: string,
  replacement: string,
  ids?: ReadonlySet<string>
): Promise<TextReplaceResult> {
  const targets = groups
    .map((group) => ({
      pageId: group.pageId,
      ids: group.matches
        .filter((match) => match.inText > 0 && (!ids || ids.has(match.id)))
        .map((match) => match.id)
    }))
    .filter((group) => group.ids.length > 0)
  for (const group of targets) await store.preparePageNodes(group.pageId)
  return replaceTextInLayers(
    store,
    targets.flatMap((group) => group.ids),
    query,
    replacement,
    REPLACE_TEXT_LABEL
  )
}

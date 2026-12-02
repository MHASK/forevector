/**
 * Artboards an agent names in its answer, shown as mention chips that select the artboard on the
 * canvas. Agents name an artboard by its file (`Home.dc.html`), bare or as inline code; the bare
 * ones are made inline code first, and the plugin turns inline code that is an artboard's file
 * into the mention element the chat renders.
 */
import { defineComarkPlugin, type ElementNode } from 'comark'
import { visit } from 'comark/utils'

import { isMarkdownElement } from '@open-pencil/core/text'

/** The inline component a mention renders as; the chat registers it. */
export const BOARD_MENTION = 'fv-board-mention'

const BOARD_FILE = /(`?)([\w.-]+\.dc\.html)(`?)/g

/** Makes each bare artboard file in the text inline code, which the plugin can find. */
export function codeBoards(text: string, isBoard: (name: string) => boolean): string {
  return text.replaceAll(BOARD_FILE, (whole, open: string, name: string, close: string) =>
    open || close || !isBoard(name) ? whole : `\`${name}\``
  )
}

export const boardMentionPlugin = defineComarkPlugin(
  (options?: { isBoard: (name: string) => boolean }) => ({
    name: 'fv-board-mentions',
    post(state) {
      visit(
        state.tree,
        (node) => isMarkdownElement(node) && node[0] === 'code',
        (node) => {
          const [, , ...children] = node as ElementNode
          const [text] = children
          if (children.length !== 1 || typeof text !== 'string' || !options?.isBoard(text)) {
            return undefined
          }
          const mention: ElementNode = [BOARD_MENTION, { board: text }]
          return mention
        }
      )
    }
  })
)

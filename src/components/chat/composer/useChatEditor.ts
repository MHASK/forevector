import {
  acceptCompletion,
  autocompletion,
  closeCompletion,
  completionKeymap,
  completionStatus,
  currentCompletions,
  selectedCompletion,
  selectedCompletionIndex,
  setSelectedCompletion,
  type CompletionSource
} from '@codemirror/autocomplete'
import { defaultKeymap, history, historyKeymap, insertNewline } from '@codemirror/commands'
import { EditorSelection, EditorState, Prec } from '@codemirror/state'
import { drawSelection, EditorView, keymap, placeholder, type KeyBinding } from '@codemirror/view'
import { getCurrentInstance, shallowRef, type ShallowRef } from 'vue'

import type { RecallStep } from '@/app/forevector/chat/composer/recall'
import { codeMirrorKey } from '@/components/code-editor/keys'
import { useCodeMirror } from '@/components/code-editor/useCodeMirror'
import { chatComposerTheme } from '@/theme/chat/composer'

import { isComposerCompletion, type ComposerCompletion } from './complete'
import { CHAT_COMPOSER_KEYS } from './keys'
import { composerAppContext, referenceChips } from './references'

/**
 * Forevector: the open `@` or `/` list as Aura's composer draws it (aura-shell
 * `components/ui/composer.tsx`, its suggestions): the rows CodeMirror's completion keeps, the one
 * the keys are on, and what was typed after the sigil, whose letters each row marks.
 */
export interface ComposerSuggestions {
  sigil: '@' | '/'
  query: string
  options: readonly ComposerCompletion[]
  selected: number
}

/** What was typed after the `@` or `/` that opened the list, as the completion sources read it. */
function typedToken(state: EditorState): { sigil: '@' | '/'; query: string } | null {
  const before = state.sliceDoc(0, state.selection.main.head)
  const command = /^\/(\S*)$/.exec(before)
  if (command) return { sigil: '/', query: command[1] }
  const mention = /(?:^|[\s([])@([^\s@]*)$/.exec(before)
  return mention ? { sigil: '@', query: mention[1] } : null
}

function suggestionsOf(state: EditorState): ComposerSuggestions | null {
  if (completionStatus(state) !== 'active') return null
  const options = currentCompletions(state).filter(isComposerCompletion)
  const token = typedToken(state)
  if (options.length === 0 || !token) return null
  return { ...token, options, selected: selectedCompletionIndex(state) ?? 0 }
}

/** Whether the list would draw the same: CodeMirror hands out a new array on every read. */
function sameSuggestions(a: ComposerSuggestions | null, b: ComposerSuggestions | null): boolean {
  if (a === null || b === null) return a === b
  return (
    a.sigil === b.sigil &&
    a.query === b.query &&
    a.selected === b.selected &&
    a.options.length === b.options.length &&
    a.options.every((option, index) => option === b.options[index])
  )
}

interface ChatEditorOptions {
  /** The text the field opens with. */
  initial?: string
  label: () => string
  placeholder: () => string
  editable: () => boolean
  /** Attributes for the editable element, such as its test ID. */
  attributes: Record<string, string>
  completions: CompletionSource[]
  /** Enter sends, or Alt+Enter, which while the agent works waits until it has finished. */
  onSubmit: (afterWork: boolean) => void
  /** Escape, when no completion is open; leaves Escape to the window otherwise. */
  onCancel?: () => boolean
  /**
   * Up on the first line: text taken back from somewhere, such as messages waiting to be sent,
   * to put ahead of what is typed; null leaves Up to move the caret.
   */
  onTakeBack?: () => string | null
  /**
   * Forevector: Up with the caret at the very start, or Down at the very end, walks the messages
   * sent before (Aura's prompt recall); null leaves the key to move the caret.
   */
  onRecall?: (direction: 'up' | 'down', current: string) => RecallStep | null
  /** Further keys the field answers before its own, such as Aura's ⌘U and ⌘⇧⌫. */
  keys?: KeyBinding[]
  /** Every change to the message, typed or set. */
  onChange?: (text: string) => void
  /**
   * Forevector: the ID of the composer's `@` / `/` list, which the field names as the list it
   * controls and whose rows' IDs (`<id>-<index>`) it reports as the active one.
   */
  listboxId?: string
}

/**
 * The chat's message field: CodeMirror owns typing, composition, history, and completions,
 * and references in the text show as chips that edit as one unit. Enter sends unless a
 * completion is open, and Shift+Enter starts a new line. Forevector: the completion list is
 * drawn by the composer as Aura's (`suggestions`); CodeMirror's own is not shown.
 */
export function useChatEditor(
  host: Readonly<ShallowRef<HTMLDivElement | null>>,
  options: ChatEditorOptions
) {
  const text = shallowRef(options.initial ?? '')
  const suggestions = shallowRef<ComposerSuggestions | null>(null)
  const appContext = getCurrentInstance()?.appContext ?? null

  /** A bare arrow with nothing selected, whose caret sits at the field's edge it points past. */
  function recall(editor: EditorView, direction: 'up' | 'down'): boolean {
    const { main } = editor.state.selection
    if (!main.empty || !options.onRecall) return false
    const atEdge = direction === 'up' ? main.head === 0 : main.head === editor.state.doc.length
    if (!atEdge) return false
    const step = options.onRecall(direction, editor.state.doc.toString())
    if (!step) return false
    setText(step.text, step.caret)
    return true
  }

  const view = useCodeMirror(host, {
    doc: () => text.value,
    label: options.label,
    theme: chatComposerTheme,
    extensions: [
      // A drawn caret is one line tall beside a placeholder that wraps; the native one spans it.
      drawSelection(),
      history(),
      composerAppContext.of(appContext),
      referenceChips,
      autocompletion({
        override: options.completions,
        icons: false,
        activateOnTyping: true,
        aboveCursor: true
      }),
      EditorView.lineWrapping,
      EditorView.contentAttributes.of(options.attributes),
      // Forevector: the list on screen is the composer's, so the field points at it rather than
      // at CodeMirror's own, which is not shown. The first source wins, hence the precedence.
      Prec.highest(
        EditorView.contentAttributes.of((editor) => {
          const id = options.listboxId
          const index = selectedCompletionIndex(editor.state)
          if (!id || completionStatus(editor.state) !== 'active' || index === null) return null
          return { 'aria-controls': id, 'aria-activedescendant': `${id}-${index}` }
        })
      ),
      Prec.highest(
        keymap.of([
          ...(options.keys ?? []),
          {
            key: codeMirrorKey(CHAT_COMPOSER_KEYS.send),
            run: (editor) => {
              if (completionStatus(editor.state) === 'active') return acceptCompletion(editor)
              options.onSubmit(false)
              return true
            }
          },
          {
            // Aura's lists take Tab as they take Enter.
            key: 'Tab',
            run: (editor) => completionStatus(editor.state) === 'active' && acceptCompletion(editor)
          },
          {
            // Typing a completion's whole label, such as `/compact`, then a space picks it, so a
            // command typed in full becomes the same chip as one chosen from the list.
            key: 'Space',
            run: (editor) => {
              const selected = selectedCompletion(editor.state)
              if (completionStatus(editor.state) !== 'active' || !selected) return false
              const typed = editor.state.sliceDoc(0, editor.state.selection.main.head)
              return typed === selected.label && acceptCompletion(editor)
            }
          },
          {
            key: codeMirrorKey(CHAT_COMPOSER_KEYS.followUp),
            run: () => {
              options.onSubmit(true)
              return true
            }
          },
          { key: codeMirrorKey(CHAT_COMPOSER_KEYS.newline), run: insertNewline },
          {
            key: 'ArrowUp',
            run: (editor) => {
              const { head } = editor.state.selection.main
              if (completionStatus(editor.state) === 'active') return false
              if (editor.state.doc.lineAt(head).number !== 1) return false
              // Messages waiting to be sent come back first; then the ones sent before.
              const taken = options.onTakeBack?.()
              if (!taken) return recall(editor, 'up')
              const current = editor.state.doc.toString()
              setText(current.trim() ? `${taken}\n${current}` : taken)
              return true
            }
          },
          {
            key: 'ArrowDown',
            run: (editor) => completionStatus(editor.state) !== 'active' && recall(editor, 'down')
          },
          {
            key: 'Escape',
            run: (editor) => {
              if (completionStatus(editor.state) === 'active') return false
              return options.onCancel?.() ?? false
            }
          }
        ])
      ),
      keymap.of([...completionKeymap, ...historyKeymap, ...defaultKeymap]),
      EditorView.updateListener.of((update) => {
        if (update.docChanged) {
          text.value = update.state.doc.toString()
          options.onChange?.(text.value)
        }
        const next = suggestionsOf(update.state)
        if (!sameSuggestions(next, suggestions.value)) suggestions.value = next
      })
    ],
    reactive: [
      () => placeholder(options.placeholder()),
      // Read-only rather than not editable: the field stays focusable and reports itself
      // disabled, as the textarea it replaced did, until the chat is ready again.
      () => EditorState.readOnly.of(!options.editable()),
      () => EditorView.contentAttributes.of(options.editable() ? {} : { 'aria-disabled': 'true' })
    ]
  })

  /** Replaces the whole message, leaving the caret at its end, or at its start for a recall. */
  function setText(value: string, caret: 'start' | 'end' = 'end') {
    const editor = view.value
    const changed = value !== text.value
    text.value = value
    if (changed) options.onChange?.(value)
    if (!editor) return
    editor.dispatch({
      changes: { from: 0, to: editor.state.doc.length, insert: value },
      selection: EditorSelection.cursor(caret === 'start' ? 0 : value.length)
    })
  }

  /** Inserts text at the caret, such as references to the selected layers. */
  function insert(value: string) {
    const editor = view.value
    if (!editor) return
    editor.dispatch(editor.state.replaceSelection(value))
    editor.focus()
  }

  /** Focuses the field with the caret at the end of the message. */
  function focusEnd() {
    const editor = view.value
    if (!editor) return
    editor.dispatch({ selection: EditorSelection.cursor(editor.state.doc.length) })
    editor.focus()
  }

  /** Moves the list's selection to the row the pointer is on. */
  function selectSuggestion(index: number) {
    view.value?.dispatch({ effects: setSelectedCompletion(index) })
  }

  /** Picks a row of the list, as Enter does on the selected one. */
  function pickSuggestion(index: number) {
    const editor = view.value
    if (!editor) return
    editor.dispatch({ effects: setSelectedCompletion(index) })
    acceptCompletion(editor)
    editor.focus()
  }

  function dismissSuggestions() {
    const editor = view.value
    if (editor) closeCompletion(editor)
  }

  return {
    text,
    suggestions,
    setText,
    insert,
    focus: () => view.value?.focus(),
    focusEnd,
    selectSuggestion,
    pickSuggestion,
    dismissSuggestions
  }
}

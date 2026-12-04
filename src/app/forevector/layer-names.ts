import { fvMessages } from '@/app/forevector/messages'

/** A text layer's words on one line, as its layer row shows them after its name. */
export function layerTextWords(type: string, text: string | undefined): string {
  if (type !== 'TEXT') return ''
  return (text ?? '').trim().replace(/\s+/g, ' ').slice(0, 200)
}

/**
 * The name a layer row shows. A text layer still named after its words reads "Text" before them,
 * as /canvas's layers show it.
 */
export function layerShownName(name: string, words: string, autoRename: boolean | undefined) {
  if (!words) return name
  const named = autoRename || name.trim() === words
  return named ? fvMessages.design.types.TEXT : name
}

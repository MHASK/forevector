/**
 * Copy as code: the selection as the Code panel writes it, Tailwind markup, a React or Vue
 * component, or HTML with its stylesheet, copied to the clipboard. The canvas menu's Copy as and
 * the Export section's copy button both copy through here; neither writes code of its own.
 */
import type { ComponentStyling } from '@open-pencil/dom-css/export'
import type { SceneGraph } from '@open-pencil/scene-graph'

import type { AsyncCodeSource } from '@/app/code/generated'
import { copyPendingText } from '@/app/editor/clipboard/text'

export type CopyCodeFormat = 'tailwind' | 'react' | 'vue' | 'html'

/** What each format asks of the Code panel's generator, and the name the toast gives it. */
export const COPY_CODE_FORMATS: Record<
  CopyCodeFormat,
  { source: AsyncCodeSource; styling: ComponentStyling; label: string }
> = {
  tailwind: { source: 'html-css', styling: 'tailwind', label: 'Tailwind' },
  react: { source: 'react', styling: 'css', label: 'React' },
  vue: { source: 'vue', styling: 'css', label: 'Vue' },
  html: { source: 'html-css', styling: 'css', label: 'HTML' }
}

/** The code for the selection, as the Code panel generates it. */
export async function selectionCode(
  graph: SceneGraph,
  ids: string[],
  format: CopyCodeFormat
): Promise<string> {
  const { source, styling } = COPY_CODE_FORMATS[format]
  // The generator brings the DOM exporter, loaded the first time someone copies code.
  const { generatedCodeAsync } = await import('@/app/code/generated')
  const { code } = await generatedCodeAsync(source, styling, graph, ids)
  if (!code.trim()) throw new Error('Nothing to copy')
  return code
}

/** Copy the selection as code; the write starts within the click, as browsers ask. */
export async function copySelectionCode(
  graph: SceneGraph,
  ids: string[],
  format: CopyCodeFormat
): Promise<void> {
  if (ids.length === 0) return
  await copyPendingText(selectionCode(graph, ids, format), COPY_CODE_FORMATS[format].label)
}

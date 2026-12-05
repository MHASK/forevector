/**
 * Why the canvas renderer draws a frame the GPU scene would otherwise draw. The GPU
 * scene draws a page as it is, edits included as they happen; what plays (a presentation,
 * previews), a path being edited, an empty text's placeholder while it is typed in, and what it
 * does not draw yet (P3, a dot grid, a staged slide, an assistant's preview) stays with the
 * canvas renderer.
 */
import { resolveEditorProfile, stagedSlide, type Editor, type EditorState } from '@onnich/core'
import type { SkiaRenderer } from '@onnich/core/canvas'

export type ClassicReason =
  | 'presentation'
  | 'playing'
  | 'dot grid'
  | 'preview'
  | 'path edit'
  | 'text placeholder'
  | 'staged slide'
  | 'wide gamut'
  | 'transient preview'

export function classicReason(
  view: EditorState,
  editor: Pick<Editor, 'graph'>,
  renderer: SkiaRenderer
): ClassicReason | null {
  const profile = resolveEditorProfile(view)
  if (profile.presentation) return 'presentation'
  if (!profile.editChrome || profile.live) return 'playing'
  if (profile.dotGrid) return 'dot grid'
  return viewReason(view, editor, renderer)
}

function viewReason(
  view: EditorState,
  editor: Pick<Editor, 'graph'>,
  renderer: SkiaRenderer
): ClassicReason | null {
  if (view.buildPreview || view.motionPreview) return 'preview'
  if (view.nodeEditState) return 'path edit'
  if (view.editingTextId && editor.graph.getNode(view.editingTextId)?.text === '')
    return 'text placeholder'
  if (stagedSlide(editor.graph, view)) return 'staged slide'
  if (editor.graph.documentColorSpace === 'display-p3') return 'wide gamut'
  if (renderer.transientPreviews.size > 0) return 'transient preview'
  return null
}

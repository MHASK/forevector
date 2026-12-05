import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { FileSystemIconLoader } from 'unplugin-icons/loaders'

/**
 * Monochrome provider and agent logos from LobeHub, used as `<icon-ai-openai />` or
 * `~icons/ai/openai`. They draw with `currentColor` on a 24px grid, like Lucide.
 */
export function aiIconCollection() {
  const manifest = fileURLToPath(import.meta.resolve('@lobehub/icons-static-svg/package.json'))
  const icons = join(dirname(manifest), 'icons')
  // Titles would add tooltips and duplicate the accessible name of the label beside the logo.
  return FileSystemIconLoader(icons, (svg) => svg.replace(/<title>.*?<\/title>/, ''))
}

/**
 * Onnich's own glyphs, used as `<icon-fv-stage-in-progress />` or
 * `~icons/fv/stage-in-progress`: Aura's In progress and In review stage marks, which Lucide has no
 * match for (aura-shell `components/ui/workspace-preview-card.tsx`, `WorkspaceStageIcon`). They draw
 * with `currentColor` on a 16px grid, one file each in `src/assets/icons/fv`. `brand-*` names are
 * the brand masters in `assets/brand` (`<icon-fv-brand-mark />`, `<icon-fv-brand-mark-micro />`),
 * read from there so the interface and the generated icons draw the same mark.
 */
export function fvIconCollection() {
  const glyphs = FileSystemIconLoader(
    fileURLToPath(new URL('../src/assets/icons/fv', import.meta.url))
  )
  const brand = FileSystemIconLoader(fileURLToPath(new URL('../assets/brand', import.meta.url)))
  return (name: string) => (name.startsWith('brand-') ? brand(name.slice(6)) : glyphs(name))
}

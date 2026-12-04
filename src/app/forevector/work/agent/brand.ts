/**
 * Forevector: the brand guide agents follow, as the canvas writes it for coding agents
 * (`src/app/forevector/canvas/brand/guides.ts`), from the brand kit loaded now; null without one.
 */
import { brandGuide, GUIDE_END, GUIDE_START } from '@/app/forevector/canvas/brand/guides'
import { system } from '@/app/forevector/canvas/brand/system'

export function brandGuideMarkdown(): string | null {
  const kit = system.value
  if (!kit) return null
  // The markers only find the block in a file; a prompt needs the text.
  return brandGuide(kit).replace(GUIDE_START, '').replace(GUIDE_END, '').trim()
}

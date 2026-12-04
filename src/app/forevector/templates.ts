import type { Router } from 'vue-router'

import { sampleProject } from '@/app/forevector/canvas/sample'
import { openProject } from '@/app/forevector/canvas/state'
import { openCanvasTab, SHOWS_TABS } from '@/app/forevector/canvas/tabs'
import { OFFERS_CANVAS } from '@/app/forevector/kinds'
import { openWelcomeFileFromMenu } from '@/app/forevector/welcome/file'

/**
 * Forevector: the files Home offers to start from, in its Get started strip and on Resources'
 * Templates: the tour, which is the welcome file, and the sample canvas.
 */
export type StarterTemplate = 'tour' | 'sample'

/** Whether each template is offered: the tour always, the sample canvas while canvases are. */
const OFFERED: Record<StarterTemplate, boolean> = { tour: true, sample: OFFERS_CANVAS }

/** The templates offered, in the order Home shows them. */
export const OFFERED_TEMPLATES: readonly StarterTemplate[] = (['tour', 'sample'] as const).filter(
  (template) => OFFERED[template]
)

/** Opens a template: the tour in a tab, the sample canvas in a tab or on the canvas page. */
export function openTemplate(template: StarterTemplate, name: string, router: Router): void {
  if (template === 'tour') {
    openWelcomeFileFromMenu()
    return
  }
  if (SHOWS_TABS) {
    openCanvasTab(name, sampleProject)
    return
  }
  openProject(sampleProject())
  void router.push('/canvas')
}

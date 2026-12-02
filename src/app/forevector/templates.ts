import type { Router } from 'vue-router'

import { openTourFromMenu } from '@/app/demo/document'
import { sampleProject } from '@/app/forevector/canvas/sample'
import { openProject } from '@/app/forevector/canvas/state'
import { openCanvasTab, SHOWS_TABS } from '@/app/forevector/canvas/tabs'
import { OFFERS_CANVAS } from '@/app/forevector/kinds'

/**
 * Forevector: the files Home offers to start from, in its Get started strip and on Resources'
 * Templates: the tour, and the sample canvas.
 */
export type StarterTemplate = 'tour' | 'sample'

/** The templates offered: the tour, and the sample canvas while canvases are offered. */
export const OFFERED_TEMPLATES: readonly StarterTemplate[] = OFFERS_CANVAS
  ? ['tour', 'sample']
  : ['tour']

/** Opens a template: the tour in a tab, the sample canvas in a tab or on the canvas page. */
export function openTemplate(template: StarterTemplate, name: string, router: Router): void {
  if (template === 'tour') {
    openTourFromMenu()
    return
  }
  if (SHOWS_TABS) {
    openCanvasTab(name, sampleProject)
    return
  }
  openProject(sampleProject())
  void router.push('/canvas')
}

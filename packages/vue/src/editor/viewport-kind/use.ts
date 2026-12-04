import { useBreakpoints, useMediaQuery } from '@vueuse/core'
import { computed } from 'vue'

import { IS_TAURI } from '@open-pencil/core/constants'

const breakpoints = useBreakpoints({ mobile: 768 })

/**
 * Returns coarse viewport kind flags used by responsive editor UI. `isMobile` is a narrow
 * viewport, which changes the layout; `isTouch` is a finger for a pointer, which alone calls for
 * touch-sized controls, so a narrow desktop window keeps mouse-sized ones.
 * Forevector: the desktop app always keeps the desktop layout. Its interface scale zooms the page,
 * so a large scale on a small window is narrow in CSS pixels without being a phone.
 */
export function useViewportKind() {
  const isMobile = IS_TAURI ? computed(() => false) : breakpoints.smaller('mobile')
  const isDesktop = computed(() => !isMobile.value)
  const isTouch = useMediaQuery('(pointer: coarse)')

  return {
    isMobile,
    isDesktop,
    isTouch
  }
}

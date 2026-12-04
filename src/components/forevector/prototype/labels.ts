import { computed } from 'vue'

import type { OverlayPosition, PrototypeTriggerType } from '@open-pencil/scene-graph'
import { useMessages } from '@open-pencil/vue/i18n'

import type { ActionKind, AnimationKind } from '@/app/forevector/prototype/model'

/** Forevector: the Prototype tab's names for triggers, actions, animations and placements. */
export function usePrototypeLabels() {
  const t = useMessages('panels/prototype')
  const slides = useMessages('slides')

  const triggers = computed<Record<PrototypeTriggerType, string>>(() => ({
    ON_CLICK: t.value.triggerOnClick,
    ON_DRAG: t.value.triggerOnDrag,
    ON_HOVER: t.value.triggerWhileHovering,
    ON_PRESS: t.value.triggerWhilePressing,
    ON_KEY_DOWN: t.value.triggerKey,
    MOUSE_ENTER: t.value.triggerMouseEnter,
    MOUSE_LEAVE: t.value.triggerMouseLeave,
    MOUSE_DOWN: t.value.triggerMouseDown,
    MOUSE_UP: t.value.triggerMouseUp,
    AFTER_TIMEOUT: t.value.triggerAfterDelay
  }))

  const actions = computed<Record<ActionKind, string>>(() => ({
    NAVIGATE: t.value.actionNavigate,
    BACK: t.value.actionBack,
    SCROLL_TO: t.value.actionScrollTo,
    URL: t.value.actionUrl,
    OVERLAY: t.value.actionOverlay,
    SWAP: t.value.actionSwap,
    CLOSE: t.value.actionClose,
    CHANGE_TO: t.value.actionChangeTo,
    UNSUPPORTED: t.value.actionOther
  }))

  const animations = computed<Record<AnimationKind, string>>(() => ({
    INSTANT: t.value.instant,
    DISSOLVE: slides.value.kindDissolve,
    SMART_ANIMATE: slides.value.kindSmartAnimate,
    MOVE_IN: slides.value.kindMoveIn,
    MOVE_OUT: slides.value.kindMoveOut,
    PUSH: slides.value.kindPush,
    SLIDE_IN: slides.value.kindSlideIn,
    SLIDE_OUT: slides.value.kindSlideOut
  }))

  const positions = computed<Record<OverlayPosition, string>>(() => ({
    CENTER: t.value.positionCenter,
    TOP_LEFT: t.value.positionTopLeft,
    TOP_CENTER: t.value.positionTopCenter,
    TOP_RIGHT: t.value.positionTopRight,
    BOTTOM_LEFT: t.value.positionBottomLeft,
    BOTTOM_CENTER: t.value.positionBottomCenter,
    BOTTOM_RIGHT: t.value.positionBottomRight,
    MANUAL: t.value.positionManual
  }))

  return { t, slides, triggers, actions, animations, positions }
}

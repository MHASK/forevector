import { ref } from 'vue'

import type { HueChangeMode } from '@open-pencil/vue/controls/color-model'

/**
 * Forevector: what a hue change in any colour picker does to a colour the new hue cannot show,
 * chosen in the picker's options menu. It lasts for the session: the editor keeps no picker
 * preferences to store it with.
 */
export const hueChangeMode = ref<HueChangeMode>('closest')

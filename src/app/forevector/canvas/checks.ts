/**
 * The Checks view, beside File, Brand and Settings in the rail: which kind of issue it lists
 * (picked in the left pane), or all of them.
 */
import { useLocalStorage } from '@vueuse/core'

import { type Finding } from './brand/lint'

export type CheckFilter = Finding['kind'] | 'all'
export const checkFilter = useLocalStorage<CheckFilter>('forevector:checks-filter', 'all')

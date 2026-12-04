/**
 * Forevector: a fill, stroke or effect row as the measured colour row: the field, then its 24px
 * buttons straight after it with no gap (a 208px field and two buttons fill the 256 row). Rows sit
 * 8 apart, the panel's 32px pitch.
 */
export default {
  slots: {
    root: 'group grid min-h-6 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-0 gap-y-2',
    content: 'flex min-w-0 items-center gap-2',
    rail: 'flex shrink-0 items-center gap-0',
    details: 'col-span-2 min-w-0',
    remove: ''
  }
} as const

// Forevector: Trash as a list of Figma's file browser (research/figma-home.md at the Forevector
// root): 48px rows of 11px text, the kind's 16px mark first, hovered rather than boxed.
export default {
  slots: {
    root: 'flex min-w-0 flex-col',
    list: 'flex flex-col',
    row: 'flex min-h-12 items-center gap-3 rounded-[0.3125rem] py-1.5 ps-4 pe-2 hover:bg-hover',
    icon: 'size-4 shrink-0 text-primary',
    body: 'min-w-0 flex-1',
    name: 'block truncate text-2xs leading-4 font-[550] text-surface',
    metadata: 'block truncate text-2xs leading-4 text-muted',
    left: 'hidden w-[16.5rem] shrink-0 truncate text-2xs text-muted sm:inline',
    actions: 'flex shrink-0 items-center gap-1',
    skeleton: 'h-12 animate-pulse rounded-[0.3125rem] bg-panel-field/40 motion-reduce:animate-none'
  },
  variants: {
    kind: {
      design: {},
      board: { icon: 'text-board' },
      slides: { icon: 'text-slides' },
      // Forevector: canvas projects.
      canvas: {}
    }
  }
}

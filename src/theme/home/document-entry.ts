import { focusStyles } from '@open-pencil/theme'

// Forevector: entries drawn as Figma's file browser draws its files (research/figma-home.md at
// the Forevector root): a card of radius 13 with a 166px thumbnail over a 59px footer that holds
// the kind's mark beside the name and "Edited … ago", or a 48px row under the list's columns.
export default {
  slots: {
    root: 'group relative min-w-0',
    // The context menu's trigger: it fills the root, so a right-click anywhere on the entry opens it.
    surface: '',
    trigger: ['min-w-0 w-full text-start disabled:opacity-50', focusStyles.ring],
    preview: 'flex items-center justify-center overflow-hidden bg-canvas',
    image: 'size-full object-contain',
    fallback: 'size-8 text-muted/40',
    icon: 'size-4 shrink-0 text-primary',
    kind: 'size-4 shrink-0',
    body: 'min-w-0 flex-1',
    title: 'flex min-w-0 items-center gap-1.5',
    name: 'block min-w-0 truncate text-2xs leading-4 font-[550] text-surface',
    status: 'flex shrink-0 items-center gap-1 text-muted',
    metadata: 'block truncate text-2xs leading-4 text-muted',
    trailingMetadata: 'hidden shrink-0 text-2xs text-muted sm:inline',
    // Forevector: where the file is, the list's last column, as Figma's Recents shows it.
    location: 'hidden',
    // Forevector: a mark centred on the card in place of a preview, as a canvas project's.
    cover: 'size-6 text-muted',
    actions: 'flex shrink-0 items-center gap-1',
    // Forevector: the star at a card's top right, beside its menu; it stays while starred.
    star: 'absolute top-4 rounded-[0.3125rem] bg-panel text-surface opacity-0 shadow-sm transition-opacity group-hover:opacity-100 hover:bg-panel-field focus-visible:opacity-100 data-[starred=true]:opacity-100 pointer-coarse:opacity-100',
    // Over an icon button: shown on hover, focus, and while open; always on touch screens.
    menuTrigger:
      'shrink-0 opacity-0 transition-opacity group-hover:opacity-100 focus-visible:opacity-100 data-[state=open]:opacity-100 pointer-coarse:opacity-100'
  },
  variants: {
    // Forevector: a card's star sits beside its menu, or in the corner without one.
    menu: {
      true: { star: 'inset-e-11' },
      false: { star: 'inset-e-4' }
    },
    kind: {
      design: { kind: 'text-primary' },
      board: { kind: 'text-board', icon: 'text-board' },
      slides: { kind: 'text-slides', icon: 'text-slides' },
      // Forevector: canvas projects.
      canvas: { kind: 'text-primary' }
    },
    view: {
      grid: {
        surface: 'overflow-hidden rounded-[0.8125rem] border border-border bg-panel',
        trigger: 'block focus-visible:ring-inset',
        preview: 'h-[10.375rem]',
        // The footer: the kind's mark in its own column, then the name over when it changed.
        body: 'grid h-[3.6875rem] grid-cols-[1rem_minmax(0,1fr)_auto] grid-rows-[1rem_1rem] content-center gap-x-3 gap-y-0.5 border-t border-border px-4',
        title: 'contents',
        kind: 'col-start-1 row-span-2 row-start-1 self-center',
        name: 'col-start-2 row-start-1',
        status: 'col-start-3 row-start-1',
        metadata: 'col-span-2 col-start-2 row-start-2',
        trailingMetadata: 'hidden sm:hidden',
        menuTrigger:
          'absolute top-4 inset-e-4 rounded-[0.3125rem] bg-panel text-surface shadow-sm hover:bg-panel-field'
      },
      list: {
        surface: 'flex h-12 items-center rounded-[0.3125rem] hover:bg-hover',
        trigger: 'flex h-full flex-1 items-center gap-3 ps-4',
        metadata: 'sm:hidden',
        trailingMetadata: 'w-[16.5rem] truncate sm:block',
        location: 'w-[13.4375rem] shrink-0 truncate text-2xs text-muted md:block',
        menuTrigger: 'me-2'
      }
    }
  },
  defaultVariants: { view: 'grid', menu: true }
} as const

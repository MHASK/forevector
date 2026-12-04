import { focusStyles } from '@open-pencil/theme'

/**
 * A button on the strip (+, the scroll chevron, a tab's close): 24 square, radius 5, the glyph in
 * gray-2; under the pointer a 10% wash and gray-1, pressed 15%.
 */
const stripButton = [
  'grid size-6 shrink-0 cursor-default touch-manipulation place-items-center rounded-[0.3125rem] text-gray-2 transition-colors duration-100 hover:bg-tab-bar-button-hover hover:text-gray-1 active:bg-tab-bar-button-pressed motion-reduce:transition-none',
  focusStyles.ring
]

/**
 * Forevector: the desktop window's tab strip as Figma's desktop app draws it (measured in the
 * scratchpad's plans/desktop-tabs-spec.md; tokens in forevector/tab-bar.css): a flat 38 strip on
 * the window's grey with a 1px foot line, and every part ended by a full-height separator. The
 * macOS window buttons get 80 of their own; Home is its house alone, 40 wide; each file tab is its
 * icon and name, starting 64 wide and growing evenly to what its name needs (the layout and the
 * thresholds are `app/forevector/tab-strip.ts`). A name never ends in an ellipsis: it fades out
 * over its last 8, before the close button when that shows. Ink is gray-2, and gray-1 under the
 * pointer and in front; a tab under the pointer takes the ghost wash, the tab in front the panels'
 * grey (none while the window is in the background), and a file icon turns the accent on either.
 * The close button shows on the tab in front and under the pointer; an unsaved tab shows its dot
 * there instead until the pointer comes. The strip stays at 100% under the interface scale.
 */
const tabBarTheme = {
  slots: {
    root: 'flex h-9.5 min-w-0 shrink-0 items-stretch border-b border-gray-5 bg-tab-bar text-gray-2 select-none [zoom:calc(1/var(--fv-interface-scale,1))]',
    // The window buttons' room stays on their side in either reading direction.
    trafficLights:
      'shrink-0 border-gray-5 ltr:order-first ltr:border-e rtl:order-last rtl:border-s',
    // Sized by its tabs until the bar runs out of room; then it scrolls and fades the clipped side.
    scroller:
      'scrollbar-none h-full min-w-0 scroll-px-8 overflow-x-auto ltr:data-overflow-end:mask-r-from-[calc(100%-2rem)] ltr:data-overflow-start:mask-l-from-[calc(100%-2rem)] rtl:data-overflow-end:mask-l-from-[calc(100%-2rem)] rtl:data-overflow-start:mask-r-from-[calc(100%-2rem)]',
    list: 'flex h-full items-stretch',
    item: 'group/tab relative flex max-w-max shrink-0 grow basis-16 items-stretch overflow-hidden border-e border-gray-5 transition-colors duration-100 ease-in-out motion-reduce:transition-none',
    trigger: [
      'flex h-full w-full min-w-0 cursor-default touch-manipulation items-center gap-2 px-2 text-2xs leading-4 font-medium select-none motion-safe:animate-in motion-safe:duration-120 motion-safe:fade-in motion-safe:slide-in-from-bottom-6',
      focusStyles.ringInset
    ],
    // A 24 box for a 16 glyph, 4 nearer the name than the gap.
    icon: 'grid size-6 shrink-0 place-items-center overflow-hidden transition-[color,width,margin] duration-100 ease-out -me-1 motion-reduce:transition-none',
    glyph: 'size-4 shrink-0',
    // Fades over 8 ending `--tab-fade` before its end: its own padding, or the action slot's 24 too.
    label: [
      'min-w-0 max-w-50 grow overflow-hidden pe-8 whitespace-nowrap [--tab-fade:0.5rem] group-has-[:focus-visible]/tab:[--tab-fade:2rem]',
      'ltr:mask-r-from-[calc(100%-var(--tab-fade))] ltr:mask-r-to-[calc(100%-var(--tab-fade)+0.5rem)] rtl:mask-l-from-[calc(100%-var(--tab-fade))] rtl:mask-l-to-[calc(100%-var(--tab-fade)+0.5rem)]'
    ],
    // The action slot, 8 from the tab's end: the unsaved dot, or the close button over it.
    dirty:
      'pointer-events-none absolute inset-e-2 top-1/2 hidden size-6 -translate-y-1/2 place-items-center',
    dirtyDot: 'size-1.5 rounded-full bg-gray-2',
    close: [
      stripButton,
      'absolute inset-e-2 top-1/2 hidden -translate-y-1/2 group-has-[:focus-visible]/tab:grid'
    ],
    closeIcon: 'size-4.5',
    homeIcon: 'size-4 shrink-0',
    newTab: [stripButton, 'mx-1.75 self-center'],
    newIcon: 'size-4',
    scroll: [stripButton, 'mx-0.5 self-center data-start:order-first'],
    scrollIcon: 'size-3.5'
  },
  variants: {
    // Home is pinned first as its house alone, 40 wide.
    home: {
      true: { item: 'w-10 max-w-none flex-none', trigger: 'justify-center px-0' }
    },
    active: {
      true: {
        item: 'bg-chrome text-gray-1 in-data-window-blurred:bg-transparent',
        icon: 'text-accent',
        label: '[--tab-fade:2rem]'
      },
      false: {
        item: 'hover:bg-ghost-hover hover:text-gray-1',
        icon: 'group-hover/tab:text-accent'
      }
    },
    // Whether the tab offers its close button: in front, or while tabs are at least 80 wide.
    closable: {
      true: { close: 'group-hover/tab:grid', label: 'group-hover/tab:[--tab-fade:2rem]' },
      false: {}
    },
    dirty: {
      true: { dirty: 'grid group-has-[:focus-visible]/tab:hidden', label: '[--tab-fade:2rem]' },
      false: {}
    },
    // Below 100 a tab gives its icon's room to its name.
    showIcon: {
      true: {},
      false: { icon: 'w-0 -me-2' }
    }
  },
  compoundVariants: [
    { active: true, dirty: false, class: { close: 'grid' } },
    { closable: true, dirty: true, class: { dirty: 'group-hover/tab:hidden' } }
  ],
  defaultVariants: {
    active: false,
    home: false,
    closable: false,
    dirty: false,
    showIcon: true
  }
}

export default tabBarTheme

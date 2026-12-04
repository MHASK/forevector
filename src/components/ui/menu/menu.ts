import { tv } from 'tailwind-variants'

import { floatingMotion, floatingSurface } from '@/theme/overlay'

/**
 * Forevector: the measured menu. The panel is the translucent panel grey, radius 12.5, padded 4
 * above and below (forevector/chrome.css draws its surface), at 12/16. A row is 24 tall, padded
 * 3.5 20 4.5 8, its icons 14px in gray-2 and 4 from the label, its shortcut 12px in gray-3 at the
 * end; under the pointer it turns the menu blue with white text and icons. A disabled row fades
 * to half. Groups part with a 1px gray-5 line inset 24 from the start and 8 from the end, 6 above
 * and below; a group's title is 11px at weight 465 in gray-3. Check marks sit in Reka's indicator
 * span, so they keep the text colour.
 */
export const menu = tv({
  slots: {
    // Reka sets only the open menu's own variable, so one chain caps every kind of menu just short
    // of the window edge; a `MenuScrollArea` inside scrolls a taller one.
    content: [
      'z-50 flex max-h-[calc(var(--reka-menubar-content-available-height,var(--reka-dropdown-menu-content-available-height,var(--reka-context-menu-content-available-height)))-0.5rem)] min-w-32 flex-col py-1 text-xs leading-4',
      floatingSurface,
      floatingMotion
    ],
    item: 'flex min-h-6 shrink-0 cursor-default items-center gap-1 pt-[0.21875rem] pb-[0.28125rem] ps-2 pe-5 text-xs leading-4 outline-none select-none data-[disabled]:pointer-events-none data-[disabled]:opacity-50 data-[highlighted]:bg-menu-highlight data-[highlighted]:text-on-menu-highlight [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-gray-2 data-[highlighted]:[&>svg]:text-on-menu-highlight',
    separator: 'my-1.5 ms-6 me-2 h-px shrink-0 bg-gray-5',
    label:
      'flex shrink-0 items-center ps-2 pe-5 pt-1.5 pb-1 text-2xs font-caption text-gray-3 select-none',
    /** Key glyphs read left to right in either direction: ⌘N, not N⌘. */
    shortcut:
      'ps-4 text-xs text-gray-3 [direction:ltr] [unicode-bidi:isolate] in-data-[highlighted]:text-on-menu-highlight/80',
    icon: 'size-3.5 shrink-0 text-gray-2 in-data-[highlighted]:text-on-menu-highlight',
    subTrigger:
      'flex min-h-6 shrink-0 cursor-default items-center gap-1 pt-[0.21875rem] pb-[0.28125rem] ps-2 pe-2 text-xs leading-4 outline-none select-none data-[highlighted]:bg-menu-highlight data-[highlighted]:text-on-menu-highlight data-[state=open]:bg-menu-highlight data-[state=open]:text-on-menu-highlight [&>svg]:size-3.5 [&>svg]:shrink-0 [&>svg]:text-gray-2 data-[highlighted]:[&>svg]:text-on-menu-highlight data-[state=open]:[&>svg]:text-on-menu-highlight',
    // As in macOS menus: no scrollbar, a chevron strip over each end that has more.
    // No overscroll: WebKit's bounce takes the top past zero, which kept the top strip showing.
    scrollRoot: 'relative flex min-h-0 flex-col',
    scrollViewport: 'scrollbar-none min-h-0 flex-1 scroll-py-5 overflow-y-auto overscroll-none',
    scrollButton:
      'absolute inset-x-0 z-10 flex h-5 cursor-default items-center justify-center bg-popup text-gray-2 data-[edge=bottom]:bottom-0 data-[edge=top]:top-0'
  },
  variants: {
    tone: {
      default: {
        item: 'text-gray-1',
        subTrigger: 'text-gray-1'
      },
      component: {
        item: 'text-component data-[highlighted]:bg-component/20 data-[highlighted]:text-component [&>svg]:text-component data-[highlighted]:[&>svg]:text-component',
        shortcut: 'text-component/60',
        subTrigger: 'text-component'
      }
    },
    justify: {
      between: {
        item: 'justify-between gap-6'
      },
      start: {
        item: 'justify-start'
      }
    }
  },
  defaultVariants: {
    tone: 'default',
    justify: 'between'
  }
})

interface MenuUI {
  content?: string
  item?: string
  separator?: string
  label?: string
  shortcut?: string
  icon?: string
  subTrigger?: string
}

export function useMenuUI(ui?: MenuUI) {
  const cls = menu()
  return {
    content: cls.content({ class: ui?.content }),
    item: cls.item({ class: ui?.item }),
    separator: cls.separator({ class: ui?.separator }),
    label: cls.label({ class: ui?.label }),
    shortcut: cls.shortcut({ class: ui?.shortcut }),
    icon: cls.icon({ class: ui?.icon }),
    subTrigger: cls.subTrigger({ class: ui?.subTrigger }),
    scrollRoot: cls.scrollRoot(),
    scrollViewport: cls.scrollViewport(),
    scrollButton: cls.scrollButton()
  }
}

export function menuContent(options?: { class?: string }) {
  return menu().content({ class: options?.class })
}

export function menuItem(options?: {
  tone?: 'default' | 'component'
  justify?: 'between' | 'start'
  class?: string
}) {
  return menu(options).item({ class: options?.class })
}

export function menuSeparator(options?: { class?: string }) {
  return menu().separator({ class: options?.class })
}

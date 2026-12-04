import { focusStyles } from '@open-pencil/theme'

const toolbarTheme = {
  slots: {
    /** The desktop toolbar's position over the canvas. */
    dock: 'absolute z-10 flex',
    // Forevector: the toolbelt as the measured tool rail, floating where the editor docks it: the
    // panel grey with the menus' ring-and-drop shadow (`--fv-shadow-menu`) for its edge, padded 4,
    // radius 10 (the tools' 6 plus that padding). Its tools are 28 square with radius 6, gray-2 at
    // rest, the ghost wash under the pointer, and the chosen tool on the pressed tool face in gray-1
    // (lifted with the toggle shadow in the light theme, left-chrome.css); icons 16px.
    bar: 'flex min-h-0 min-w-0 items-center gap-0.5 rounded-(--fv-radius-toolbelt) bg-chrome p-1 text-gray-2 shadow-(--fv-shadow-menu) *:shrink-0',
    button: [
      'flex size-7 cursor-pointer items-center justify-center border-0 bg-transparent text-gray-2',
      focusStyles.ring
    ],
    icon: 'size-4',
    flyoutGroup: 'flex items-center gap-px',
    flyoutTrigger: [
      'flex cursor-pointer items-center justify-center border-none bg-transparent text-gray-2 data-[state=open]:bg-ghost-hover data-[state=open]:text-gray-1',
      focusStyles.ring
    ],
    flyoutTriggerIcon: 'size-2.5 stroke-[2.5]',
    flyoutContent: '',
    flyoutItem: '',
    flyoutItemIndicator: 'flex size-3.5 shrink-0 items-center justify-center',
    flyoutItemIcon: 'size-4',
    flyoutItemLabel: 'flex-1',
    navigationAction: [
      'flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full border-0 bg-control text-gray-2 shadow-(--fv-shadow-control) select-none disabled:pointer-events-none',
      focusStyles.ring
    ],
    navigationIcon: 'size-3.5',
    action: [
      'flex size-7 cursor-pointer items-center justify-center rounded-md border-none bg-transparent text-gray-2 transition-colors select-none hover:bg-ghost-hover hover:text-gray-1 active:bg-ghost-pressed active:text-gray-1',
      focusStyles.ring
    ],
    actionIcon: 'size-4'
  },
  variants: {
    /** The canvas edge the toolbar is docked to; left and right stack the tools. */
    side: {
      // Top and left keep clear of the rulers.
      top: {
        dock: 'top-3 max-w-[calc(100%-3rem)] items-center',
        bar: 'overflow-x-auto [scrollbar-width:none]',
        flyoutTrigger: 'h-7 w-3.5'
      },
      bottom: {
        dock: 'bottom-3 max-w-[calc(100%-3rem)] items-center',
        bar: 'overflow-x-auto [scrollbar-width:none]',
        flyoutTrigger: 'h-7 w-3.5'
      },
      left: {
        dock: 'inset-s-8 max-h-[calc(100%-3rem)] flex-col',
        bar: 'flex-col overflow-y-auto [scrollbar-width:none]',
        flyoutGroup: 'flex-col',
        flyoutTrigger: 'h-3 w-7'
      },
      right: {
        dock: 'inset-e-4 max-h-[calc(100%-3rem)] flex-col',
        bar: 'flex-col overflow-y-auto [scrollbar-width:none]',
        flyoutGroup: 'flex-col',
        flyoutTrigger: 'h-3 w-7'
      }
    },
    /** Where along its edge the toolbar sits, on the axis the dock's `data-orientation` names. */
    align: {
      start: { dock: 'data-[orientation=horizontal]:inset-s-8 data-[orientation=vertical]:top-8' },
      center: {
        dock: 'data-[orientation=horizontal]:left-1/2 data-[orientation=horizontal]:-translate-x-1/2 data-[orientation=vertical]:top-1/2 data-[orientation=vertical]:-translate-y-1/2'
      },
      end: { dock: 'data-[orientation=horizontal]:inset-e-4 data-[orientation=vertical]:bottom-4' }
    },
    active: {
      // The measured active tool: the pressed tool face.
      true: {
        button: 'bg-toolbar-pressed text-gray-1 shadow-(--fv-shadow-tool-pressed)'
      },
      false: {}
    },
    mobile: {
      true: {
        button: 'rounded-md select-none',
        flyoutTrigger: 'rounded-md select-none active:bg-ghost-pressed active:text-gray-1'
      },
      false: {
        button: 'rounded-md',
        flyoutTrigger: 'rounded-md hover:bg-ghost-hover hover:text-gray-1'
      }
    },
    disabled: {
      true: {
        navigationAction: 'pointer-events-none'
      },
      false: {}
    }
  },
  compoundVariants: [
    {
      active: false,
      mobile: true,
      class: {
        button: 'active:bg-ghost-pressed active:text-gray-1'
      }
    },
    {
      active: false,
      mobile: false,
      class: {
        button: 'hover:bg-ghost-hover hover:text-gray-1'
      }
    }
  ],
  defaultVariants: {
    side: 'bottom' as const,
    align: 'center' as const,
    active: false,
    mobile: false,
    disabled: false
  }
}

export type ToolbarTheme = typeof toolbarTheme
export default toolbarTheme

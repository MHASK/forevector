import { floatingSurface } from '@/theme/overlay'

/**
 * Forevector: the prototype player. The canvas fills the window; a device is a plain hairline
 * outline around its screen, no device picture: a phone's and a tablet's rounded bezel, a
 * desktop's thin frame on a stand. The bar is Aura's floating surface, 40px, centred 12 above the
 * bottom, holding the frame's name, where it is among the page's frames, and its buttons.
 */
export const prototypePlayerTheme = {
  slots: {
    root: 'fixed inset-0 z-50 overflow-hidden outline-none select-none',
    canvas: 'block size-full',
    device: 'pointer-events-none absolute box-content border border-white/25',
    stand: 'absolute top-full left-1/2 h-8 w-24 -translate-x-1/2 border border-t-0 border-white/25',
    bar: [
      floatingSurface,
      'absolute bottom-3 left-1/2 flex h-10 -translate-x-1/2 items-center gap-1 ps-3 pe-1.5 text-xs'
    ],
    name: 'max-w-60 truncate text-surface',
    counter: 'pe-2 ps-1 text-muted tabular-nums'
  },
  variants: {
    kind: {
      phone: { device: '-m-3.5 rounded-[2.25rem] p-3.5' },
      tablet: { device: '-m-4 rounded-[1.5rem] p-4' },
      desktop: { device: '-m-2 rounded-md p-2' }
    }
  }
} as const

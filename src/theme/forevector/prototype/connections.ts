/**
 * Forevector: a prototype's connections on the canvas, in the accent colour where Figma draws its
 * blue: 2px curves with a filled arrowhead, faded to 40% while other layers are selected. A
 * flow's name sits beside its first frame's top corner, outside it, so the frame's own name
 * keeps its place; in the accent with a play mark, as plain text on the canvas. The connect
 * handle is a 14px circle on the selected layer's facing side, ringed in the accent with a plus;
 * a connection's end, while its layer is selected, a 10px accent dot to drag. The frame a drag
 * would connect to is outlined in the accent.
 */
export const prototypeConnectionsTheme = {
  slots: {
    root: 'pointer-events-none absolute inset-0 overflow-hidden',
    svg: 'absolute inset-0 size-full overflow-visible',
    connection: '',
    line: 'fill-none stroke-accent [stroke-width:2]',
    head: 'fill-accent',
    target: 'fill-none stroke-accent [stroke-width:2]',
    flow: 'absolute flex -translate-x-full items-center gap-1 pe-1.5 text-2xs leading-4 font-medium whitespace-nowrap text-accent',
    flowIcon: 'size-3 shrink-0 fill-current',
    flowName: 'max-w-60 truncate',
    handle:
      'pointer-events-auto absolute flex size-3.5 -translate-x-1/2 -translate-y-1/2 cursor-crosshair items-center justify-center rounded-full border-2 border-accent bg-canvas text-accent',
    handleIcon: 'size-2.5',
    end: 'pointer-events-auto absolute size-2.5 -translate-x-1/2 -translate-y-1/2 cursor-move rounded-full bg-accent'
  },
  variants: {
    muted: {
      true: { connection: 'opacity-40' }
    }
  }
} as const

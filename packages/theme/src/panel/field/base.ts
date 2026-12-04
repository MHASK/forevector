/**
 * A field in a panel. Forevector: the measured elevated control. It has no border: a 6% wash of
 * white (`bg-control`) at 24px with radius 6, and its edge comes from a four-layer shadow (a top
 * inner highlight, a soft inner rim, a small drop and a dark halo; five in light), so it reads as
 * lifted off the panel. Hovering leaves it as it is; focus is a 2px outline in the focus blue on
 * its own edge, and its text is selected whole on focus by the field itself. Values are 12/16 in
 * gray-1 (`--fv-shadow-control`, `text-gray-1`: forevector/controls.css).
 */
export const panelFieldBase =
  'h-6 min-w-0 rounded-md border-0 bg-control text-xs text-gray-1 shadow-(--fv-shadow-control) outline-hidden focus:outline-2 focus:outline-solid focus:outline-ring focus-within:outline-2 focus-within:outline-solid focus-within:outline-ring disabled:cursor-not-allowed disabled:text-gray-4 disabled:opacity-60 data-[disabled]:text-gray-4'

export const panelFieldState = {
  idle: '',
  mixed: 'text-gray-2 placeholder:text-gray-2',
  bound: 'text-gray-1',
  invalid:
    'outline-1 -outline-offset-1 outline-solid outline-error focus:outline-error focus-within:outline-error'
} as const

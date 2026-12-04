/**
 * Forevector: who is editing inside a frame, after its name in the Layers panel: small faces in
 * their colours, lit in the canvas's bevel (set inline, with the panel-coloured ring that parts
 * two faces), showing initials, or on a rounded square for an agent the logo of the AI system it
 * is (`forevector/ai/agent-logo.ts`), or the app's agent mark for one not known, the
 * second tucked under the first, with the name on hover. No text in colour, no chip.
 */
export default {
  slots: {
    root: 'ms-1.5 flex shrink-0 items-center',
    face: 'flex size-3.5 shrink-0 items-center justify-center rounded-full text-[0.4375rem] leading-none font-semibold tracking-[0.02em] select-none not-first:-ms-1',
    mark: 'size-2.5 shrink-0'
  },
  variants: {
    agent: {
      true: { face: 'rounded-[0.25rem]' },
      false: {}
    }
  },
  defaultVariants: { agent: false }
} as const

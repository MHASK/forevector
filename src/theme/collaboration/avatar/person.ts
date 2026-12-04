/** A person's initials on their color, in the avatar stack, presence lists, and mobile HUD. */
export default {
  base: 'flex shrink-0 items-center justify-center rounded-full text-3xs font-semibold text-white',
  variants: {
    /** Forevector: `xs` is the measured top bar's face (panel-spec § 18a), 22px. */
    size: { xs: 'size-[1.375rem]', sm: 'size-6', md: 'size-7', lg: 'size-12 text-base' },
    bordered: { true: 'border-2 border-panel', false: '' },
    following: { true: 'ring-2 ring-white/40', false: '' },
    /** A collaborator's avatar, which follows them when clicked. */
    interactive: { true: 'cursor-pointer transition-all', false: '' },
    /** In the voice call, and lit while speaking. */
    voice: {
      none: '',
      listening: 'ring-2 ring-success/45',
      speaking: 'ring-2 ring-success'
    }
  },
  compoundVariants: [
    { following: true, bordered: true, class: 'border-white' } as const,
    // Forevector: the measured face is ringed by a 2px outline in the panel's colour, outside its
    // 22px, with 12px initials at weight 500.
    {
      size: 'xs',
      bordered: true,
      class: 'border-0 text-xs font-medium uppercase outline-2 outline-panel outline-solid'
    } as const
  ],
  defaultVariants: {
    size: 'sm',
    bordered: false,
    following: false,
    interactive: false,
    voice: 'none'
  } as const
}

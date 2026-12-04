/**
 * Forevector: an `AppActionRow` on a settings page drawn as Aura's settings row, since there "a
 * connected service is a settings row like any other" (`settings-services-row.css`): open, split
 * from the next by a hairline, 24px of air above and below, a 14px name at weight 450 over its 14px
 * muted line, what it leads to at the end in 14px, and no icon tile. The whole row still opens its
 * editor. Rows in a list sit flush, so their hairlines are the only thing between them.
 */
export const settingsActionRowUI = {
  root: 'gap-6 rounded-none border-0 border-b border-border bg-transparent px-0 py-6 enabled:hover:bg-transparent',
  leading: 'hidden',
  label: 'text-sm leading-normal font-[450] text-surface',
  description: 'mt-2 text-sm leading-5 text-muted',
  trailing: 'gap-2 text-sm text-muted group-hover:text-surface'
} as const

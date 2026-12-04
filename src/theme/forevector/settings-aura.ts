import type { SettingsLayoutTheme } from '@/app/forevector/settings/layout'

/**
 * Forevector: a settings page as Aura's, its values ported from `interface.css` and
 * `settings-blocks.css`:
 *
 * - `.ui-settings-page`: full width, 24px 40px 80px; at 700px and under, 24px 20px.
 * - `.ui-settings-page > h1`: 24px on 32px, weight 500, 8px under it.
 * - `.ui-settings-section`: 32px under it; its `h2` 16px at weight 500 with 4px under it, its `p`
 *   13px in the muted colour with 16px under it. The page's first section has 24px above its
 *   heading (`h1 + .ui-settings-section`), and a section after a loose row 32px above it.
 * - `.ui-settings-group`, an untitled run of rows: 32px under it.
 * - `.ui-settings-intro`, the sentence under the page title: at most 560px, 14px on 20px, muted,
 *   16px under it. A page's opening section whose name the title already says (`intro`) draws its
 *   line as this one and keeps its heading for screen readers only.
 * - `.ui-settings-row`: 24px above and below, a hairline under it; text and control 24px apart
 *   and centred, the label 14px at weight 450, the description 14px on 20px, muted, 8px under the
 *   label, the control never wider than 45%. At 700px and under the control drops under the
 *   text, 12px from it, at full width.
 *
 * Line heights Aura leaves to the inherited 1.5 are written as `leading-normal`.
 */
export default {
  slots: {
    page: [
      'w-full px-10 pt-6 pb-20 last:pb-20 max-[43.75rem]:px-5 max-[43.75rem]:pb-6 max-[43.75rem]:last:pb-6',
      // `h1 + .ui-settings-section`, whether the page's sections stand in it or in one wrapper.
      '[&>h1+[data-slot=settings-section]:not([data-intro])]:pt-6',
      '[&>h1+*>[data-slot=settings-section]:first-child:not([data-intro])]:pt-6',
      // Containers of sections lay them out as Aura's page does, one block under the next, so
      // these margins are the only spacing and meet as Aura's do.
      '[&_:has(>[data-slot=settings-section])]:block'
    ].join(' '),
    title: 'm-0 mb-2 text-2xl leading-8 font-medium text-surface',
    section: 'group/section mb-8 flex flex-col [[data-slot=settings-row]+&]:mt-8',
    sectionHeader: 'flex items-start justify-between gap-4',
    sectionText: 'min-w-0 flex-1',
    sectionTitle:
      'mb-1 text-base leading-normal font-medium text-surface group-data-[intro]/section:sr-only',
    sectionDescription:
      'mb-4 text-[0.8125rem] leading-normal text-muted group-data-[intro]/section:max-w-140 group-data-[intro]/section:text-sm group-data-[intro]/section:leading-5',
    sectionActions: 'flex shrink-0 items-center gap-2',
    // An untitled run of rows on the page keeps 32px under it; inside a section it is the
    // section's plain list of rows. Content that is not a row sits flush with the rows' text.
    group:
      'mb-8 flex flex-col [[data-slot=settings-section]_&]:mb-0 [&>*:not([data-slot=settings-row])]:px-0',
    row: 'flex items-center justify-between gap-6 border-b border-border py-6 max-[43.75rem]:flex-col max-[43.75rem]:items-start max-[43.75rem]:gap-3',
    rowText: 'block min-w-0 flex-1',
    rowLabel: 'block text-sm leading-normal font-[450] text-surface',
    rowDescription: 'mt-2 block text-sm leading-5 text-muted',
    rowControl: 'flex max-w-[45%] shrink-0 items-center gap-2 max-[43.75rem]:max-w-full',
    // A capability page keeps its title, sentence and search over its list, in the page's column.
    capabilityHeader:
      'flex shrink-0 flex-col border-b border-border px-10 pt-6 pb-4 max-[43.75rem]:px-5',
    capabilityDescription: 'mb-4 max-w-140 text-sm leading-5 text-muted',
    capabilityBody: 'flex flex-col gap-4 px-10 pt-6 pb-20 max-[43.75rem]:px-5 max-[43.75rem]:pb-6',
    // `.ui-settings-field` on Aura's `Field`: 16px above and below, the label, control and help
    // 8px apart; the label is `.ui-label` (14px on 20px at weight 450), the help or error 16px on
    // 20.8px, muted or red.
    field: 'flex flex-col gap-2 py-4',
    fieldLabel: 'inline-flex items-center gap-1.5 text-sm leading-5 font-[450] text-surface',
    fieldHint: 'text-base leading-[1.3rem] text-muted',
    fieldError: 'text-base leading-[1.3rem] text-error'
  }
} satisfies SettingsLayoutTheme

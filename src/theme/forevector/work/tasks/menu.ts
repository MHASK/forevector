/**
 * Forevector: what Aura's task menus add to the shared menu row (`src/components/ui/menu/menu.ts`):
 * - `indicated`, `indicator`, `check`, `dot`: a checkbox or radio row, its mark in a 16px box 8 in
 *   from the start and the label 30 in (`.ui-menu-indicated`, `.ui-menu-indicator`,
 *   interface.css:489-499); the check 16px at stroke 2.5 and the radio dot 8px, both in the text
 *   colour (`ui/dropdown-menu.tsx:154-219`).
 * - `current`: the check after the order or status picked, from the icon set, in the muted colour
 *   at the row's end, as Home's list menus mark theirs (`chosen` in theme/forevector/work/list.ts).
 * - `subCount`, `subChevron`: a submenu row's count of what is on and its closing chevron in
 *   the faintest text (`TasksFilterBar.tsx` `section`, `ui/dropdown-menu.tsx:86`).
 * - `ownerMenu`: the owner picker's list, as wide as a name and its handle, at most 280 and 320
 *   tall (`.ui-tasks-owner-menu`, tasks-form.css:50-57).
 */
export default {
  slots: {
    indicated: 'relative justify-start ps-7.5',
    indicator: 'absolute inset-s-2 grid size-4 place-items-center',
    check: 'size-4 stroke-[2.5] text-surface',
    dot: 'size-2 fill-current text-surface',
    current: 'ms-auto size-4 shrink-0 text-muted',
    subCount: 'ms-auto ps-4 text-xs text-muted',
    subChevron: 'ms-auto size-4 shrink-0 text-faint',
    ownerMenu:
      'max-h-80 w-max max-w-[min(17.5rem,calc(100vw-1rem))] min-w-(--reka-dropdown-menu-trigger-width)'
  }
}

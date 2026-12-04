import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Home's list, Aura's `CloudHome` (aura-shell `components/ui/cloud-home.tsx`) drawn
 * value for value from its rules in `components/ui/cloud-patterns.css`: the 40px toolbar with the
 * search, the teammates' faces, the filters and Create; the rows 44 tall over hairlines; and the
 * empty state. Aura's breakpoints are the window's (1280 and 1100); Home's list sits beside the
 * 240-wide sidebar, so they are the list's own width less that: 65rem and 53.75rem. Under 1280
 * Aura wraps the filters onto a line of their own (:1768-1780); here the toolbar stays one 40px row
 * as in the user's 24.png, Aura's filter labels cutting short first (:2087-2104), then giving way
 * to their glyphs under 52rem, and under 30rem the chevrons and Create's word too, so it fits the
 * 360 the list keeps beside the agent pane.
 */
export default {
  slots: {
    // `.ui-cloud-home` (:1613-1619), on the sidebar colour.
    root: '@container/home-list flex h-full min-h-0 min-w-0 flex-1 flex-col bg-panel text-surface',
    // `.ui-cloud-home-toolbar` (:1620-1630), one row at every width.
    toolbar: 'box-border flex h-10 min-h-10 w-full items-center gap-2 overflow-visible px-2',
    // `> label` (:1631-1640), its 15px glyph (cloud-home.tsx:183). It gives up its width before the
    // filters cut their labels short, down to 64.
    search: 'flex w-50 min-w-16 shrink-[100] items-center gap-2 px-2 text-muted',
    searchIcon: 'size-[0.9375rem] shrink-0',
    // `input` (:1641-1652).
    searchInput:
      'w-full min-w-0 border-0 bg-transparent text-sm text-surface outline-none placeholder:text-muted',
    // `.ui-cloud-home-toolbar-space` (:1653-1655).
    space: 'flex-1',
    // `.ui-cloud-presence` (:156-163), kept whole (:1656-1658), gone under 1100 (:761-763).
    presence: 'flex shrink-0 items-center ps-1 @max-[53.75rem]/home-list:hidden',
    // `.ui-cloud-avatar` (:132-144) at the toolbar's 20px (:1659-1663), 4 over the one before; the
    // online dot (:145-155).
    face: [
      'relative -ms-1 inline-grid size-5 shrink-0 cursor-pointer place-items-center rounded-full border-2 border-panel text-[0.5rem] text-member-fg',
      'data-[active=true]:after:absolute data-[active=true]:after:-inset-e-px data-[active=true]:after:-bottom-px data-[active=true]:after:size-[0.4375rem] data-[active=true]:after:rounded-full data-[active=true]:after:border-[0.09375rem] data-[active=true]:after:border-panel data-[active=true]:after:bg-member-online data-[active=true]:after:content-[""]',
      focusStyles.ring
    ],
    // `.ui-cloud-avatar > img` (:199-204).
    faceImage: 'size-full rounded-full object-cover',
    // `.ui-cloud-home-filters` (:1664-1669).
    filters: 'flex min-w-0 items-center gap-0',
    // `> button` (:1670-1676, :2087-2104): Aura's small ghost button, 6 between its parts, padded
    // 8, 14px muted, at most 192 wide; its label cut short and its 12px chevron.
    filter:
      'h-7 max-w-48 min-w-0 shrink gap-1.5 px-2 text-sm whitespace-nowrap text-muted @max-[52rem]/home-list:shrink-0',
    // Its label, gone to its glyph and the button's name under 52rem.
    filterLabel: 'truncate @max-[52rem]/home-list:sr-only',
    filterIcon: 'size-4 shrink-0',
    filterChevron: 'size-3 shrink-0 @max-[30rem]/home-list:hidden',
    // A people or project menu, 224 wide (cloud-home.tsx:211, 251).
    menuWide: 'w-56',
    // `DropdownMenuCheckboxItem` (ui/dropdown-menu.tsx:154-171; `.ui-menu-indicated`,
    // `.ui-menu-indicator`, interface.css:489-499): padded 30 at its start, the 16px check 8 in at
    // stroke 2.5.
    checkItem: 'relative ps-7.5',
    checkMark: 'absolute inset-s-2 grid size-4 place-items-center',
    checkIcon: 'size-4 text-surface [&_path]:stroke-[2.5]',
    // A single choice's ✓ (`.ui-menu-shortcut`, cloud-home.tsx:168).
    chosen: 'ms-auto size-4 shrink-0 text-muted',
    // `.ui-cloud-home-toolbar > button` (:2105-2107).
    create: 'shrink-0',
    // Create's word, gone to its + and the button's name under 30rem.
    createLabel: '@max-[30rem]/home-list:sr-only',
    // `.ui-cloud-home-scroll` (:1677-1682). Aura's rows sit on the sidebar colour; its Home in the
    // user's 24.png sets them on the page colour under the toolbar's sidebar colour, so they do here.
    scroll: 'min-h-0 flex-1 overflow-auto border-t border-border bg-canvas',
    // `.ui-cloud-home-list` (:1683-1686).
    list: 'w-full min-w-140',
    // `.ui-cloud-home-row` (:1687-1709).
    row: 'flex h-11 w-full cursor-pointer items-center gap-3 rounded-none border-0 border-b border-border bg-transparent px-4 text-start text-muted hover:bg-hover hover:text-surface focus-visible:outline-1 focus-visible:-outline-offset-1 focus-visible:outline-ring',
    // The row's 16px glyph slot (`CloudWorkspaceGlyph`, cloud-home.tsx:376-378), drawn empty as
    // 24.png draws it, so the name starts 44 in.
    glyph: 'size-4 shrink-0',
    // `.ui-cloud-home-row-title` (:1710-1718).
    rowTitle: 'min-w-0 flex-1 truncate text-sm font-[450]',
    // Forevector: Rename edits the name in place, in the name's own type, the field marked by the
    // focus ring's 1px line, as a focused row is.
    rowTitleInput:
      '-mx-1 h-7 min-w-0 flex-1 rounded-sm border-0 bg-transparent px-1 text-sm font-[450] text-surface outline-1 -outline-offset-1 outline-ring',
    // Open work, where Aura's line changes stand (`.ui-cloud-home-diff`, cloud-patterns.css:1725-1730):
    // 96 wide, at its end, the most urgent open task's stage glyph beside their count in 12px
    // tabular figures.
    openWork: 'flex w-24 shrink-0 items-center justify-end gap-1.5 text-xs tabular-nums',
    // `.ui-cloud-home-project` (:1737-1747), 120 wide under 1280 (:1781-1783).
    project:
      'flex w-40 shrink-0 items-center gap-1.5 truncate text-xs whitespace-nowrap @max-[65rem]/home-list:w-30',
    projectIcon: 'size-3.5 shrink-0',
    projectName: 'truncate',
    // `.ui-cloud-avatar.ui-cloud-avatar-static` in a row (:191-197, :1114-1121, :1748-1753): 16px,
    // 7px letters, on its member's ground.
    owner:
      'inline-flex size-4 min-w-4 shrink-0 items-center justify-center rounded-full text-[0.4375rem] text-member-fg',
    // `[data-unknown="true"]` (:207-210): the slot kept, claiming no one.
    ownerUnknown: 'size-4 min-w-4 shrink-0 rounded-full border border-dashed border-border',
    // `time` (:1754-1759).
    time: 'w-10 shrink-0 text-end text-xs',
    // A face in the teammate menu (`.ui-cloud-avatar-static`, :191-197): 20px, 8px letters.
    menuFace:
      'inline-flex size-5 shrink-0 items-center justify-center rounded-full text-[0.5rem] text-member-fg',
    // `.ui-cloud-home-empty` (:1760-1767).
    empty: 'flex flex-col items-center gap-3 p-6 text-muted',
    emptyText: 'm-0'
  },
  variants: {
    // A face's ground by its member (`AVATAR_COLORS`, cloudplace/cloudRows.ts:59-65), or none.
    color: {
      0: { face: 'bg-member-0', owner: 'bg-member-0', menuFace: 'bg-member-0' },
      1: { face: 'bg-member-1', owner: 'bg-member-1', menuFace: 'bg-member-1' },
      2: { face: 'bg-member-2', owner: 'bg-member-2', menuFace: 'bg-member-2' },
      3: { face: 'bg-member-3', owner: 'bg-member-3', menuFace: 'bg-member-3' },
      4: { face: 'bg-member-4', owner: 'bg-member-4', menuFace: 'bg-member-4' },
      5: { face: 'bg-member-5', owner: 'bg-member-5', menuFace: 'bg-member-5' },
      6: { face: 'bg-member-6', owner: 'bg-member-6', menuFace: 'bg-member-6' }
    }
  }
}

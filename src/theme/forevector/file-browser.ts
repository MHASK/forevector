import { focusStyles, panelFieldBase } from '@open-pencil/theme'

/**
 * Forevector: Home as Figma's file browser, measured from figma.com/files in the dark theme
 * (research/figma-home.md at the Forevector root). Text is Inter 11/16 with 0.055px tracking; the
 * sidebar is 240 wide, the header 48 tall, and the content keeps 32px at its sides.
 *
 * The sidebar's slots carry the side list's names (`@/theme/list/side-list`), so a part drawn for
 * that list, such as a workspace's teams and projects, takes these by swapping its theme.
 */
export default {
  slots: {
    frame: 'flex min-h-0 flex-1 bg-panel text-2xs leading-4 tracking-[0.005em] text-surface',
    main: 'relative flex min-h-0 min-w-0 flex-1 flex-col',
    // Files dragged over the main area: one outline and one line, as Figma's drop.
    drop: 'pointer-events-none absolute inset-2 flex items-center justify-center rounded-[0.8125rem] border-2 border-accent bg-panel/90',
    dropText: 'text-[0.8125rem] leading-5 font-[550]',
    scroll: 'min-h-0 flex-1 overflow-x-hidden overflow-y-auto',
    content: 'flex w-full flex-col px-4 pt-6 pb-8 md:px-8',
    phone: 'mb-4 flex flex-col gap-2',

    // The sidebar: rows on a 32px pitch, each a 224×28 item 8px in from the edges.
    // 240 wide inside its 1px divider, so the main column starts at 241 as Figma's does.
    root: 'flex h-full w-[15.0625rem] shrink-0 flex-col overflow-y-auto border-e border-border bg-panel',
    account: 'flex h-10 shrink-0 items-center gap-1 ps-2 pe-3',
    accountTrigger: [
      'flex h-8 min-w-0 cursor-pointer items-center gap-2 rounded-[0.3125rem] px-1 text-start hover:bg-hover aria-expanded:bg-hover',
      focusStyles.ring
    ],
    accountName: 'min-w-0 truncate font-[550]',
    accountChevron: 'size-3 shrink-0 text-muted',
    accountIcon:
      'flex size-6 shrink-0 items-center justify-center rounded-full bg-panel-field text-muted',
    search: 'shrink-0 px-2 pt-2',
    searchField: [
      panelFieldBase,
      'flex h-8 w-full cursor-text items-center gap-2.5 rounded-lg ps-[0.4375rem] pe-2'
    ],
    searchIcon: 'size-4 shrink-0 text-muted',
    searchInput:
      'h-full min-w-0 flex-1 bg-transparent text-2xs text-surface outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden',
    group: 'flex shrink-0 flex-col gap-1 px-2 py-2.5',
    divider: 'h-px shrink-0 bg-border',
    header: 'flex h-7 shrink-0 items-center justify-between ps-1 pe-0.5',
    title: 'text-2xs font-[550] text-surface',
    actions: 'flex items-center gap-0.5',
    items: 'flex flex-col gap-1',
    item: [
      'group flex h-7 w-full shrink-0 cursor-pointer items-center gap-2 rounded-[0.3125rem] border-none bg-transparent px-1 text-start text-2xs leading-4 text-surface hover:bg-hover data-[active=true]:bg-panel-selected-muted',
      focusStyles.ring
    ],
    // A 16px icon centred in a 24px box, so labels start 44px in, as Figma's do.
    icon: 'size-6 shrink-0 p-1',
    label: 'min-w-0 flex-1 truncate',
    strong: 'min-w-0 flex-1 truncate font-[550]',
    trailing: 'ms-auto max-w-24 shrink-0 truncate pe-1 text-2xs text-muted tabular-nums',
    attention: 'size-4 text-warning',
    // A workspace's initial, as Figma marks a team.
    initial:
      'm-1 flex size-4 shrink-0 items-center justify-center rounded-full bg-accent text-4xs font-[550] text-on-accent',
    // The team row: a 20px rounded square with the team's letter, its name, and a chevron to switch.
    team: [
      'group flex h-7 w-full shrink-0 cursor-pointer items-center gap-2 rounded-[0.3125rem] px-1 text-start text-2xs leading-4 text-surface hover:bg-hover aria-expanded:bg-hover',
      focusStyles.ring
    ],
    teamMark:
      'm-0.5 flex size-5 shrink-0 items-center justify-center rounded-[0.3125rem] bg-accent text-3xs font-[550] text-on-accent',
    teamName: 'min-w-0 truncate font-[550]',
    teamChevron: 'size-3 shrink-0 text-muted',
    // A row with an action that shows on hover, such as Drafts' new file.
    itemRow: 'group/row relative flex items-center',
    itemAction:
      'absolute inset-e-1 opacity-0 transition-opacity group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100',
    // The card under the team, as Figma's plan card: 216×58, radius 13, two lines and a chevron.
    card: [
      'mx-3 mb-2.5 flex shrink-0 cursor-pointer items-center gap-2 rounded-[0.8125rem] border border-border bg-panel py-3 ps-3 pe-2 text-start text-2xs leading-4 hover:bg-hover data-[active=true]:bg-panel-selected-muted',
      focusStyles.ring
    ],
    cardBody: 'flex min-w-0 flex-1 flex-col',
    cardTitle: 'truncate font-[550] text-surface',
    cardDetail: 'truncate text-muted',
    cardChevron: 'size-4 shrink-0 text-muted',
    // Starred, as Figma's: a 32-tall heading that folds, its caret in the sidebar's edge, then rows.
    starred: 'flex shrink-0 flex-col pt-2 pb-2.5',
    starredHead: [
      'flex h-8 w-full shrink-0 cursor-pointer items-center text-start text-2xs leading-4 font-[550] text-surface',
      focusStyles.ring
    ],
    starredCaret:
      'size-4 shrink-0 p-0.5 text-muted transition-transform data-[open=false]:-rotate-90 motion-reduce:transition-none rtl:data-[open=false]:rotate-90',
    starredItems: 'flex flex-col gap-1 px-2',
    starredEmpty: 'px-4 py-1.5 text-muted',

    // The header: the page's name, then what can be created, as pills.
    bar: 'flex h-12 shrink-0 items-center gap-4 border-b border-border ps-4 pe-4 md:pe-8',
    heading: 'min-w-0 flex-1 truncate text-[0.8125rem] leading-5 font-[550]',
    pills: 'flex min-w-0 shrink items-center gap-2 overflow-x-auto scrollbar-none',
    pill: [
      'flex h-8 shrink-0 cursor-pointer items-center gap-2 rounded-full bg-panel-field px-4 text-2xs font-[550] text-surface hover:bg-panel-field-hover aria-expanded:bg-panel-field-hover disabled:cursor-not-allowed disabled:opacity-50',
      focusStyles.ring
    ],
    pillIcon: 'size-4 shrink-0',
    pillChevron: 'size-3 shrink-0 text-muted',

    // The tabs row above the files: groupings on the start side, filters and the view on the end.
    tabs: 'mb-6 flex min-h-6 flex-wrap items-center gap-x-4 gap-y-2',
    tabList: 'flex min-w-0 flex-1 items-center gap-1',
    tab: [
      'flex h-6 shrink-0 cursor-pointer items-center rounded-[0.3125rem] px-2 text-2xs text-muted hover:text-surface data-[active=true]:bg-panel-field data-[active=true]:font-[550] data-[active=true]:text-surface',
      focusStyles.ring
    ],
    note: 'min-w-0 flex-1 truncate text-muted',
    tools: 'ms-auto flex shrink-0 items-center gap-2',
    filter:
      'h-6 w-auto gap-1 rounded-[0.3125rem] border-border bg-transparent px-2 font-[550] hover:bg-hover focus:bg-transparent focus-within:bg-transparent',
    toggle: 'gap-0 bg-transparent p-0 hover:bg-transparent',
    toggleItem:
      'size-6 min-w-6 flex-none rounded-[0.3125rem] px-0 data-[state=on]:bg-panel-field data-[state=on]:hover:bg-panel-field',
    tool: 'size-6 rounded-[0.3125rem]',
    toolNote: 'hidden max-w-60 truncate text-muted tabular-nums lg:block',
    // Figma's primary button, 24 tall: Invite on a team's page, Share on a project's.
    primary: [
      'flex h-6 shrink-0 cursor-pointer items-center rounded-[0.3125rem] bg-accent px-2 text-2xs font-[550] text-on-accent hover:bg-accent/90 disabled:cursor-not-allowed disabled:opacity-50',
      focusStyles.ring
    ],

    // Files: fluid cards 297 wide at 1679px of main, 32px apart; a list with its column names.
    grid: 'grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-8',
    // Where Figma recommends community files above Recents' tabs: the tour and the sample canvas,
    // as cards in Figma's style on the grid's columns, until dismissed.
    starter: 'mb-6',
    starterHead: 'mb-2 flex h-6 items-center justify-between',
    starterTitle: 'text-2xs leading-4 font-[550]',
    starterItems: 'grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-8',
    starterItem: [
      'flex min-w-0 cursor-pointer items-center gap-3 overflow-hidden rounded-[0.8125rem] border border-border bg-panel p-2 text-start hover:bg-hover',
      focusStyles.ring
    ],
    starterMark:
      'flex h-12 w-[5.3125rem] shrink-0 items-center justify-center rounded-[0.3125rem] bg-canvas text-muted',
    list: 'flex flex-col',
    columns: 'flex h-8 items-center gap-3 border-b border-border ps-4 text-muted',
    columnName: 'min-w-0 flex-1 truncate',
    columnModified: 'hidden w-[16.5rem] shrink-0 truncate sm:block',
    columnLocation: 'hidden w-[13.4375rem] shrink-0 truncate md:block',
    // The rows' menu button, less the gap before it.
    columnMenu: 'w-5 shrink-0',
    // Where a row's menu would be, for rows without one, so their columns line up all the same.
    rowEnd: 'w-8 shrink-0',
    // Cards grouped under a heading, as All projects lists each team's.
    sections: 'flex flex-col gap-8',
    section: 'flex flex-col gap-4',
    sectionTitle: 'truncate text-[0.8125rem] leading-5 font-[550]',
    // A member of a team: their picture, name and address, then their role.
    member: 'flex h-12 items-center gap-3 rounded-[0.3125rem] ps-4 hover:bg-hover',
    memberMark:
      'flex size-6 shrink-0 items-center justify-center rounded-full bg-panel-field text-muted',
    memberBody: 'flex min-w-0 flex-1 flex-col',
    memberName: 'truncate font-[550]',
    memberDetail: 'truncate text-muted',
    memberRole: 'hidden w-[16.5rem] shrink-0 truncate text-muted sm:block',
    skeleton:
      'h-[14.1875rem] animate-pulse rounded-[0.8125rem] border border-border bg-panel-field motion-reduce:animate-none',
    // Nothing to list: plain, centred secondary text, as Figma's.
    empty: 'px-4 py-16 text-center text-muted',
    // A page with nothing to show yet, as Figma's Resources: a rounded field, a title, one line.
    panel:
      'flex flex-col items-center justify-center gap-1 rounded-2xl bg-panel-field px-4 py-24 text-center',
    panelTitle: 'text-[0.9375rem] leading-[1.5625rem] font-[550]',
    panelText: 'max-w-md text-muted',
    // Resources' libraries: a row each, its name, how many components, and when it was published.
    resourceList: 'flex flex-col',
    resourceRow: 'flex h-12 items-center gap-3 border-b border-border ps-4',
    resourceIcon: 'size-4 shrink-0 text-component',
    resourceName: 'min-w-0 flex-1 truncate font-[550]',
    resourceDetail: 'hidden w-[13.4375rem] shrink-0 truncate text-muted sm:block'
  }
} as const

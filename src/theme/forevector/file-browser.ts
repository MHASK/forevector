import { focusStyles, panelFieldBase } from '@open-pencil/theme'

/**
 * Forevector: Home keeps the file browser's layout (a 240-wide sidebar, the places in Figma's
 * order, the page's header over its files) drawn with Aura's parts, copied value for value from
 * aura-shell `components/ui`: the sidebar is Aura's app navigation (`interface.css`
 * `.ui-sidebar*`, `app-navigation.css`), the header Aura's page header (`workspaces-page.css`
 * `.ui-workspaces-header`) with its Home toolbar's buttons (`workflow-patterns.css`
 * `.ui-home-filters`), the tabs Aura's tabs (`.ui-tabs-*`), the view switch its toggle group
 * (`.ui-toggle`), lists its Home rows (`.ui-home-row`) under a table's head (`.ui-table-head`), and
 * empty pages its empty state (`state.css`).
 *
 * The sidebar's slots carry the side list's names (`@/theme/list/side-list`), so a part drawn for
 * that list, such as a workspace's teams and projects, takes these by swapping its theme.
 */

/**
 * Aura's sidebar row (interface.css:917-950): radius 6, 32 tall, padded 6 8, 14px in the sidebar's
 * muted text with a 16px icon 8 before the label; the 5% lift under the pointer, and the chosen
 * row on it in the sidebar's text colour.
 */
const sidebarItem = [
  'group flex h-8 w-full shrink-0 cursor-pointer items-center gap-2 rounded-md border-none bg-transparent px-2 py-1.5 text-start text-sm text-sidebar-muted hover:bg-hover data-[active=true]:bg-hover data-[active=true]:text-sidebar-fg',
  focusStyles.ring
]

/**
 * Aura's account switcher (app-navigation.css:7-24): a 32-tall row, 8 between its parts, the name
 * at weight 500 taking the room, a 14px chevron after it; no fill of its own.
 */
const navAccount = 'flex h-8 w-full min-w-0 shrink-0 cursor-pointer items-center gap-2 text-start'

/** Aura's letter avatar (app-navigation.css:25-34): a 16px circle on the card colour, 11px. */
const navAvatar = 'grid size-4 shrink-0 place-items-center rounded-full bg-card text-2xs'

/**
 * Aura's button at its small size (interface.css:202-219, 270-275): 28 tall, padded 10, 6 between
 * a 16px icon and the label, radius 6 in a clear 1px edge, weight 450, the fill easing in 150ms.
 */
const smallButton = [
  'flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-2.5 font-[450] whitespace-nowrap transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none',
  focusStyles.ring
]

/**
 * Aura's Home row (workflow-patterns.css:453-474): 44 tall, padded 16, 12 between its parts, a
 * hairline under it, 14px in the muted text, the 5% lift under the pointer.
 */
const homeRow =
  'flex h-11 items-center gap-3 border-b border-border px-4 text-sm text-muted hover:bg-hover'

export default {
  slots: {
    // The page's ground (`.ui-workspaces-page`, workspaces-page.css:4-15).
    frame: 'flex min-h-0 flex-1 bg-canvas text-sm leading-5 text-surface',
    main: 'relative flex min-h-0 min-w-0 flex-1 flex-col',
    // Files dragged over the main area: one outline and one line.
    drop: 'pointer-events-none absolute inset-2 flex items-center justify-center rounded-lg border-2 border-accent bg-panel/90',
    dropText: 'text-sm leading-5 font-[550]',
    scroll: 'min-h-0 flex-1 overflow-x-hidden overflow-y-auto',
    content: 'flex w-full flex-col px-4 pt-6 pb-8 md:px-8',
    // A page that lays out and scrolls its own parts, such as the Board or Home's list.
    bare: 'flex min-h-0 min-w-0 flex-1 flex-col',
    phone: 'mb-4 flex flex-col gap-2',

    // The projects, Aura's workspace list (aura-shell `components/nav/roster/RepositoryGroup.tsx`,
    // `RosterGroupHeader.tsx:103-116`). Its heading folds every project (`.ui-roster-group-header`).
    projects: 'flex shrink-0 flex-col px-1.5 pt-2 pb-1',
    projectsCaret:
      'ms-auto size-3 shrink-0 opacity-0 group-hover/head:opacity-100 group-focus-within/head:opacity-100 data-[open=false]:-rotate-90 data-[open=false]:opacity-100 rtl:data-[open=false]:rotate-90',
    // `.ui-navigation-section > header` (patterns.css:1205-1212; visual-refinements.css:404-414):
    // 30 tall, 2 above and 4 below, padded 4, radius 6, the 5% lift under the pointer; its +
    // shows on hover or focus (:436-442).
    project: 'group/project flex flex-col',
    projectHead:
      'relative mt-0.5 mb-1 flex min-h-7.5 items-center gap-0 rounded-md px-1 text-sidebar-muted hover:bg-hover',
    // `.ui-navigation-title` (patterns.css:1213-1227; visual-refinements.css:415-425): 8 between its
    // parts, padded 6 2, 14px at weight 600 in the sidebar's muted text, 36 tall for a repository.
    projectTitle: [
      'flex min-h-9 min-w-0 flex-1 cursor-pointer items-center gap-2 border-0 bg-transparent px-0.5 py-1.5 text-start text-sm font-semibold text-sidebar-muted',
      focusStyles.ring
    ],
    // `.ui-repository-icon` (interface.css:897-916; visual-refinements.css:443-448, 533-543): the
    // project's 16px mark, its 12px chevron in its place while the title is hovered.
    projectMark: 'relative inline-grid size-4 shrink-0 place-items-center',
    projectIcon: 'size-4 group-hover/project:invisible',
    projectChevron: 'absolute inset-0 m-auto hidden size-3 group-hover/project:block',
    // Its name, cut short with an ellipsis. Aura's rule grows it, pushing the count to the end;
    // 24.png sets the count beside the name ("Quickstart 6"), as it is here.
    projectName: 'min-w-0 truncate',
    // `.ui-navigation-title small` (patterns.css:1228-1231): its count while folded, 11px mono at 70%.
    projectCount: 'font-mono text-2xs font-normal opacity-70',
    // `> header > .ui-button:last-child` (visual-refinements.css:436-442): Aura's 24px ghost icon
    // button. Aura's rule shows it on hover; its sidebar in the user's 24.png shows it on every
    // project, as it is here.
    projectAdd: 'inline-flex size-6 shrink-0',
    // `.ui-roster-row > .ui-sidebar-item .ui-sidebar-item-target` (roster.css:9-12): a row in a
    // project, 36 tall, padded 6 10 6 20.
    projectItem: [sidebarItem, 'h-9 ps-5 pe-2.5'],
    projectItemIcon: 'size-3.5 shrink-0',
    // The disclosure row, quieter than the rows it reveals (roster.css:37-41).
    projectMore: [sidebarItem, 'h-9 ps-5 pe-2.5 text-xs text-muted'],

    // The sidebar (`.ui-sidebar`, interface.css:815-825): the sidebar colour and its text, a 1px
    // line at its end. As wide as the splitter panel it fills (`FileBrowserLayout.vue`): 240 inside
    // that line at first, as the file browser's, and wider as it is dragged.
    root: 'flex h-full w-full min-w-0 flex-col overflow-y-auto border-e border-border bg-panel text-sidebar-fg',
    // The account in the sidebar's 40px top row (`.ui-sidebar-header`, interface.css:830-837).
    account: 'flex h-10 shrink-0 items-center',
    accountTrigger: [navAccount, 'px-3', focusStyles.ring],
    accountName: 'min-w-0 flex-1 truncate font-medium',
    accountChevron: 'size-3.5 shrink-0',
    accountIcon: navAvatar,
    // Aura's sidebar search (`.ui-settings-search`, interface.css:2226-2232): 8 around a 28px field
    // on the page colour, its 16px glyph in the muted text (`.ui-input-group`, interface.css:336-356).
    search: 'shrink-0 p-2',
    searchField: [
      panelFieldBase,
      'flex h-7 w-full cursor-text items-center gap-2 rounded-md bg-canvas px-3 py-1 text-sm leading-5'
    ],
    searchIcon: 'size-4 shrink-0 text-muted',
    searchInput:
      'h-full min-w-0 flex-1 bg-transparent text-sm text-surface outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden',
    // A run of rows padded 6, 2 apart (`.ui-nav-primary`, app-navigation.css:35-47; `.ui-sidebar-content`,
    // interface.css:838-843), parted by the sidebar's hairline.
    group: 'flex shrink-0 flex-col gap-0.5 p-1.5',
    divider: 'h-px shrink-0 bg-border',
    // A group's title row (`.ui-sidebar-group-header`, interface.css:851-872): 12px at weight 600 in
    // the sidebar's muted text, padded 6, an action 24 wide 4 from its end (:877-881).
    header: 'mt-0.5 mb-1 flex shrink-0 items-center gap-1 rounded-md text-sidebar-muted',
    title: 'flex min-w-0 flex-1 items-center gap-2 p-1.5 text-xs font-semibold',
    actions: 'me-1 flex items-center gap-0.5',
    items: 'flex flex-col gap-0.5',
    item: sidebarItem,
    // The top rows, Recents and Community, are padded 6 at their sides (app-navigation.css:45-47).
    primaryItem: [sidebarItem, 'px-1.5'],
    icon: 'size-4 shrink-0',
    label: 'min-w-0 flex-1 truncate',
    // An unread row's label (interface.css:958-960).
    strong: 'min-w-0 flex-1 truncate font-[550]',
    // A row's trailing count (`.ui-sidebar-item-trailing`, interface.css:964-968).
    trailing: 'ms-auto max-w-24 shrink-0 truncate text-xs text-muted tabular-nums',
    attention: 'size-4 text-warning',
    initial: navAvatar,
    // The workspace switcher, drawn as Aura's account switcher with its letter avatar; 12 from the
    // sidebar's edge, as Aura's, inside the group's 6.
    team: [navAccount, 'px-1.5', focusStyles.ring],
    teamMark: navAvatar,
    teamName: 'min-w-0 flex-1 truncate font-medium',
    teamChevron: 'size-3.5 shrink-0',
    // A row with an action that shows on hover, such as Drafts' new file: Aura's row actions
    // (`.ui-sidebar-item-actions`, interface.css:969-978), 4 from the end on the muted colour.
    itemRow: 'group/row relative flex items-center',
    itemAction:
      'absolute inset-e-1 rounded bg-panel opacity-0 group-hover/row:opacity-100 group-focus-within/row:opacity-100 pointer-coarse:opacity-100',
    // The storage line under the places, as Aura's notice at the sidebar's foot
    // (`.ui-shell-notice-stack`, shell-notice.css:1-9; `.ui-session-banner`, patterns.css:516-526):
    // 12px muted text padded 10 12 on the muted colour in a 1px line, radius 6, its lead in the text
    // colour at weight 500 (shell-notice.css:24-27).
    card: [
      'mx-2 mb-2 flex shrink-0 cursor-pointer items-center gap-2 rounded-md border border-border bg-panel px-3 py-2.5 text-start text-xs text-muted data-[active=true]:bg-hover',
      focusStyles.ring
    ],
    cardBody: 'flex min-w-0 flex-1 flex-col',
    cardTitle: 'truncate font-medium text-surface',
    cardDetail: 'truncate',
    cardChevron: 'size-4 shrink-0',
    // Starred: a group that folds (`SidebarGroup`, sidebar.tsx:117-161), its title row lifting under
    // the pointer and its 12px chevron at the row's end, shown on hover and turned while folded
    // (interface.css:885-896).
    starred: 'flex shrink-0 flex-col px-1.5 pt-2 pb-3',
    starredHead: [
      'group/head mt-0.5 mb-1 flex w-full shrink-0 cursor-pointer items-center gap-2 rounded-md p-1.5 text-start text-xs font-semibold text-sidebar-muted hover:bg-hover',
      focusStyles.ring
    ],
    starredCaret:
      'ms-auto size-3 shrink-0 opacity-0 group-hover/head:opacity-100 group-focus-within/head:opacity-100 data-[open=false]:-rotate-90 data-[open=false]:opacity-100 rtl:data-[open=false]:rotate-90',
    starredItems: 'flex flex-col gap-0.5',
    // An empty group's line (`.ui-navigation-empty`, patterns.css:1239-1243).
    starredEmpty: 'px-6 pt-1 pb-3 text-xs text-muted',
    // The status line at the sidebar's foot, kept in view while the places scroll: Aura's footer
    // (`.ui-sidebar-footer`, interface.css:844-847; `.ui-nav-footer`, app-navigation.css:59-66), 40
    // tall, padded 8 12, over a hairline in the sidebar's muted text, its 12px line in the mono face
    // Aura's footer badge takes (app-navigation.css:67-74).
    status:
      'sticky bottom-0 mt-auto flex min-h-10 shrink-0 items-center gap-2 border-t border-border bg-panel px-3 py-2 text-xs text-sidebar-muted select-none',
    statusText: 'min-w-0 truncate',
    // A new version waiting, in the line's own muted text, which takes it when chosen.
    statusUpdate: [
      'min-w-0 cursor-pointer truncate rounded-sm text-start underline-offset-2 hover:text-surface hover:underline',
      focusStyles.ring
    ],

    // The page's header (`.ui-workspaces-header`, workspaces-page.css:17-28): 40 tall on the
    // sidebar colour over a hairline, padded 12, 8 between its parts; the page's name in the 14px
    // text, then what can be created as the Home toolbar's buttons, 4 apart
    // (workflow-patterns.css:437-448).
    bar: 'flex h-10 min-h-10 shrink-0 items-center gap-2 overflow-hidden border-b border-border bg-panel px-3 whitespace-nowrap',
    heading: 'min-w-0 flex-1 truncate text-sm leading-5',
    pills: 'flex min-w-0 shrink items-center gap-1 overflow-x-auto scrollbar-none',
    // A ghost button in the toolbar's 14px muted text (interface.css:247-250, 237-241).
    pill: [smallButton, 'bg-transparent text-sm text-muted hover:bg-hover'],
    // Create, the toolbar's primary button (interface.css:226-232).
    create: [smallButton, 'bg-button-primary text-sm text-on-button-primary hover:opacity-90'],
    pillIcon: 'size-4 shrink-0',
    pillChevron: 'size-4 shrink-0',

    // The row above the files: Aura's tabs (`.ui-tabs-list`, `.ui-tabs-trigger`,
    // interface.css:2063-2089), 14px padded 6 10 with radius 6, 2 apart, muted until chosen, the
    // chosen one on the 5% lift in the text colour; filters and the view at the end.
    tabs: 'mb-6 flex min-h-8 flex-wrap items-center gap-x-4 gap-y-2',
    tabList: 'flex min-w-0 flex-1 items-center gap-0.5 text-muted',
    tab: [
      'flex shrink-0 cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm leading-5 whitespace-nowrap text-muted data-[active=true]:bg-hover data-[active=true]:text-surface',
      focusStyles.ring
    ],
    note: 'min-w-0 flex-1 truncate text-muted',
    tools: 'ms-auto flex shrink-0 items-center gap-1',
    // The kind filter as the Home toolbar's filters: a ghost button in 14px muted text.
    filter:
      'h-7 w-auto gap-1.5 rounded-md border-transparent bg-transparent px-2.5 text-sm font-[450] text-muted hover:bg-hover focus:bg-transparent focus-within:bg-transparent',
    // Grid or list as Aura's toggle group at its small size (`.ui-toggle-group`, `.ui-toggle`,
    // `.ui-toggle-sm`, interface.css:1789-1828): 28px cells padded 4 8, 4 apart, muted until on or
    // hovered, then on the 5% lift in the text colour.
    toggle: 'gap-1 overflow-visible rounded-none border-0 bg-transparent p-0 hover:bg-transparent',
    toggleItem:
      'h-7 min-w-7 flex-none rounded-md border-s-0 bg-transparent px-2 py-1 text-xs text-muted hover:bg-hover hover:text-surface data-[state=on]:bg-hover data-[state=on]:text-surface [&_svg]:size-4',
    tool: 'size-7 rounded-md',
    toolNote: 'hidden max-w-60 truncate text-muted tabular-nums lg:block',
    // Aura's primary button at its small size: Invite on a team's page, Share on a project's.
    primary: [smallButton, 'bg-button-primary text-xs text-on-button-primary hover:opacity-90'],

    // Files: the reference dashboard's grid (paper-capture/panel-spec.md § 20): columns at least
    // 256 wide sharing what is left, 24 apart both ways, each file a card
    // (theme/home/document-entry.ts) and each project a 48px folder card among them.
    grid: 'grid grid-cols-[repeat(auto-fill,minmax(min(var(--fv-size-file-card),100%),1fr))] gap-(--fv-size-file-card-gap)',
    // Starter files above Recents' tabs: the tour and the sample canvas, until dismissed. The
    // heading is a section's (`.ui-settings-section > h2`, interface.css:1595-1599: 16px at weight
    // 500, 4 above what follows); each file is Aura's preview card (`.ui-cloud-preview-card`,
    // cloud-patterns.css:615-637): a 16px mark, then the name at 13px weight 400 over an 11px line,
    // padded 12 on the muted colour in a 1px line with radius 7.
    starter: 'mb-8',
    starterHead: 'mb-1 flex min-h-7 items-center justify-between',
    starterTitle: 'text-base font-medium',
    starterItems: 'grid grid-cols-[repeat(auto-fill,minmax(min(16rem,100%),1fr))] gap-4',
    starterItem: [
      'flex min-w-0 cursor-pointer items-center gap-2.5 overflow-hidden rounded-[0.4375rem] border border-border bg-panel p-3 text-start',
      focusStyles.ring
    ],
    starterMark: 'flex shrink-0 text-muted',
    starterIcon: 'size-4',
    starterBody: 'flex min-w-0 flex-1 flex-col',
    starterName: 'truncate text-[0.8125rem] text-surface',
    starterDetail: 'mt-[0.1875rem] truncate text-2xs text-muted',
    list: 'flex flex-col',
    // The list's column names as a table's head (`.ui-table-head`, interface.css:770-776): 40
    // tall, 14px at weight 450 in the muted text, over a hairline (`.ui-table-row`, :764-766).
    columns:
      'flex h-10 items-center gap-3 border-b border-border ps-4 text-sm font-[450] text-muted',
    columnName: 'min-w-0 flex-1 truncate',
    columnModified: 'hidden w-[16.5rem] shrink-0 truncate sm:block',
    columnLocation: 'hidden w-[13.4375rem] shrink-0 truncate md:block',
    // The rows' menu button, less the gap before it.
    columnMenu: 'w-5 shrink-0',
    // Where a row's menu would be, for rows without one, so their columns line up all the same.
    rowEnd: 'w-8 shrink-0',
    // Cards grouped under a heading, as All projects lists each team's: sections 48 apart, as the
    // reference dashboard parts its groups, each titled as a settings section
    // (interface.css:1592-1599), 12 above its cards.
    sections: 'flex flex-col gap-12',
    section: 'flex flex-col gap-3',
    sectionTitle: 'truncate text-base font-medium',
    // A member of a team as a Home row: their face on the avatar colours (`--color-avatar-bg`,
    // `--color-avatar-fg`, interface.css:2290-2291), name and address, then their role in 12px.
    member: homeRow,
    memberMark: 'flex size-6 shrink-0 items-center justify-center rounded-full bg-card text-muted',
    memberBody: 'flex min-w-0 flex-1 flex-col',
    memberName: 'truncate',
    memberDetail: 'truncate text-xs',
    memberRole: 'hidden w-[16.5rem] shrink-0 truncate text-xs sm:block',
    // A file still loading: an empty card, as tall as a file's at the least column width.
    skeleton: 'h-[12.59375rem] rounded-(--fv-radius-file-card) bg-file-card',
    // Nothing to list (`.ui-home-empty`, workflow-patterns.css:391-396).
    empty: 'grid place-items-center px-6 py-20 text-muted',
    // A page with nothing to show yet: Aura's empty state at its page size (`.ui-state`,
    // state.css:5-20, 33-61), its title 16px at weight 500 in the text colour over one 14px line.
    panel: 'flex w-full flex-col items-center gap-1.5 px-5 py-10 text-center text-muted',
    panelTitle: 'text-base leading-[1.4] font-medium text-surface',
    panelText: 'max-w-[26.25rem] text-sm leading-normal',
    // Resources' libraries: a Home row each, its name, how many components, and when published.
    resourceList: 'flex flex-col',
    resourceRow: homeRow,
    resourceIcon: 'size-4 shrink-0 text-component',
    resourceName: 'min-w-0 flex-1 truncate',
    resourceDetail: 'hidden w-[13.4375rem] shrink-0 truncate text-xs sm:block'
  }
} as const

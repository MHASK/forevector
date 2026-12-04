import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: Settings as a page of its own, laid out as Aura's (`settings-layout.tsx` and
 * `interface.css`): a 256px sidebar in the sidebar colour, its 40px header holding Back at the end,
 * the account, a 28px search on the page colour with ⌘F at its end, then the pages in groups, each
 * group named in 12px over 32px rows of 14px labels, the open one in `--ui-sidebar-fg`
 * and a rarer page hanging off a rule under its entry. Beside it a 40px toolbar in the sidebar
 * colour over the open page, which runs the full width with 40px each side under a 24px title.
 */
export default {
  slots: {
    // Over the editor and its tab bar, as the dialog it replaces; dialogs it opens sit above it.
    // It fills the window as Aura's `.ui-settings-layout`, so without a dialog's edge or shadow.
    content:
      'inset-0 flex h-dvh max-h-none w-screen translate-x-0 translate-y-0 flex-row rounded-none border-0 bg-canvas text-sm text-surface shadow-none',
    overlay: 'bg-transparent',
    layout: 'flex min-h-0 w-full flex-1',

    sidebar: 'flex w-64 shrink-0 flex-col overflow-hidden border-e border-border bg-panel',
    sidebarHeader: 'flex h-10 shrink-0 items-center gap-2 px-3',
    back: 'ms-auto',
    backIcon: 'size-4',
    account: 'flex min-h-10 shrink-0 items-center gap-2 px-3 py-2 text-sm font-medium',
    accountName: 'min-w-0 truncate',

    search: 'shrink-0 p-2',
    // The field is the app's own; in the sidebar it is 28px on the page colour, as Aura's.
    searchField: 'w-full',
    searchInput:
      'h-7 bg-canvas ps-9 pe-14 text-sm [&::-webkit-search-cancel-button]:appearance-none',
    searchIcon: 'size-4',
    searchEnd: 'inset-e-3',
    // Aura's key cap (`.ui-kbd`): its own face, ink and soft edge.
    searchKey:
      'pointer-events-none flex h-5 min-w-5 items-center justify-center rounded-lg border border-kbd-border bg-kbd px-1 font-mono text-[0.625rem] leading-none tracking-[0.04em] text-on-kbd',
    searchClear: [
      'flex size-5 cursor-pointer items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-surface',
      focusStyles.ring
    ],

    nav: 'min-h-0 flex-1 gap-0 overflow-y-auto p-1.5 data-[orientation=vertical]:w-full data-[orientation=vertical]:border-e-0',
    group: 'mb-6 flex flex-col',
    groupLabel: 'mx-1.5 mt-3 mb-2 text-xs leading-normal font-normal text-muted select-none',
    // Aura's `.ui-sidebar-item` (interface.css:917): an idle page in `--ui-sidebar-muted`, the open
    // one in `--ui-sidebar-fg` at the same weight, both on `--ui-hover` when lifted.
    navItem:
      'my-1 h-8 w-full gap-3 rounded-md px-2 py-1.5 text-sm font-normal text-sidebar-muted hover:bg-hover hover:text-sidebar-muted data-[state=active]:bg-hover data-[state=active]:text-sidebar-fg',
    navIcon: 'size-4 text-current [&>svg]:size-4',
    navLabel: 'truncate',
    // An entry's sub-pages hang off a rule under it, one step in, without icons, as Aura's.
    sub: 'ms-4 mb-1 flex flex-col border-s border-border ps-1',
    subItem:
      'my-0.5 h-8 w-full rounded-md px-2 py-1.5 text-sm font-normal text-sidebar-muted hover:bg-hover hover:text-sidebar-muted data-[state=active]:bg-hover data-[state=active]:text-sidebar-fg',
    empty: 'px-2 py-3 text-[0.8125rem] text-muted',

    main: 'flex min-h-0 min-w-0 flex-1 flex-col',
    toolbar:
      'flex h-10 shrink-0 items-center justify-end gap-2 border-b border-border bg-panel px-10 py-1',
    toolbarStart: 'me-auto flex min-w-0 items-center text-[0.8125rem] text-muted',
    scroll: 'flex min-h-0 flex-1 flex-col overflow-hidden',
    column: 'flex min-h-0 w-full flex-1 flex-col',
    phone: 'shrink-0 border-b border-border p-3'
  }
} as const

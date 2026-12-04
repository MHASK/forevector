/**
 * Forevector: the page Home's Board stands on, Aura's `WorkspacesPage` and its header (aura-shell
 * `components/ui/workspaces-page.css:4-30`) value for value: the page colour under the text colour
 * at 14px, and a 40px bar on the sidebar colour over a hairline, padded 12, 8 between its parts,
 * the page's name first and its actions at the end.
 */
export default {
  slots: {
    // `.ui-workspaces-page` (workspaces-page.css:4-15).
    root: 'flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden bg-canvas font-sans text-sm text-surface',
    // `.ui-workspaces-header` (workspaces-page.css:16-27).
    header:
      'flex h-10 min-h-10 items-center gap-2 overflow-hidden border-b border-border bg-panel px-3 whitespace-nowrap',
    title: '',
    // `.ui-workspaces-header-space` (workspaces-page.css:28-30).
    space: 'flex-1'
  }
}

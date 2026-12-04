/**
 * Forevector: Home's Board, Aura's `WorkspaceDashboard` (aura-shell
 * `components/ui/workspace-dashboard.tsx`) drawn value for value from its rules in
 * `components/ui/workflow-patterns.css:279-396` and the user's screenshot of it (23.png): the
 * project tabs, five 300-wide stage columns 24 apart and padded 24, each card on the card colour in a 1px line with radius 8,
 * the drop outline in the link colour, and the empty state's button in the middle of the page.
 */
import { focusStyles } from '@open-pencil/theme'

export default {
  slots: {
    // `.ui-dashboard` (workflow-patterns.css:279-285).
    root: 'flex min-h-0 flex-1 flex-col bg-canvas',
    // `.ui-dashboard-projects` (:286-294), scrolling sideways. Aura's rule makes it 44 tall, padded
    // 24, over a hairline, its tabs 24 apart at 14px with no padding; its Dashboard in the user's
    // 23.png (measured at its 1.47 scale) has it 40 tall, padded 16, with no hairline, its tabs 10
    // apart at 12px, each padded 8 so the line runs past its text, as it is here.
    projects: 'flex h-10 shrink-0 items-stretch overflow-auto px-4 scrollbar-none',
    // `[role="tablist"]` (:295-298).
    tabs: 'flex gap-2.5',
    // `[role="tab"]` (:299-311), chosen (:312-315): the text colour over a 2px line in the link colour.
    tab: [
      'flex cursor-pointer items-center gap-2 border-0 border-b-2 border-transparent bg-transparent px-2 py-0 text-xs whitespace-nowrap text-muted aria-selected:border-b-(--fv-link) aria-selected:text-surface',
      focusStyles.ring
    ],
    // The folder a tab wears (`<Folder size={14} />`, workspace-dashboard.tsx:84).
    tabIcon: 'size-3.5 shrink-0',
    // More, a small ghost button with its chevron (workspace-dashboard.tsx:90-96), after the tabs.
    projectsMore: 'self-center',
    moreIcon: 'size-4 shrink-0',
    // `.ui-dashboard-scroll` (:316-321).
    scroll: 'min-h-0 flex-1 overflow-x-auto overflow-y-hidden',
    // `.ui-dashboard-board` (:322-330).
    board: 'box-border flex h-full w-max min-w-full gap-6 p-6',
    // `.ui-dashboard-empty` (:390-396): the button centred, padded 80 24, in the muted text.
    empty: 'grid place-items-center px-6 py-20 text-muted',

    // `.ui-dashboard-column` (:331-338): 300 wide, its drop outline over it. 23.png agrees: its
    // columns are 300 apart by 24 at its scale, and the board scrolls sideways (its scrollbar's thumb
    // is 98% of the track), so five fill a window about 1650 wide and scroll in a narrower one.
    column: 'relative flex min-h-0 w-75 shrink-0 flex-col',
    // `> header` (:339-345): 8 between the stage's glyph, name and count, 8 over the cards. Aura's
    // rule pads it 8 at the sides; its Dashboard in 23.png lines the glyph up with the cards' edge.
    columnHeader: 'flex shrink-0 items-center gap-2 pb-2',
    // `h2` (:346-350).
    columnTitle: 'm-0 text-sm font-medium',
    // `> header > span:last-child` (:351-355), 12px muted. Aura's rule pushes it to the column's
    // end; 23.png has it beside the stage's name ("In progress 17"), so it stays there.
    columnCount: 'text-xs text-muted',
    // The + that makes a task in the column, a small ghost icon button at the header's end, as the
    // + of Aura's task lanes (`TaskListGroup`, tasks-list.tsx:12-50).
    columnAdd: '-my-1 ms-auto',
    // `.ui-dashboard-column-content` (:356-363). Aura's rule sets its cards 8 apart; its Dashboard
    // in 23.png sets them as far apart as a card's own padding, 12, as they are here.
    columnContent: 'flex min-h-0 flex-col gap-3 overflow-y-auto p-px',
    // `.ui-dashboard-card` (:364-373): padded 12 on the card colour in a 1px line, radius 8; the
    // line turns the field edge's colour under the pointer.
    card: [
      'cursor-pointer rounded-lg border border-border bg-card p-3 text-start hover:border-input-border',
      focusStyles.ring
    ],
    // Show N more, Aura's ghost button at its smallest (workspace-dashboard.tsx:189-201).
    more: 'self-start',
    // `.ui-dashboard-drop` (:374-389): 24 below the column's top, a dashed line in the link colour
    // over 8% of it, radius 8, its line on the card colour, padded 8 with radius 4 at 12px.
    drop: 'pointer-events-none absolute inset-x-0 top-6 bottom-0 grid place-items-center rounded-lg border border-dashed border-(--fv-link) bg-(--fv-link)/8',
    dropText: 'rounded bg-card p-2 text-xs',

    // The "By file" lens, Aura's view switch in the page header (`ToggleGroup size="sm"`,
    // WorkspacesDashboard.tsx:182-191; `.ui-toggle-group`, `.ui-toggle-sm`, interface.css:1789-1828):
    // 28px cells padded 4 8, 4 apart, muted until on or hovered, then on the hover lift.
    // The same overrides as Home's grid or list toggle (file-browser.ts `toggle`, `toggleItem`).
    view: 'gap-1 overflow-visible rounded-none border-0 bg-transparent p-0 hover:bg-transparent',
    viewItem:
      'h-7 min-w-7 flex-none rounded-md border-s-0 bg-transparent px-2 py-1 text-xs text-muted hover:bg-hover hover:text-surface data-[state=on]:bg-hover data-[state=on]:text-surface',
    // Lanes scroll both ways, the stages' names once over them, each file's lane its name over a
    // row of the five columns, 24 apart as the columns are.
    lanesScroll: 'min-h-0 flex-1 overflow-auto',
    lanes: 'box-border flex w-max min-w-full flex-col gap-6 p-6',
    laneStages:
      'sticky top-0 z-10 -mx-6 -mt-6 flex gap-6 bg-canvas px-6 pt-6 [&>*]:w-75 [&>*]:shrink-0',
    lane: 'flex flex-col gap-2',
    laneHeader: 'flex min-w-0 items-center gap-2 text-sm font-medium',
    laneIcon: 'size-3.5 shrink-0 text-muted',
    laneName: 'truncate',
    laneRow: 'flex gap-6',
    // An empty cell still takes a card dropped on it.
    laneCell: 'min-h-16'
  }
}

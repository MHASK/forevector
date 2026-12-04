import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: the new-task dialog, Aura's `TasksCreateDialog` on the new-workspace frame (aura-shell
 * `components/ui/tasks-create.tsx`, `tasks-create.css`, `workspaces-create.css`) value for value:
 * - `content`: `.ui-workspaces-create` (workspaces-create.css:3-11), 720 wide at most, radius 12,
 *   unpadded, on `--ui-sidebar`.
 * - `header`, `heading`: `form > header` (12-20), 44 tall over a line, and
 *   `.ui-tasks-create-heading` (tasks-create.css:4-11), 13/500 on 20.
 * - `name`: `.ui-tasks-create-name` (tasks-create.css:12-28), 16/24 at 500, padded 16 16 4.
 * - `notes`: the frame's textarea (workspaces-create.css:29-47) started shorter under the title
 *   (tasks-create.css:31-34): 96 tall at least, 14/21, padded 4 16 16.
 * - `context`, `chip`, `chipRemove`: `.ui-workspaces-create-context` (54-84), 11px chips on
 *   `--ui-muted`, radius 4, padded 4 6.
 * - `note`: `.ui-workspaces-create-note` (111-129), red when it is a failure.
 * - `footer`, `picker`, `spacer`: `footer` (48-53), the pickers at most 220 and regular weight
 *   (tasks-create.css:37-49), a spacer before Create.
 */
export default {
  slots: {
    content: 'w-[min(45rem,calc(100vw-2rem))] max-w-180 overflow-visible rounded-xl bg-panel',
    form: 'flex min-h-0 flex-col',
    header: 'box-border flex h-11 shrink-0 items-center gap-1 border-b border-border px-2 py-1',
    heading: 'm-0 px-2 text-[0.8125rem] leading-5 font-medium text-surface',
    name: 'box-border w-full border-0 bg-transparent px-4 pt-4 pb-1 text-base leading-6 font-medium text-surface outline-none placeholder:text-muted disabled:opacity-60',
    notes:
      'box-border max-h-[50vh] min-h-24 w-full resize-none border-0 bg-transparent px-4 pt-1 pb-4 text-sm leading-[1.3125rem] text-surface outline-none placeholder:text-muted disabled:opacity-60',
    context: 'flex flex-wrap gap-1.5 px-3 pb-2',
    chip: 'flex max-w-full items-center gap-1.5 rounded border border-border bg-muted-fill px-1.5 py-1 text-2xs [&>span]:truncate',
    chipRemove: [
      'flex cursor-pointer border-0 bg-transparent p-0 text-muted [&>svg]:size-3',
      focusStyles.ring
    ],
    note: 'm-0 flex items-center gap-1.5 px-4 pb-2 text-xs leading-[1.125rem] text-muted data-[tone=danger]:text-error',
    footer: 'flex items-center gap-2 px-3 pt-2 pb-3',
    picker: 'max-w-55 min-w-0 font-normal [&>span]:truncate',
    spacer: 'flex-1'
  }
}

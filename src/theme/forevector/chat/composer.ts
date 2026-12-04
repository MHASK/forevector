/**
 * Forevector: the agent chat's message box, Aura's composer value for value (aura-shell
 * `components/ui/interface.css` 1111-1380, `.ui-composer*` and `.ui-attachment*`;
 * `patterns.css` 135-300, the ＋ and send strokes and the `@` / `/` list;
 * `workflow-patterns.css` 16-31, the ＋ menu; `chat-surface.css` 15-24, the band it sits in).
 * Values are Aura's tokens through ours: `--ui-composer` is `composer`, `--ui-bg` `canvas`,
 * `--ui-fg` `surface`, `--ui-muted` `muted-fill`, `--ui-accent` `accent-surface`, `--ui-faint`
 * `faint`, `--ui-sidebar-accent` and `--ui-hover` `hover`.
 */
export default {
  slots: {
    // `.ui-chat-composer-area` (chat-surface.css:15-24): 12 16 16 around a box at most 896 wide.
    area: 'flex shrink-0 flex-col items-center px-4 pt-3 pb-4',
    // `.ui-composer-wrap` (interface.css:1111-1115).
    wrap: 'relative mx-auto w-full max-w-224',
    // `.ui-composer` (:1119-1130, :1214-1216): no ring on focus, as Aura's has none.
    box: 'relative min-h-38 rounded-xl border border-border bg-composer shadow-[0_1px_2px_0_rgb(0_0_0/0.05)] transition-[background-color,border-color,box-shadow] duration-200 ease-[cubic-bezier(0.25,0.1,0.25,1)] motion-reduce:transition-none',
    // `.ui-composer textarea`'s 12 above and 48 below (:1185-1190): the footer's room.
    field: 'mt-3 mb-12 min-w-0',
    // `.ui-composer-footer` (:1217-1227).
    footer: 'absolute inset-s-3 inset-e-3 bottom-3 flex h-7 items-center justify-between gap-3',
    // `.ui-composer-options` (:1228-1236, :1302-1307): gives way first, clipped with room for
    // focus rings.
    options: '-my-0.75 -ms-0.75 flex min-w-0 flex-1 items-center gap-0.5 overflow-clip p-0.75',
    // `.ui-composer-actions` and `.ui-composer-tools` (:1229-1246, :1308-1310).
    actions: 'flex shrink-0 items-center gap-1.5',
    tools: 'flex items-center gap-1.5',
    // Aura's `Button size="iconXs" variant="ghost"`, the ＋ (`.ui-control-xs .ui-control-icon`,
    // interface.css:263-269, :284-287), its icon at a 1.5 stroke (patterns.css:135-138).
    add: 'inline-flex size-6 shrink-0 items-center justify-center rounded border border-transparent text-surface transition-colors duration-150 hover:bg-hover focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:bg-hover [&_svg]:size-4 [&_svg]:stroke-[1.5]',
    // `.ui-composer-send` and `.ui-composer-stop` (:1313-1342): 24px squares filled with the
    // text colour, the icon in the page colour; send at half strength while it can't send.
    send: 'inline-flex size-6 shrink-0 items-center justify-center rounded border border-transparent bg-surface text-inverted transition-[background-color,border-color] duration-150 hover:bg-surface/80 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:bg-surface/50 disabled:hover:bg-surface/50 [&_svg]:size-4 [&_svg]:stroke-[1.5]',
    // Stop steps back to an outlined button once there is text, so send stands out. Its square is
    // filled; the icon set puts `fill="none"` on the shape itself, so the fill goes there.
    stop: 'inline-flex size-6 shrink-0 items-center justify-center rounded border border-transparent bg-surface text-inverted transition-[background-color,border-color] duration-150 hover:bg-surface/80 focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-ring data-[emphasis=secondary]:border-input-border data-[emphasis=secondary]:bg-canvas data-[emphasis=secondary]:text-surface data-[emphasis=secondary]:hover:bg-accent-surface [&_svg]:size-2.5 [&_svg_*]:fill-current',
    // `.ui-composer-drop` (:1343-1359): the box dims behind an upload mark.
    drop: 'pointer-events-none absolute inset-0 z-10 flex items-center justify-center rounded-[inherit] border border-border bg-canvas/80 text-surface [&_svg]:size-5',
    // `.ui-attachments` and `.ui-attachment` (:1371-1388; patterns.css:296-300, its image).
    attachments: 'flex flex-wrap gap-2 px-3 pt-3',
    attachment:
      'flex min-w-0 max-w-full items-center gap-1 rounded border border-border bg-muted-fill px-1.5 py-0.5 text-xs text-surface',
    attachmentImage: 'size-6 shrink-0 rounded-[0.1875rem] object-cover',
    attachmentName: 'min-w-0 truncate',
    attachmentRemove:
      'inline-flex shrink-0 items-center justify-center rounded-sm text-muted hover:text-surface focus-visible:outline-1 focus-visible:outline-ring [&_svg]:size-3',
    // `.ui-composer > .ui-composer-suggestions` (patterns.css:197-232): a tab on the box's top
    // edge, 8 in from each side (7 inside its line), no bottom edge, at most 308 tall.
    suggestions:
      'absolute inset-s-1.75 inset-e-1.75 bottom-[calc(100%+0.0625rem)] z-30 max-h-77 overflow-x-hidden overflow-y-auto rounded-t-lg border border-b-0 border-border bg-canvas shadow-md',
    suggestion:
      'flex w-full min-w-0 cursor-default flex-row items-center gap-2 p-1 text-start text-xs leading-4 text-surface aria-selected:bg-hover data-[kind=command]:px-2 data-[kind=command]:py-1.5',
    // `.ui-suggestion-*` (patterns.css:233-274).
    suggestionSigil: 'shrink-0 text-sm leading-5 text-muted',
    suggestionName: 'shrink-0 whitespace-nowrap in-data-[kind=command]:font-medium',
    suggestionDim: 'opacity-50',
    suggestionIcon: 'inline-flex size-3 shrink-0 text-muted [&_svg]:size-3',
    suggestionDetail:
      'min-w-0 truncate text-[0.625rem] leading-3 tracking-[0.04em] text-muted in-data-[kind=command]:mt-0.5 in-data-[kind=mention]:-ms-1',
    // `.ui-composer-add-menu` (workflow-patterns.css:16-31): 224 wide, rows 6 8, 4 apart. At least
    // 224 here, so "Mention the selected layers", longer than Aura's rows, isn't cut short.
    menu: 'min-w-56',
    menuItem: 'justify-start gap-2 rounded-md px-2 py-1.5 [&+&]:mt-1 [&_svg]:stroke-[1.5]',
    menuText: 'min-w-0 flex-1 truncate'
  }
}

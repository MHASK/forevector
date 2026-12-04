import { focusStyles } from '@open-pencil/theme'

/**
 * Forevector: "Used in" and "Outdated components" in the Design panel, on the panel's own section
 * edge (`panel/section.ts`: a hairline under, 16 at the start, 8 at the end): the count 12px
 * muted, each file a quiet row that opens it, its uses at its end in mono figures; the outdated
 * line a single muted row.
 */
export default {
  slots: {
    files: 'mt-1 flex flex-col',
    count: 'text-xs text-muted tabular-nums',
    file: [
      '-ms-2 flex h-7 w-[calc(100%+0.5rem)] cursor-pointer items-center gap-2 rounded-sm border-0 bg-transparent px-2 text-start text-xs text-surface hover:bg-hover',
      focusStyles.ringInset
    ],
    fileIcon: 'size-3.5 shrink-0 text-faint',
    fileName: 'min-w-0 flex-1 truncate',
    fileUses: 'shrink-0 font-mono text-muted tabular-nums',
    none: 'text-xs text-muted',
    outdated:
      'flex items-center gap-2 border-b border-border py-2 ps-4 pe-2 text-xs text-muted [&_svg]:size-3.5 [&_svg]:shrink-0'
  }
}

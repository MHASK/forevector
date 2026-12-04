/**
 * Forevector: an agent's question as a card in the chat, the well the work step's card uses
 * (`work/approval.ts`): the question, what the agent said it is for, what it touches in the mono
 * face, and the answers, the refusal first and the main one last, as the permission window
 * ordered them (`src/theme/permission.ts`). The cards not under their call stand together over
 * the composer.
 */
export default {
  slots: {
    list: 'flex max-h-[45%] shrink-0 flex-col gap-2 overflow-y-auto px-2 pb-2',
    root: 'flex flex-col gap-2 rounded-md border border-border bg-panel-field p-2.5 text-xs text-surface',
    question: 'font-medium',
    reason: 'line-clamp-3 text-muted',
    detail: 'flex max-h-28 min-w-0 flex-col gap-0.5 overflow-y-auto text-muted',
    // Whole, wrapped: what the person allows is never cut short.
    line: 'break-words',
    code: 'font-mono text-[0.6875rem] leading-4 break-all whitespace-pre-wrap',
    actions: 'flex flex-wrap justify-end gap-1',
    option: 'max-w-full',
    optionLabel: 'truncate'
  },
  variants: {
    inline: { true: { root: 'mx-2 mb-2' } },
    // The canvas's chat sets its prompt box in from the column's edges further.
    place: { editor: {}, home: {}, canvas: { list: 'px-4' } }
  }
}

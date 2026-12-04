/**
 * Forevector: the question under an agent's call that waits for the person, in the chat's
 * transcript: a well with the question, what it touches, and Don't allow and Allow, as the
 * desktop's permission window asks (`src/theme/permission.ts`); once answered, one muted line.
 */
export default {
  slots: {
    root: 'mx-2 mb-2 flex flex-col gap-2 rounded-md border border-border bg-panel-field p-2.5 text-xs text-surface',
    question: 'font-medium',
    detail: 'flex flex-col gap-0.5 text-muted',
    line: 'truncate',
    actions: 'flex justify-end gap-1',
    answer: 'mx-2 mb-2 flex items-center gap-1.5 text-xs text-muted',
    answerIcon: 'size-3.5 shrink-0'
  }
}

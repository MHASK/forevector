/**
 * Forevector: how a task row or card was opened. Cmd or Ctrl adds the task to the selection, or
 * takes it out, rather than opening it (aura-shell `components/TasksBoard.tsx:749-767`).
 */
export interface TaskOpen {
  readonly multi: boolean
}

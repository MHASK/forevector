/**
 * Forevector: who is on a task, Aura's `.ui-assignee-stack` (aura-shell
 * `components/ui/assignee-stack.css`) value for value: the avatars in a row, each after the first
 * 4px over the one before, then the rest counted, 4 after, 12px in the muted text.
 */
export default {
  slots: {
    root: 'inline-flex shrink-0 items-center',
    avatar: 'not-first:-ms-1',
    more: 'ms-1 text-xs text-muted'
  }
}

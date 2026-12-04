/**
 * Forevector: who the Review page names. You are "You"; an agent goes by its profile's name; a
 * teammate by their name as the project's members list them (as the Tasks tab names people,
 * `work/tasks/view/people.ts`), else by their id.
 */
import { computed, shallowRef, watch, type Ref } from 'vue'

import { listHomeCloudMembers } from '@/app/cloud/integration'
import type { BranchAuthor } from '@/app/forevector/versions/types'
import type { TaskPerson } from '@/app/forevector/work/tasks/view/people'
import type { Space } from '@/app/forevector/work/types'

import type { ReviewSession } from './session'

export interface NameOptions {
  readonly me: string
  readonly you: string
  readonly members: readonly TaskPerson[]
}

/** The name `by` goes by, given how they wrote. */
export function personName(by: string, author: BranchAuthor, options: NameOptions): string {
  if (author.kind === 'agent') return author.label
  if (by === options.me) return options.you
  return options.members.find((member) => member.id === by)?.name ?? by
}

/** The initials a 20px face shows: the first letter of the name. */
export function initialOf(name: string): string {
  const segments = Array.from(new Intl.Segmenter().segment(name.trim()))
  return segments.at(0)?.segment ?? '?'
}

/** The members of the space's project, while it has one. */
export function useSpaceMembers(space: Ref<Space | null | undefined>) {
  const members = shallowRef<TaskPerson[]>([])
  watch(
    () => space.value?.serverId ?? null,
    async (serverId) => {
      members.value = []
      if (!serverId) return
      const listed = await listHomeCloudMembers(serverId).catch(() => [])
      if ((space.value?.serverId ?? null) === serverId) members.value = listed
    },
    { immediate: true }
  )
  return computed(() => members.value)
}

/** Names people for the page around the branch: `nameOf(by, author)`. */
export function useReviewNames(
  session: Pick<ReviewSession, 'branch' | 'work' | 'viewer'>,
  you: () => string
) {
  const space = computed(() => {
    const branch = session.branch.value
    return branch ? session.work.snapshot.value.spaces.get(branch.space) : null
  })
  const members = useSpaceMembers(space)
  return (by: string, author: BranchAuthor = { kind: 'person' }) =>
    personName(by, author, { me: session.viewer.value, you: you(), members: members.value })
}

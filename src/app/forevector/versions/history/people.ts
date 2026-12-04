/**
 * Forevector: who a moment or an impact names, by the members of the file's project as its
 * server lists them; "You" for this device's person, and nobody's id shown raw when a name is
 * known.
 */
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { listHomeCloudMembers } from '@/app/cloud/integration'
import type { EditorStore } from '@/app/editor/session'
import { taskPeople, type TaskPerson } from '@/app/forevector/work/tasks/view/people'
import { taskSpaceOf } from '@/app/forevector/work/tasks/view/target'
import { useWorkStore } from '@/app/forevector/work/use'

export function usePeopleNames(store: MaybeRefOrGetter<EditorStore | null>) {
  const work = useWorkStore()
  const tasksCopy = useMessages('work/tasks')
  const members = shallowRef<TaskPerson[]>([])
  const serverId = computed(() => {
    const target = toValue(store)
    if (!target) return null
    const snapshot = work.snapshot.value
    return snapshot.spaces.get(taskSpaceOf(target, snapshot))?.serverId ?? null
  })
  watch(
    serverId,
    async (id) => {
      members.value = []
      if (!id) return
      const listed = await listHomeCloudMembers(id).catch(() => [])
      if (serverId.value === id) members.value = listed
    },
    { immediate: true }
  )
  const people = computed(() =>
    taskPeople({
      me: work.actor.user,
      myName: tasksCopy.value.you,
      members: members.value,
      tasks: [...work.snapshot.value.tasks.values()]
    })
  )
  /** A person's name, else null for nobody. */
  return (id: string | null): string | null => {
    if (!id) return null
    return people.value.find((person) => person.id === id)?.name ?? id
  }
}

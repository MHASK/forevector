/**
 * Forevector: the activity of a project's files, as its page on Home lists it: each file's
 * branches, reviews, merges and agent runs from the project's shared work, and, for a file open in
 * a tab, who edited which frame in its room, its comments and its frames marked Ready for dev.
 * Nothing is fetched or stored for it (`entries.ts`).
 */
import { computed, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import { readComments } from '@open-pencil/scene-graph/comments'
import { useMessages } from '@open-pencil/vue/i18n'

import { listHomeCloudMembers } from '@/app/cloud/integration'
import { useComments } from '@/app/comments/use'
import { focusNodesOnTheirPage } from '@/app/editor/selection/focus'
import type { EditorStore } from '@/app/editor/session'
import { openFileHistory } from '@/app/forevector/versions/history/state'
import { branchesOf } from '@/app/forevector/versions/model'
import { openReview } from '@/app/forevector/versions/review/open'
import { taskPeople, type TaskPerson } from '@/app/forevector/work/tasks/view/people'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import { useWorkStore } from '@/app/forevector/work/use'
import { allTabs, getTabsSnapshot } from '@/app/tabs'

import { roomEdits } from './edits'
import { activityByDay, fileActivity, type ActivityEntry, type ActivityTarget } from './entries'
import { readyMarks } from './ready'

/** A file as its project lists it: its key (a Cloud file's document ID) and its name. */
export interface ActivityFile {
  readonly id: string
  readonly name: string
}

/** An entry with the file it happened in. */
export interface FileActivityEntry extends ActivityEntry {
  readonly file: ActivityFile
}

/** The most entries a project shows, newest first. */
const MAX_ENTRIES = 200

/** The files open in tabs, by their key. */
function openFiles(): Map<string, EditorStore> {
  void allTabs.value
  const open = new Map<string, EditorStore>()
  for (const tab of getTabsSnapshot()) {
    if (tab.kind === 'document') open.set(taskFileKey(tab.store), tab.store)
  }
  return open
}

/** The activity of `files`, newest first and by day. */
export function useFilesActivity(files: MaybeRefOrGetter<readonly ActivityFile[]>) {
  const work = useWorkStore()
  const entries = computed((): FileActivityEntry[] => {
    const snapshot = work.snapshot.value
    const branches = [...branchesOf(snapshot).values()]
    const open = openFiles()
    return toValue(files)
      .flatMap((file) => {
        const store = open.get(file.id)
        return fileActivity({
          fileKey: file.id,
          branches,
          tasks: snapshot.tasks,
          comments: store ? readComments(store.graph) : [],
          ready: store ? readyMarks(store.graph) : [],
          edits: store ? roomEdits(store).value : []
        }).map((entry) => ({ ...entry, id: `${file.id}\n${entry.id}`, file }))
      })
      .toSorted((a, b) => b.at - a.at)
      .slice(0, MAX_ENTRIES)
  })
  return { entries, days: computed(() => activityByDay(entries.value)) }
}

/** People's names by the members of the server a project is on; "You" for this person. */
export function useServerPeopleNames(serverId: MaybeRefOrGetter<string | null>) {
  const work = useWorkStore()
  const tasksCopy = useMessages('work/tasks')
  const members = shallowRef<TaskPerson[]>([])
  watch(
    () => toValue(serverId),
    async (id) => {
      members.value = []
      if (!id) return
      const listed = await listHomeCloudMembers(id).catch(() => [])
      if (toValue(serverId) === id) members.value = listed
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
  return (id: string): string | null =>
    people.value.find((person) => person.id === id)?.name ?? null
}

/** Goes where an entry happened in its file's tab: the layer, the page, the comment, the review. */
export async function openActivityTarget(
  store: EditorStore,
  target: ActivityTarget
): Promise<void> {
  if (target.kind === 'layer') await focusNodesOnTheirPage(store, [target.nodeId])
  else if (target.kind === 'page') await store.switchPage(target.pageId)
  else if (target.kind === 'comment') await useComments().focusThread(target.threadId)
  else if (target.kind === 'branch') openReview(target.branchId)
  else openFileHistory(store)
}

/**
 * Forevector: the version history of the document a tab shows: its entries by day, newest first,
 * with which of them this device can open; a team file's versions loaded from its server.
 */
import { computedAsync } from '@vueuse/core'
import { computed, ref, shallowRef, toValue, watch, type MaybeRefOrGetter } from 'vue'

import type { DocumentVersion } from '@open-pencil/cloud/contract'
import { errorMessage } from '@open-pencil/std/errors'

import { isCloudBinding, listVersions } from '@/app/cloud/integration'
import type { EditorStore } from '@/app/editor/session'
import { branchShownIn } from '@/app/forevector/versions/app/tabs'
import { branchesOf } from '@/app/forevector/versions/model'
import { taskFileKey } from '@/app/forevector/work/tasks/view/target'
import { useWorkStore } from '@/app/forevector/work/use'

import { fileHistory, historyByDay } from './entries'
import { entryHeld } from './read'
import { fileHistoryOf } from './state'

export function useFileHistory(source: MaybeRefOrGetter<EditorStore>) {
  const work = useWorkStore()
  const versions = shallowRef<readonly DocumentVersion[]>([])
  const loading = ref(false)
  const error = ref<string | null>(null)

  /** The document, also while an entry shows in its place. */
  const document = computed(() => {
    const store = toValue(source)
    return fileHistoryOf(store)?.store ?? store
  })
  /** Main's file key, also on a branch's tab. */
  const fileKey = computed(() => {
    const store = document.value
    const branch = branchShownIn(store)
    if (!branch) return taskFileKey(store)
    return branchesOf(work.snapshot.value).get(branch)?.fileKey ?? taskFileKey(store)
  })

  async function loadVersions(): Promise<void> {
    const target = document.value
    versions.value = []
    error.value = null
    if (!isCloudBinding(target.getStorageBinding())) return
    loading.value = true
    try {
      versions.value = (await listVersions(target)).versions
    } catch (failure) {
      error.value = errorMessage(failure)
      console.warn('[Versions] Loading the version history failed', failure)
    } finally {
      loading.value = false
    }
  }
  watch(document, () => void loadVersions(), { immediate: true })

  const listed = computed(() => {
    const snapshot = work.snapshot.value
    return fileHistory({
      fileKey: fileKey.value,
      branches: branchesOf(snapshot).values(),
      tasks: snapshot.tasks,
      versions: versions.value
    })
  })

  /** Whether this device can open each entry, by id, once looked up. */
  const held = computedAsync(async () => {
    const found = await Promise.all(
      listed.value.map(async (entry) => [entry.id, await entryHeld(entry)] as const)
    )
    return new Map(found)
  }, new Map<string, boolean>())

  /**
   * The entries shown: main before a merge only where this device kept it, as there is nothing to
   * show of it elsewhere; every other entry, opened here or not.
   */
  const entries = computed(() =>
    listed.value.filter(
      (entry) => entry.kind !== 'merge' || entry.stage !== 'before' || held.value.get(entry.id)
    )
  )
  const days = computed(() => historyByDay(entries.value))

  /** The entries this device cannot open, by id. */
  const missing = computed(
    () => new Set([...held.value].flatMap(([id, here]) => (here ? [] : [id])))
  )

  return { document, entries, days, missing, loading, error, refresh: loadVersions }
}

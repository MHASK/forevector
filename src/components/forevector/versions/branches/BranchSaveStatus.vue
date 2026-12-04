<script setup lang="ts">
/**
 * Forevector: after ⌘S or Save on a branch, the file header says where the work went: "Saved to
 * <branch> · the file on disk updates when you merge", and Review & merge opens the branch's
 * Review. No toast and no dialog; the line stays until the tab's next edit, and moves no view.
 */
import { tv } from 'tailwind-variants'
import { computed, watch } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useEditorStore } from '@/app/editor/active-store'
import { diskPathOf } from '@/app/forevector/versions/agents/branch-target'
import { branchSavedIn, forgetSave } from '@/app/forevector/versions/app/saved'
import { branchShownIn } from '@/app/forevector/versions/app/tabs'
import { branchesOf } from '@/app/forevector/versions/model'
import { openReview } from '@/app/forevector/versions/review/open'
import { useWorkStore } from '@/app/forevector/work/use'
import theme from '@/theme/forevector/versions/branch-saved'

const store = useEditorStore()
const work = useWorkStore()
const t = useMessages('work/versions')
const ui = tv(theme)()

const branch = computed(() => {
  const id = branchSavedIn(store)
  const found = id ? (branchesOf(work.snapshot.value).get(id) ?? null) : null
  return found?.state === 'open' && branchShownIn(store) === found.id ? found : null
})
const onDisk = computed(() => (branch.value ? diskPathOf(branch.value.fileKey) !== null : false))

// The next edit makes the line stale: the tab's save state takes over again.
watch(
  () => store.hasUnsavedChanges(),
  (dirty) => {
    if (dirty) forgetSave(store)
  }
)
</script>

<template>
  <div aria-live="polite">
    <div v-if="branch" data-test-id="fv-branch-saved" :class="ui.root()">
      <p :class="ui.text()">
        {{ t.savedToBranch({ branch: branch.name }) }} ·
        {{ onDisk ? t.diskUpdatesOnMerge : t.mainUpdatesOnMerge }}
      </p>
      <button
        type="button"
        data-test-id="fv-branch-saved-review"
        :class="ui.action()"
        @click="openReview(branch.id)"
      >
        <icon-lucide-git-merge :class="ui.actionIcon()" />
        {{ t.reviewAndMerge }}
      </button>
    </div>
  </div>
</template>

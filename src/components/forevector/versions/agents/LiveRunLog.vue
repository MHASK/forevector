<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed, shallowRef } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { liveConflicts } from '@/app/forevector/versions/agents/live/revert'
import {
  liveRevision,
  liveSessionOf,
  revertLiveRun
} from '@/app/forevector/versions/agents/live/session'
import type { TaskId } from '@/app/forevector/work/types'
import { toast } from '@/app/shell/ui'
import AppButton from '@/components/ui/button/AppButton.vue'
import { runLogTheme } from '@/theme/forevector/versions/agents'

/**
 * Forevector: what a Live run changed on this device, in its task's Agent run section: "Claude
 * changed 14 layers · Undo", one undo step for the whole run (`plans/diff.md`, "Simplified for
 * design"; a single layer comes back through History's Restore this layer). Where the person
 * changed the same property after the agent, they are asked first, in place: keep their own
 * changes, or undo those too.
 */
const { taskId, agent } = defineProps<{ taskId: TaskId; agent: string }>()

const t = useMessages('work/agent')
const common = useMessages('common')
const ui = tv(runLogTheme)()

const session = computed(() => liveSessionOf(taskId))
const changed = computed(() => {
  void liveRevision.value
  return session.value?.log.topPieces().length ?? 0
})

/** How many of the run's pieces the person changed after it, while they are asked. */
const asking = shallowRef<number | null>(null)

function undo(conflicts?: 'keep' | 'overwrite') {
  const live = session.value
  if (!live) return
  if (!conflicts) {
    const ids = live.log.topPieces().flatMap((piece) => live.log.inside(piece.id))
    const later = liveConflicts(live.editor.graph, live.log, ids)
    if (later.length > 0) {
      asking.value = later.length
      return
    }
  }
  asking.value = null
  const label = t.value.undoRunStep({ agent })
  const result = revertLiveRun(live, null, { label, conflicts: conflicts ?? 'keep' })
  if (result.refused.length > 0) toast.error(t.value.undoRefused({ count: result.refused.length }))
}
</script>

<template>
  <div v-if="session && changed" class="flex flex-col gap-1.5" data-test-id="live-run-log">
    <div :class="ui.head()">
      <span :class="ui.line()">{{ t.liveChanged({ agent, layers: t.layerCount(changed) }) }}</span>
      <AppButton size="xs" data-test-id="live-run-undo" @click="undo()">
        <icon-lucide-undo-2 />
        {{ t.undoRun }}
      </AppButton>
    </div>

    <div v-if="asking !== null" :class="ui.ask()" role="group" data-test-id="live-run-ask">
      <span :class="ui.askText()">{{ t.laterEdits({ count: asking, agent }) }}</span>
      <div :class="ui.askActions()">
        <AppButton variant="ghost" size="xs" @click="asking = null">{{ common.cancel }}</AppButton>
        <AppButton size="xs" data-test-id="live-run-overwrite" @click="undo('overwrite')">
          {{ t.undoMineToo }}
        </AppButton>
        <AppButton
          variant="solid"
          color="primary"
          size="xs"
          data-test-id="live-run-keep"
          @click="undo('keep')"
        >
          {{ t.keepMine }}
        </AppButton>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed, ref } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import { useEditorStore } from '@/app/editor/active-store'
import { teamFilePlace } from '@/app/forevector/team-files/place'
import { dayName, type HistoryEntry } from '@/app/forevector/versions/history/entries'
import { usePeopleNames } from '@/app/forevector/versions/history/people'
import { restoreShown } from '@/app/forevector/versions/history/restore'
import {
  closeFileHistory,
  fileHistoryOf,
  showCurrent,
  showEntry
} from '@/app/forevector/versions/history/state'
import { useFileHistory } from '@/app/forevector/versions/history/use'
import { useDateFormat } from '@/app/i18n/date'
import { toast } from '@/app/shell/ui'
import AppButton from '@/components/ui/button/AppButton.vue'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppPlaceholder from '@/components/ui/feedback/AppPlaceholder.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import MenuScrollArea from '@/components/ui/menu/MenuScrollArea.vue'
import PanelHeader from '@/components/ui/panel/PanelHeader.vue'
import historyTheme from '@/theme/forevector/versions/history'

import FileHistoryEntry from './FileHistoryEntry.vue'

/**
 * Forevector: the version history of a file in the right sidebar, for every file (plans: `diff.md`,
 * SIMPLIFIED FOR DESIGN, History), in Aura's trace timeline look: Current version first, then by
 * day, newest first, the file's saved versions, its merges ("Merged: Make onboarding dark") and its
 * agent runs ("Claude · 14 layers"). Picking one shows it read-only in place of the document;
 * Restore brings back the whole version, and "Restore this layer" in the canvas menu one layer.
 */
const shown = useEditorStore()
const t = useMessages('work/versions')
const ui = tv(historyTheme)
const menuCls = useMenuUI({ content: 'min-w-52', item: 'justify-start gap-2' })

const list = useFileHistory(() => shown)
const nameOf = usePeopleNames(() => list.document.value)
const dates = useDateFormat()

const history = computed(() => fileHistoryOf(shown))
const shownId = computed(() => history.value?.preview?.entry.id ?? null)
const restoring = ref(false)
// Forevector: a file a team server kept from before, once it stores no team files, takes no
// restore: its versions open to look at, and a copy saved to this device is edited instead.
const teamFiles = useMessages('work/team-files')
const kept = computed(() => teamFilePlace(list.document.value) === 'kept')

function titleOf(entry: HistoryEntry): string {
  if (entry.kind === 'merge') {
    return entry.stage === 'before'
      ? t.value.beforeMergeEntry({ title: entry.title })
      : t.value.mergedEntry({ title: entry.title })
  }
  if (entry.kind === 'run') {
    return t.value.runEntry({ agent: entry.agent })(entry.layers)
  }
  return entry.version.name ?? t.value.autosaveEntry
}

function detailOf(entry: HistoryEntry): string[] {
  const who = entry.kind === 'version' ? entry.byName : nameOf(entry.by)
  const what = entry.kind === 'run' ? entry.title : null
  return [what, who, dates.timeOrDay(entry.at)].filter((part) => part !== null)
}

function dayLabel(at: number): string {
  const name = dayName(at, Date.now())
  if (name === 'today') return t.value.today
  if (name === 'yesterday') return t.value.yesterday
  return dates.format(at, 'date')
}

const absent = computed(() => ({ label: t.value.notOnDevice, hint: t.value.notOnDeviceHint }))

async function pick(entry: HistoryEntry): Promise<void> {
  await showEntry(shown, entry)
  if (fileHistoryOf(shown)?.failed) toast.error(t.value.versionFailed)
}

async function restore(entry: HistoryEntry): Promise<void> {
  if (shownId.value !== entry.id) await showEntry(shown, entry)
  if (fileHistoryOf(shown)?.preview?.entry.id !== entry.id) return
  const title = titleOf(entry)
  restoring.value = true
  try {
    const outcome = await restoreShown(shown, t.value.restoredVersion({ title }))
    if (outcome.restored) toast.info(t.value.restoredVersion({ title }))
    else if (outcome.reason === 'nothing') toast.info(t.value.nothingToRestore)
    else toast.error(t.value.restoreFailed)
  } catch (error) {
    console.warn('[Versions] Restoring a version failed', error)
    toast.error(t.value.restoreFailed)
  } finally {
    restoring.value = false
  }
}

const shownEntry = computed(() => history.value?.preview?.entry ?? null)
</script>

<template>
  <section :class="ui().panel()" :aria-label="t.versionHistory" data-test-id="file-history">
    <PanelHeader>
      <template #icon><icon-lucide-history class="size-3.5" /></template>
      {{ t.versionHistory }}
      <template #actions>
        <IconButton
          :label="t.refreshHistory"
          data-test-id="file-history-refresh"
          @click="list.refresh()"
        >
          <icon-lucide-refresh-cw class="size-3.5" />
        </IconButton>
        <IconButton
          :label="t.closeHistory"
          data-test-id="file-history-close"
          @click="closeFileHistory(shown)"
        >
          <icon-lucide-x class="size-3.5" />
        </IconButton>
      </template>
    </PanelHeader>

    <div :class="ui().list()">
      <ul :class="ui().timeline()">
        <FileHistoryEntry
          :label="t.currentVersion"
          :active="shownId === null"
          data-test-id="file-history-current"
          @pick="showCurrent(shown)"
        />
      </ul>
      <p v-if="list.error.value" :class="ui().status()" role="alert">{{ t.historyFailed }}</p>
      <p v-if="kept" :class="ui().status()" data-test-id="file-history-kept">
        {{ teamFiles.historyKept }}
      </p>
      <AppPlaceholder
        v-if="list.entries.value.length === 0 && !list.loading.value"
        :label="t.historyEmpty"
        :description="t.historyEmptyBody"
        size="compact"
      >
        <template #icon><icon-lucide-history /></template>
      </AppPlaceholder>
      <section v-for="day in list.days.value" :key="day.day" :aria-label="dayLabel(day.at)">
        <h3 :class="ui().day()">{{ dayLabel(day.at) }}</h3>
        <ul :class="ui().timeline()">
          <FileHistoryEntry
            v-for="entry in day.entries"
            :key="entry.id"
            v-test-id="`file-history-entry-${entry.id}`"
            :label="titleOf(entry)"
            :detail="detailOf(entry)"
            :active="shownId === entry.id"
            :absent="list.missing.value.has(entry.id) ? absent : null"
            :opening="history?.opening === entry.id"
            @pick="pick(entry)"
          >
            <template v-if="!kept && !list.missing.value.has(entry.id)" #actions>
              <AppDropdownMenuRoot :modal="false">
                <DropdownMenuTrigger as-child>
                  <IconButton :label="t.versionOptions">
                    <icon-lucide-ellipsis class="size-3.5" />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuPortal>
                  <DropdownMenuContent :class="menuCls.content" align="end" :side-offset="4">
                    <MenuScrollArea>
                      <DropdownMenuItem :class="menuCls.item" @select="restore(entry)">
                        {{ t.restoreVersion }}
                      </DropdownMenuItem>
                    </MenuScrollArea>
                  </DropdownMenuContent>
                </DropdownMenuPortal>
              </AppDropdownMenuRoot>
            </template>
          </FileHistoryEntry>
        </ul>
      </section>
    </div>

    <footer v-if="shownEntry" :class="ui().footer()" data-test-id="file-history-viewing">
      <p :class="ui().viewing()">{{ t.viewing({ title: titleOf(shownEntry) }) }}</p>
      <div :class="ui().buttons()">
        <AppButton variant="ghost" size="sm" @click="showCurrent(shown)">
          {{ t.backToCurrent }}
        </AppButton>
        <AppButton
          v-if="!kept"
          size="sm"
          :loading="restoring"
          data-test-id="file-history-restore"
          @click="restore(shownEntry)"
        >
          {{ t.restoreVersion }}
        </AppButton>
      </div>
    </footer>
  </section>
</template>

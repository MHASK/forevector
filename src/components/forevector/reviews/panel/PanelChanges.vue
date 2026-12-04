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
import type { ChangedFrame, ChangedLayerRow, ChangeGroup } from '@/app/forevector/reviews/changes'
import type { ChangeScope, ChangesView } from '@/app/forevector/reviews/changes-view'
import { IconFrame, nodeIcon, sceneNodeIcon } from '@/components/icons'
import IconButton from '@/components/ui/button/IconButton.vue'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import panelTheme from '@/theme/forevector/reviews/panel'

import PanelCounts from './PanelCounts.vue'

const { changes } = defineProps<{ changes: ChangesView }>()

const t = useMessages('reviews/panel')
const ui = tv(panelTheme)()
const menuUI = useMenuUI()
const store = useEditorStore()
const opened = ref(new Set<string>())

const scopeLabel = computed<Record<ChangeScope, string>>(() => ({
  opened: t.value.sinceReviewOpened,
  approval: t.value.sinceApproval,
  branch: t.value.sinceBranchStarted,
  main: t.value.sinceApproval
}))

function caption(group: ChangeGroup): string | null {
  if (group.id === 'after-approval') return t.value.afterApproval
  if (group.id === 'approved') return t.value.approved
  return null
}

function layerCount(group: ChangeGroup): number {
  return group.frames.reduce((sum, frame) => sum + frame.added + frame.changed + frame.removed, 0)
}

function toggle(frameId: string) {
  const next = new Set(opened.value)
  if (next.has(frameId)) next.delete(frameId)
  else next.add(frameId)
  opened.value = next
}

function layerIcon(row: ChangedLayerRow) {
  const node = store.graph.getNode(row.id)
  return node
    ? sceneNodeIcon(node)
    : nodeIcon({ type: row.nodeType ?? 'RECTANGLE', layoutMode: 'NONE' })
}

const marks = computed(() => ({
  added: { sign: '+', class: ui.add(), word: t.value.added },
  changed: { sign: '~', class: ui.changed(), word: t.value.changed },
  removed: { sign: '−', class: ui.removed(), word: t.value.removed }
}))

function hasLayers(frame: ChangedFrame): boolean {
  return frame.layers.length > 0
}
</script>

<template>
  <div class="flex min-h-0 flex-1 flex-col" data-test-id="panel-changes">
    <div v-if="changes.scope.value" :class="ui.scope()">
      <AppDropdownMenuRoot v-if="changes.scopes.value.length > 1" :modal="false">
        <DropdownMenuTrigger :class="ui.scopeButton()" :aria-label="t.showChangesSince">
          {{ scopeLabel[changes.scope.value] }}
          <icon-lucide-chevron-down :class="ui.titleChevron()" aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuPortal>
          <DropdownMenuContent align="start" :side-offset="4" :class="menuUI.content">
            <DropdownMenuItem
              v-for="scope in changes.scopes.value"
              :key="scope"
              :class="menuUI.item"
              @select="changes.scope.value = scope"
            >
              {{ scopeLabel[scope] }}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenuPortal>
      </AppDropdownMenuRoot>
      <span v-else :class="ui.scopeText()">{{ scopeLabel[changes.scope.value] }}</span>
      <PanelCounts v-bind="changes.totals.value" />
    </div>
    <div :class="ui.scroll()">
      <div
        v-if="changes.groups.value.length"
        role="tree"
        :aria-label="t.changedLayers"
        :class="ui.tree()"
      >
        <template v-for="group in changes.groups.value" :key="group.id">
          <div v-if="caption(group)" :class="ui.caption()">
            {{ caption(group) }}<span :class="ui.captionCount()">{{ layerCount(group) }}</span>
          </div>
          <template v-for="frame in group.frames" :key="`${group.id}:${frame.frameId}`">
            <div
              role="treeitem"
              :aria-expanded="hasLayers(frame) ? opened.has(frame.frameId) : undefined"
              :class="ui.frame()"
              v-test-id="`panel-change-${frame.frameId}`"
            >
              <button type="button" :class="ui.frameToggle()" @click="toggle(frame.frameId)">
                <IconFrame :class="ui.frameIcon()" aria-hidden="true" />
                <span :class="ui.rowName()">{{ frame.name }}</span>
              </button>
              <span :class="ui.frameEnd()">
                <PanelCounts
                  :added="frame.added"
                  :changed="frame.changed"
                  :removed="frame.removed"
                />
                <icon-lucide-chevron-up
                  v-if="opened.has(frame.frameId) && hasLayers(frame)"
                  :class="ui.frameChevron()"
                  aria-hidden="true"
                />
              </span>
              <span :class="ui.frameActions()">
                <IconButton
                  v-if="group.from"
                  :label="t.restore"
                  data-test-id="panel-change-restore"
                  @click="changes.restore(group, frame)"
                >
                  <icon-lucide-undo-2 />
                </IconButton>
                <IconButton
                  v-if="hasLayers(frame)"
                  :label="t.showLayers({ name: frame.name })"
                  @click="toggle(frame.frameId)"
                >
                  <icon-lucide-chevron-up v-if="opened.has(frame.frameId)" />
                  <icon-lucide-chevron-down v-else />
                </IconButton>
              </span>
            </div>
            <template v-if="opened.has(frame.frameId)">
              <div
                v-for="layer in frame.layers"
                :key="layer.id"
                role="treeitem"
                aria-level="2"
                :class="ui.layer()"
              >
                <component :is="layerIcon(layer)" :class="ui.layerIcon()" aria-hidden="true" />
                <span :class="ui.rowName()">{{ layer.name }}</span>
                <span
                  :class="[ui.mark(), marks[layer.change].class]"
                  :aria-label="marks[layer.change].word"
                  >{{ marks[layer.change].sign }}</span
                >
              </div>
            </template>
          </template>
        </template>
      </div>
      <p v-else :class="ui.empty()">{{ t.noChanges }}</p>
    </div>
  </div>
</template>

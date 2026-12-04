<script setup lang="ts">
import {
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuPortal,
  DropdownMenuTrigger
} from 'reka-ui'
import { tv } from 'tailwind-variants'
import { computed } from 'vue'
import { useRouter } from 'vue-router'

import { useMessages } from '@open-pencil/vue/i18n'

import type { HeaderReview, PanelHeader } from '@/app/forevector/reviews/header'
import type { PanelReview } from '@/app/forevector/reviews/panel'
import AppDropdownMenuRoot from '@/components/ui/menu/AppDropdownMenuRoot.vue'
import { useMenuUI } from '@/components/ui/menu/menu'
import Tip from '@/components/ui/overlay/Tip.vue'
import panelTheme from '@/theme/forevector/reviews/panel'

const { review } = defineProps<{ review: PanelReview }>()
const emit = defineEmits<{ openReviews: [] }>()

const t = useMessages('reviews/panel')
const ui = tv(panelTheme)()
const menuUI = useMenuUI()
const router = useRouter()

function titleOf(header: PanelHeader): string {
  const m = t.value
  const { title } = header
  if (header.state === 'checking') return m.checking
  if (header.state === 'working') return m.working({ agent: title.agent ?? '' })
  if (header.state === 'clashes') return m.clashes(title.layers ?? 0)
  if (header.state === 'reopened') return m.reopened
  if (header.state === 'new-changes') return m.newChanges
  if (header.state === 'changes-asked') return m.changesAsked({ name: title.by ?? '' })
  if (header.state === 'approved') return m.approved
  if (header.state === 'branch-edits') return m.branchEdits
  if (header.state === 'device-only') return m.deviceOnly
  if (header.state === 'changes-to-review') return m.changesToReview(title.count ?? 0)
  if (header.state === 'up-to-date') return m.upToDate
  const waiting = title.waitingFor ?? []
  const [only] = waiting
  if (waiting.length === 1 && only !== undefined) return m.waitingFor({ name: only })
  if (waiting.length > 1) return m.waitingForReviewers(waiting.length)
  return m.inReview
}

function hintOf(header: PanelHeader): string | undefined {
  const m = t.value
  const { title } = header
  if (header.state === 'reopened') {
    return m.changedAfterApprovalBy({ layers: m.layers(title.layers ?? 0), by: title.by ?? '' })
  }
  if (header.state === 'new-changes' && title.layers !== undefined)
    return m.newChangesHint({ layers: m.layers(title.layers) })
  if (header.state === 'device-only') return m.deviceOnlyHint
  return undefined
}

function choiceLabel(choice: { review: HeaderReview; header: PanelHeader }): string {
  return choice.review.mine === 'waiting' ? t.value.waitingForYou : titleOf(choice.header)
}

const header = computed(() => review.header.value)
const title = computed(() =>
  header.value.switcher ? t.value.reviewsOnPage(header.value.switcher) : titleOf(header.value)
)
const hint = computed(() => hintOf(header.value))
</script>

<template>
  <div :class="ui.row()" data-test-id="panel-header" :data-state="header.state">
    <div v-if="header.review" :class="ui.pill()">
      <button
        type="button"
        :class="ui.pillNumber()"
        :aria-label="t.openReview({ number: header.review.number })"
        data-test-id="panel-header-review"
        @click="emit('openReviews')"
      >
        #{{ header.review.number }}
      </button>
      <Tip as-child :label="t.openInHome({ number: header.review.number })">
        <button
          type="button"
          :class="ui.pillOpen()"
          :aria-label="t.openInHome({ number: header.review.number })"
          data-test-id="panel-header-home"
          @click="review.openInHome(router)"
        >
          <icon-lucide-arrow-up-right aria-hidden="true" />
        </button>
      </Tip>
    </div>
    <AppDropdownMenuRoot v-if="header.switcher" :modal="false">
      <DropdownMenuTrigger :class="ui.title()" :aria-label="t.pickReview">
        <span :class="ui.titleText()">{{ title }}</span>
        <icon-lucide-chevron-down :class="ui.titleChevron()" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuPortal>
        <DropdownMenuContent align="start" :side-offset="4" :class="menuUI.content">
          <DropdownMenuItem
            v-for="choice in review.choices.value"
            :key="choice.review.threadId"
            :class="[menuUI.item, ui.choice()]"
            @select="review.pick(choice.review.threadId)"
          >
            <span :class="ui.choiceNumber()">#{{ choice.review.number }}</span>
            <span>{{ choiceLabel(choice) }}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenuPortal>
    </AppDropdownMenuRoot>
    <Tip v-else :label="hint" :disabled="!hint">
      <span :class="ui.title()" data-test-id="panel-header-title">
        <span :class="header.muted ? ui.titleMuted() : ui.titleText()">{{ title }}</span>
      </span>
    </Tip>
  </div>
</template>

<script setup lang="ts">
import { detectPlatform } from '@tanstack/hotkeys'
import { computed } from 'vue'

import { useMessages } from '@onnich/vue/i18n'

import { UPDATE_NOTICE_MS } from '@/app/forevector/update-flow/flow'
import { releaseHeadline } from '@/app/forevector/update-flow/headline'
import { useUpdateFlow } from '@/app/forevector/update-flow/use'
import { openExternalLink } from '@/app/shell/ui'
import { downloadProgressLabel } from '@/app/shell/updater/progress'
import AppButton from '@/components/ui/button/AppButton.vue'
import AppProgress from '@/components/ui/feedback/AppProgress.vue'
import { releaseNotesURL } from '@/constants'

import UpdateToast from './UpdateToast.vue'

const t = useMessages('updates')
const common = useMessages('common')
const flow = useUpdateFlow()
const { check, update, problem } = flow
const inAppMenu = detectPlatform() === 'mac'

function checkFailedHint(error: string): string {
  if (error.toLowerCase().includes('valid release json')) return t.value.unavailable
  return inAppMenu ? t.value.checkFailedAppMenu({ error }) : t.value.checkFailedHelpMenu({ error })
}

const answer = computed(() => {
  const current = check.value
  if (!current) return null
  if (current.face === 'checking') {
    return { tone: 'loading' as const, title: t.value.checking, duration: 0 }
  }
  if (current.face === 'up-to-date') {
    return {
      tone: 'success' as const,
      title: t.value.upToDateTitle,
      description: t.value.upToDateDescription,
      closeLabel: common.value.close,
      duration: UPDATE_NOTICE_MS
    }
  }
  return {
    tone: 'error' as const,
    title: t.value.checkFailedTitle,
    description: checkFailedHint(current.error.replace(/[.\s]+$/, '')),
    closeLabel: common.value.close,
    duration: UPDATE_NOTICE_MS
  }
})

const progressLine = computed(() => {
  const current = update.value
  if (current?.face !== 'downloading') return ''
  const { downloaded, total } = current.progress
  if (!downloaded && !total) return t.value.downloadStarting
  return downloadProgressLabel(t.value, current.progress)
})

const headline = computed(() => {
  const current = update.value
  if (current?.face !== 'ready') return ''
  return releaseHeadline(current.notes) ?? t.value.readyVersion({ version: current.version })
})

function openLink(url: string) {
  openExternalLink(url).catch((error: unknown) => {
    console.warn('[Updater] Could not open a link', error)
  })
}

function download(version: string) {
  openLink(releaseNotesURL(version))
  flow.dismissProblem()
}
</script>

<template>
  <UpdateToast v-if="answer" key="update-check" v-bind="answer" @close="flow.dismissCheck" />

  <UpdateToast
    v-if="update?.face === 'downloading'"
    key="update-downloading"
    :title="t.downloading"
    :description="progressLine"
    :close-label="t.hideDownload"
    @close="flow.hide"
  >
    <AppProgress
      :amount="{ value: update.progress.downloaded, max: update.progress.total }"
      :aria-label="t.downloadingVersion({ version: update.version })"
      class="mt-1.5"
    />
  </UpdateToast>
  <UpdateToast
    v-else-if="update?.face === 'failed'"
    key="update-failed"
    tone="error"
    :title="t.downloadFailedTitle"
    :description="t.downloadFailedHint"
    :close-label="common.close"
    @close="flow.dismissFailure"
  >
    <template #actions>
      <AppButton color="neutral" variant="solid" size="sm" @click="flow.retry">
        {{ t.retryDownload }}
      </AppButton>
    </template>
  </UpdateToast>
  <UpdateToast
    v-else-if="update?.face === 'ready'"
    key="update-ready"
    :title="t.readyTitle"
    :description="headline"
    clamp
    :close-label="t.laterTomorrow({ version: update.version })"
    @close="flow.later"
  >
    <template #actions>
      <AppButton
        color="neutral"
        variant="outline"
        size="sm"
        @click="openLink(releaseNotesURL(update.version))"
      >
        {{ t.seeChanges }}
      </AppButton>
      <AppButton
        color="neutral"
        variant="solid"
        size="sm"
        :loading="update.restarting"
        @click="flow.restart"
      >
        {{ t.restart }}
      </AppButton>
    </template>
  </UpdateToast>

  <UpdateToast
    v-if="problem?.face === 'restart-failed'"
    key="update-restart-failed"
    tone="error"
    :title="t.restartIntoUpdateFailed"
    :description="problem.error"
    :close-label="common.close"
    :duration="UPDATE_NOTICE_MS"
    @close="flow.dismissProblem"
  />
  <UpdateToast
    v-else-if="problem?.face === 'manual-install'"
    key="update-manual-install"
    tone="warning"
    :title="t.manualInstallTitle({ version: problem.version })"
    :description="inAppMenu ? t.manualInstallHint : t.manualInstallHintOther"
    :close-label="common.close"
    @close="flow.dismissProblem"
  >
    <template #actions>
      <AppButton color="neutral" variant="solid" size="sm" @click="download(problem.version)">
        {{ t.manualInstallDownload({ version: problem.version }) }}
      </AppButton>
    </template>
  </UpdateToast>
</template>

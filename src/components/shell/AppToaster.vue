<script setup lang="ts">
import { ToastProvider, ToastViewport } from 'reka-ui'

import { useMessages } from '@onnich/vue/i18n'

import { toast, toastDuration } from '@/app/shell/ui'
import AppToast from '@/components/ui/feedback/AppToast.vue'

const common = useMessages('common')
const settings = useMessages('settings')
</script>

<template>
  <!-- Figma's visual bell rises from the bottom centre, 64 above the window's edge. -->
  <ToastProvider swipe-direction="down">
    <AppToast
      v-for="t in toast.toasts.value"
      :key="t.id"
      :message="t.message"
      :variant="t.variant"
      :count="t.count"
      :progress="t.progress"
      :progress-label="t.progressLabel"
      :action-label="t.action?.label"
      :duration="toastDuration(t)"
      :copyable="t.variant !== 'default'"
      :copy-label="common.copyMessage"
      :copied-label="common.copiedExclamation"
      :close-label="common.close"
      @close="toast.remove(t.id)"
      @action="t.action?.run(t.id)"
    />
    <!-- Toasts a host draws itself, such as the update flow's, in the same stack. -->
    <slot />
    <ToastViewport
      :label="`${settings.notifications} (F8)`"
      class="fixed bottom-16 left-1/2 z-[9999] flex -translate-x-1/2 flex-col-reverse items-center gap-2"
    />
  </ToastProvider>
</template>

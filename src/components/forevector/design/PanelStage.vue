<script setup lang="ts">
import { usePanelStage } from '@/app/forevector/design/panel-stages'

const shown = usePanelStage()
</script>

<template>
  <!-- Sections built in a slice of their own after the panel opens
  (`panel-stages.ts`); they stay built while the panel is retained. -->
  <template v-if="shown"><slot /></template>
</template>

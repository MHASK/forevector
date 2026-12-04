<script setup lang="ts">
import type { SharedStyleKind } from '@open-pencil/scene-graph'

// Forevector: the style field and picker that make, edit and manage styles (styles authoring).
import StyleField from '@/components/forevector/styles/StyleField.vue'

const { kind, label } = defineProps<{ kind: SharedStyleKind; label: string }>()
</script>

<template>
  <StyleField :kind="kind" :label="label" />
</template>

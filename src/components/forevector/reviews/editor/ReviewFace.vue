<script setup lang="ts">
import type { CommentReviewer } from '@onnich/scene-graph'
import type { Color } from '@onnich/scene-graph/primitives'

import AgentLogo from '@/components/forevector/ai/AgentLogo.vue'
import PersonAvatar from '@/components/presence/PersonAvatar.vue'

const {
  reviewer,
  color,
  size = 'xs'
} = defineProps<{
  reviewer: Pick<CommentReviewer, 'kind' | 'name' | 'logo'>
  color: Color
  size?: 'xs' | 'sm'
}>()
</script>

<template>
  <!-- A reviewer's face, as presence draws faces: a person's initials on their
       colour, an agent's logo on its owner's colour. -->
  <PersonAvatar :name="reviewer.name" :color="color" :size="size">
    <AgentLogo v-if="reviewer.kind === 'agent'" :logo="reviewer.logo" class="size-3" />
  </PersonAvatar>
</template>

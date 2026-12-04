<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'

import { startCheckpointCommits } from '@/app/forevector/git/commits'
import { startGitStorage } from '@/app/forevector/git/session'

import GitInitDialog from './GitInitDialog.vue'
import GitVersionDialog from './GitVersionDialog.vue'

let stops: Array<() => void> = []

onMounted(() => {
  stops = [startGitStorage(), startCheckpointCommits()]
})

onUnmounted(() => {
  for (const stop of stops) stop()
  stops = []
})
</script>

<template>
  <!--
    Files kept in a git folder, on the desktop app: a session for each open one (its repository,
    outside changes, checkpoints), Save version as a commit, and starting a repository.
  -->
  <GitVersionDialog />
  <GitInitDialog />
</template>

<script setup lang="ts">
import { tryOnScopeDispose } from '@vueuse/core'

import { keepMergeSnapshots } from '@/app/forevector/versions/history/merged'
import { keepRunSnapshots } from '@/app/forevector/versions/history/runs'
import { startUsedInIndex } from '@/app/forevector/versions/impacts/used-in'

/**
 * Forevector: keeps, on this device, what the version history opens later: main as each merge
 * this device makes left it, and the document as each Live agent run left it. Also indexes where
 * components are used, for the Design panel's "Used in". Draws nothing.
 */
tryOnScopeDispose(keepMergeSnapshots())
tryOnScopeDispose(keepRunSnapshots())
tryOnScopeDispose(startUsedInIndex())
</script>

<template>
  <span hidden />
</template>

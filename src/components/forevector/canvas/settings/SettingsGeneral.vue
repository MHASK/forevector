<script setup lang="ts">
/**
 * Settings › General: the design system's name, which the Brand view, agent guides and the built
 * files carry.
 */
import { brand, editBrand } from '@/app/forevector/canvas/brand/store'
import { project } from '@/app/forevector/canvas/state'

import { FIELD, inputValue, LABEL, PAGE, ROW } from '../system/ui'
</script>

<template>
  <div :class="PAGE">
    <section :class="ROW">
      <label :class="[LABEL, 'pt-1']" for="system-name">Design system name</label>
      <input
        id="system-name"
        :class="[FIELD, 'max-w-80']"
        :value="brand?.name ?? ''"
        :placeholder="project?.manifest.title ?? 'Design system'"
        @keydown.stop
        @change="editBrand((kit) => (kit.name = inputValue($event)))"
      />
    </section>
  </div>
</template>

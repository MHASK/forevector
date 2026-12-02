<script setup lang="ts">
/**
 * The right panel's Styles section with nothing selected, as Figma UI3's: shown while the file has
 * local styles, its rows reaching the panel's edges as Figma's tree does.
 */
import { fvMessages } from '@/app/forevector/messages'
import { useLocalStyles } from '@/app/forevector/styles'
import PanelSection from '@/components/ui/panel/PanelSection.vue'

import DesignStylesList from './DesignStylesList.vue'

const groups = useLocalStyles()
const ui = { root: 'ps-0 pe-0 pb-2', header: 'ps-4 pe-2', body: 'pt-0' }
</script>

<template>
  <PanelSection
    v-if="groups.length > 0"
    :label="fvMessages.system.pages.styles"
    :ui="ui"
    data-test-id="fv-styles-section"
  >
    <DesignStylesList :groups="groups" />
  </PanelSection>
</template>

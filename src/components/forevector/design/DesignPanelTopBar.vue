<script setup lang="ts">
/**
 * The row above the right panel's tabs, in Figma UI3's order: the other people in the file and
 * Share, then Present (decks) and Play, which presents the prototype or previews the design. It
 * is drawn as Aura's git toolbar, the row atop Aura's right rail
 * (`components/ui/workflow-patterns.css`, `.ui-git-toolbar`): 40px on the sidebar colour over a
 * 1px line, 8 in from each side, its controls 8 apart. Its buttons are Aura's small ghost icon
 * buttons (`.ui-control-sm.ui-control-icon`, `.ui-button-ghost`): 28px squares, radius 6, in the
 * text colour.
 */
import DesignPanelPeople from '@/components/forevector/design/DesignPanelPeople.vue'
// Forevector: Play presents the prototype (prototype/), its menu offering Preview.
import PrototypePlayButton from '@/components/forevector/prototype/PrototypePlayButton.vue'
import PresentButton from '@/components/slides/present/PresentButton.vue'
</script>

<template>
  <div
    data-test-id="fv-panel-top-bar"
    class="flex h-10 min-w-0 shrink-0 items-center justify-end gap-2 border-s border-b border-separator bg-chrome px-3 [&_[data-slot=icon-button]]:size-6 [&_[data-slot=icon-button]]:rounded-md [&_[data-slot=icon-button]]:text-gray-1"
  >
    <DesignPanelPeople />
    <PresentButton />
    <PrototypePlayButton />
  </div>
</template>

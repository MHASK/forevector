<script setup lang="ts">
/**
 * Settings › Agents: which agent the chat sends design work to, and the guides that tell any
 * agent working in the project folder about the design system.
 */
import { shallowRef } from 'vue'

import { errorMessage } from '@open-pencil/std/errors'

import { AGENTS } from '@/app/forevector/canvas/brand/agents'
import { agentFor, pickAgent } from '@/app/forevector/canvas/brand/runs'
import { AGENT_IDS, type AgentID } from '@/app/forevector/canvas/brand/schema'
import { editBrand } from '@/app/forevector/canvas/brand/store'
import { writeGuides } from '@/app/forevector/canvas/brand/system'
import { fvMessages } from '@/app/forevector/messages'

import SelectField from '../fields/SelectField.vue'
import { BUTTON, HEADING, LABEL, PAGE, ROW } from '../system/ui'

const t = fvMessages.system

const agentOptions = AGENT_IDS.map((id) => ({ value: id, label: AGENTS[id].name }))
function setAgent(agent: AgentID) {
  pickAgent('design', agent)
  editBrand((kit) => (kit.agents.design = agent))
}

const guideNote = shallowRef('')
async function guides() {
  try {
    const written = await writeGuides()
    guideNote.value = `Wrote ${written.join(', ')}.`
  } catch (error) {
    guideNote.value = errorMessage(error)
  }
}
</script>

<template>
  <div :class="PAGE">
    <section :class="[ROW, 'items-center']">
      <span :class="LABEL">Design agent</span>
      <div class="max-w-56">
        <SelectField :options="agentOptions" :value="agentFor('design')" @select="setAgent" />
      </div>
    </section>

    <section class="flex flex-col gap-2">
      <h3 :class="HEADING">Agent guides</h3>
      <p :class="LABEL">
        Writes the design system into AGENTS.md (and CLAUDE.md and GEMINI.md, which point at it) in
        the project folder, so any agent working there uses its variables, styles and components.
      </p>
      <div class="flex items-center gap-3">
        <button type="button" :class="[BUTTON, 'bg-white/[0.06]']" @click="guides">
          {{ t.writeGuides }}
        </button>
        <span v-if="guideNote" class="text-[0.6875rem] text-white/50">{{ guideNote }}</span>
      </div>
    </section>
  </div>
</template>

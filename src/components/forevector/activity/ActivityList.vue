<script setup lang="ts">
import { tv } from 'tailwind-variants'
import { computed } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'
import { vTestId } from '@open-pencil/vue/testing'

import type { ActivityDay } from '@/app/forevector/activity/entries'
import type { FileActivityEntry } from '@/app/forevector/activity/files'
import { dayName } from '@/app/forevector/versions/history/entries'
import { useDateFormat } from '@/app/i18n/date'
import AgentLogo from '@/components/forevector/ai/AgentLogo.vue'
import activityTheme from '@/theme/forevector/activity'

import type { ActivityPeople } from './useActivityPeople'

const { days, people } = defineProps<{
  days: readonly ActivityDay<FileActivityEntry>[]
  people: ActivityPeople
}>()
const emit = defineEmits<{ open: [entry: FileActivityEntry] }>()

const t = useMessages('work/activity')
const ui = tv(activityTheme)
const dates = useDateFormat()
const shown = computed(() =>
  days.map((day) => ({
    ...day,
    rows: day.entries.map((entry) => ({ entry, person: people(entry.who) }))
  }))
)

function dayLabel(at: number): string {
  const name = dayName(at, Date.now())
  if (name === 'today') return t.value.today
  if (name === 'yesterday') return t.value.yesterday
  return dates.format(at, 'date')
}
</script>

<template>
  <!-- Forevector: a project's activity by day, newest first, one plain row each: another person's
       face or an agent's logo, "Name did what where", the file and the time. Picking a row opens the file where it
       happened. Nothing yet is one line. -->
  <p v-if="days.length === 0" :class="ui().empty()">{{ t.empty }}</p>
  <div v-else :class="ui().list()">
    <section v-for="day in shown" :key="day.day" :aria-label="dayLabel(day.at)">
      <h3 :class="ui().day()">{{ dayLabel(day.at) }}</h3>
      <ul :class="ui().items()">
        <li v-for="{ entry, person } in day.rows" :key="entry.id">
          <button
            v-test-id="`activity-entry-${entry.action}`"
            type="button"
            :class="ui().row()"
            @click="emit('open', entry)"
          >
            <span
              v-if="person.face"
              :class="ui({ color: person.face.color }).face()"
              aria-hidden="true"
            >
              <img
                v-if="person.face.image"
                :src="person.face.image"
                alt=""
                draggable="false"
                :class="ui().faceImage()"
              />
              <template v-else>{{ person.face.letters }}</template>
            </span>
            <AgentLogo
              v-else-if="person.agent"
              :logo="person.agent.logo"
              :class="ui().agentLogo()"
            />
            <span v-else :class="ui().noFace()" aria-hidden="true" />
            <span :class="ui().text()">
              <span :class="ui().name()">{{ person.name }}</span>
              <span :class="ui().did()">{{ t[entry.action] }}</span>
              <span v-if="entry.where" :class="ui().where()">{{ entry.where }}</span>
            </span>
            <span :class="ui().file()">{{ entry.file.name }}</span>
            <time :class="ui().time()" :datetime="new Date(entry.at).toISOString()">
              {{ dates.format(entry.at, 'time') }}
            </time>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

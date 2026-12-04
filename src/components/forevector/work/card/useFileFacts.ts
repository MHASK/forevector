import { useNow } from '@vueuse/core'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'

import { MINUTE_MS } from '@open-pencil/std/timing'
import { useLocale, useMessages } from '@open-pencil/vue/i18n'

import { ageLabel } from '@/app/home/files/time'
import type { HomeFiles, HomeListRow } from '@/app/home/files/use'

/**
 * Forevector: what a file's card and preview say of it: its picture, how long ago it was active
 * ("3m ago", `workspace-preview-card.tsx:105`), and the people on it, its owner while that is all
 * the server says.
 */
/** A person on a file, as `WorkAssigneeStack` shows them. */
interface FilePerson {
  id: string
  name: string
  image: string | null
}

export function useFileFacts(row: MaybeRefOrGetter<HomeListRow>, files: HomeFiles) {
  const fileMessages = useMessages('files')
  const { locale } = useLocale()
  const now = useNow({ interval: MINUTE_MS })
  return {
    preview: computed(() => files.previewURL(toValue(row))),
    time: computed(() =>
      ageLabel(toValue(row).activeAt, now.value.getTime(), locale.value, {
        justNow: fileMessages.value.justNow,
        prose: true
      })
    ),
    /** The age alone, as a row says it, dropping Aura's " ago" (cloud-home.tsx:429). */
    age: computed(() =>
      ageLabel(toValue(row).activeAt, now.value.getTime(), locale.value, {
        justNow: fileMessages.value.justNow
      })
    ),
    people: computed<FilePerson[]>(() => {
      const owner = files.members.value.find((member) => member.id === toValue(row).ownerId)
      return owner ? [{ id: owner.id, name: owner.name, image: owner.image }] : []
    })
  }
}

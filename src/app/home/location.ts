import { StorageSerializers, useLocalStorage } from '@vueuse/core'
import * as v from 'valibot'
import { computed, ref } from 'vue'

import { IS_BROWSER } from '@open-pencil/core/constants'

const homeLocationSchema = v.variant('kind', [
  /** Forevector: Home, Aura's list of files; keeps Recent's id so stored places keep their meaning. */
  v.object({ kind: v.literal('recent') }),
  /** Forevector: the Board, which Home no longer shows: a stored Board opens Recent. */
  v.object({ kind: v.literal('board') }),
  /** Forevector: Home › Reviews, the reviews that ask something of the person. */
  v.object({ kind: v.literal('reviews') }),
  /** Forevector: the files saved on this device, as Figma's Drafts while signed out. */
  v.object({ kind: v.literal('drafts') }),
  /** Forevector: the server's community gallery, when it has none; one it has is a workspace. */
  v.object({ kind: v.literal('community') }),
  /** Forevector: the team's libraries and templates, as Figma's Resources. */
  v.object({ kind: v.literal('resources') }),
  v.object({ kind: v.literal('storage') }),
  v.object({ kind: v.literal('shared') }),
  /** Documents deleted from the workspaces of the server Home shows, while they can be restored. */
  v.object({ kind: v.literal('trash') }),
  /** A workspace of the server Home shows. */
  v.object({ kind: v.literal('workspace'), id: v.string() })
])

export type HomeLocation = v.InferOutput<typeof homeLocationSchema>

const RECENT: HomeLocation = { kind: 'recent' }

const stored = !IS_BROWSER
  ? ref<unknown>(null)
  : useLocalStorage<unknown>('open-pencil:home-location', null, {
      serializer: StorageSerializers.object,
      writeDefaults: false
    })

/** Where Home lists documents from; Recent until the person picks another place. */
export const homeLocation = computed<HomeLocation>({
  get() {
    const parsed = v.safeParse(homeLocationSchema, stored.value)
    return parsed.success ? parsed.output : RECENT
  },
  set(location) {
    stored.value = location
  }
})

/** Whether the person picked a place on Home, rather than Home showing its default. */
export const homeLocationChosen = computed(() => v.is(homeLocationSchema, stored.value))

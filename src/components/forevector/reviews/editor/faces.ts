import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import type { CommentReviewer, CommentThread } from '@open-pencil/scene-graph'
import type { Color } from '@open-pencil/scene-graph/primitives'

import { useCollabIdentity } from '@/app/collab/identity'
import { roomForStore } from '@/app/collab/rooms'
import { useEditorStore } from '@/app/editor/active-store'
import { myName } from '@/app/forevector/reviews/people'
import { colorOfName, knownColors } from '@/app/forevector/reviews/view'
import { presenceOf } from '@/app/presence/registry'
import { PEER_COLORS } from '@/constants'

/**
 * Forevector: the colour each face of a review is drawn in: the one its thread recorded for the
 * name, else the room's for a person here now, yours for you, else one the name always picks. An
 * agent's face is on its owner's colour.
 */
export function useReviewColors(thread: MaybeRefOrGetter<CommentThread | null>) {
  const store = useEditorStore()
  const identity = useCollabIdentity()
  const known = computed(() => {
    const me = { name: myName(store), color: roomForStore(store)?.identity.color ?? identity.color }
    const peers = presenceOf(store).peers.value.map((peer) => ({
      name: peer.name,
      color: peer.color
    }))
    return knownColors(toValue(thread), [...peers, me])
  })
  const colorOf = (name: string): Color =>
    colorOfName(name, known.value, PEER_COLORS) ?? PEER_COLORS[0]
  return {
    /** A person's colour, by the name they go by. */
    colorOf,
    /** A reviewer's face colour: a person's own, an agent's owner's. */
    faceColor: (reviewer: Pick<CommentReviewer, 'kind' | 'name' | 'owner'>): Color =>
      colorOf(reviewer.kind === 'agent' ? (reviewer.owner ?? reviewer.name) : reviewer.name)
  }
}

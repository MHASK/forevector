/**
 * Forevector: who an activity row names, and the face it starts with, as Home's rows show a file's
 * owner (`HomeListRow.vue`): a person's picture, or their letters on their member ground, this
 * person's own face too. An agent has the logo of the AI system it is instead (`agent`, null for
 * the agent mark). Names are the activity's own
 * (`useServerPeopleNames`, which calls this person "You").
 */
import { computed, toValue, type MaybeRefOrGetter } from 'vue'

import { useMessages } from '@open-pencil/vue/i18n'

import { useCollabIdentity } from '@/app/collab/identity'
import type { ActivityWho } from '@/app/forevector/activity/entries'
import { useServerPeopleNames } from '@/app/forevector/activity/files'
import { agentLogoNamed, type AILogo } from '@/app/forevector/ai/agent-logo'
import { monogram } from '@/app/forevector/work/monogram'
import { useWorkStore } from '@/app/forevector/work/use'
import { useMembers } from '@/app/home/files/feeds'
import { memberColor, type MemberColor } from '@/app/home/files/model'

/** A face at a row's start: a picture, or letters on a member ground. */
export interface ActivityFace {
  readonly image: string | null
  readonly letters: string
  readonly color: MemberColor
}

export interface ActivityPerson {
  readonly name: string
  readonly face: ActivityFace | null
  /** An agent's logo, by the name it goes by; absent for a person. */
  readonly agent?: { readonly logo: AILogo | null }
}

/** Names an entry's person or agent, with the face their row starts with. */
export type ActivityPeople = (who: ActivityWho) => ActivityPerson

export function useActivityPeople(serverId: MaybeRefOrGetter<string>): ActivityPeople {
  const t = useMessages('work/activity')
  const work = useWorkStore()
  const identity = useCollabIdentity()
  const nameOf = useServerPeopleNames(serverId)
  const members = useMembers(
    computed(() => toValue(serverId) || null),
    work
  )
  return (who) => {
    if (who.kind === 'agent') {
      return {
        name: who.name || t.value.someone,
        face: null,
        agent: { logo: agentLogoNamed(who.name) }
      }
    }
    if (who.kind === 'name') {
      // A room names people as they joined it; this person's own name there is theirs.
      if (!who.name) return { name: t.value.someone, face: null }
      const own = who.name === identity.name.value
      const member = own ? members.value.find((entry) => entry.id === work.actor.user) : undefined
      return {
        name: who.name,
        face: {
          image: member?.image ?? null,
          letters: monogram(who.name),
          color: memberColor(who.name)
        }
      }
    }
    const name = nameOf(who.id) || t.value.someone
    const member = members.value.find((entry) => entry.id === who.id)
    return {
      name,
      face: {
        image: member?.image ?? null,
        letters: monogram(member?.name ?? name),
        color: memberColor(who.id)
      }
    }
  }
}

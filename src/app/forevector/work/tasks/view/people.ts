/**
 * Forevector: who a task can go to. Signed out, that is you alone; in a project, its members, as
 * the server lists the workspace's members. Anyone else already on the space's tasks is listed too,
 * by their id, so a task never names someone the picker cannot show.
 */
import type { Task } from '@/app/forevector/work/types'

export interface TaskPerson {
  readonly id: string
  readonly name: string
  readonly image?: string | null
}

export interface PeopleInput {
  /** This device's user id (the work store's actor). */
  readonly me: string
  /** How "me" is named when the members do not say: "You". */
  readonly myName: string
  /** The project's members, me among them when signed in. */
  readonly members?: readonly TaskPerson[]
  readonly tasks: readonly Task[]
}

/** Me first, then the members, then anyone else on the tasks in the order first met. */
export function taskPeople(input: PeopleInput): TaskPerson[] {
  const members = input.members ?? []
  const mine = members.find((member) => member.id === input.me)
  const people = new Map<string, TaskPerson>([
    [input.me, mine ?? { id: input.me, name: input.myName, image: null }]
  ])
  for (const member of members) if (!people.has(member.id)) people.set(member.id, member)
  for (const task of input.tasks) {
    for (const id of [...task.assignees, task.createdBy]) {
      if (!people.has(id)) people.set(id, { id, name: id })
    }
  }
  return [...people.values()]
}

/** The people `ids` name, in that order; an unknown id stands as itself. */
export function peopleOf(ids: readonly string[], people: readonly TaskPerson[]): TaskPerson[] {
  return ids.map((id) => people.find((person) => person.id === id) ?? { id, name: id })
}

/** An agent a task can be filtered by: a model profile, by id and name. */
export interface TaskAgentOption {
  readonly id: string
  readonly name: string
}

/** The agents to filter by: the user's model profiles, then any other agent on the tasks. */
export function taskAgents(
  profiles: readonly TaskAgentOption[],
  tasks: readonly Task[]
): TaskAgentOption[] {
  const agents = new Map(profiles.map((profile) => [profile.id, profile]))
  for (const task of tasks) {
    if (task.agent && !agents.has(task.agent.profileId))
      agents.set(task.agent.profileId, { id: task.agent.profileId, name: task.agent.label })
  }
  return [...agents.values()]
}

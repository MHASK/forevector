import type { Color } from '@open-pencil/scene-graph/primitives'

import type { PresencePersonRow } from '@/components/presence/rows'

/**
 * Forevector: the card one of our agents' faces opens (`DesignPanelAgentFaces.vue`): us, with only
 * that agent, on the page it works on, in its own colour, as its face and cursor wear it.
 */
export function agentFaceCard(
  owner: PresencePersonRow,
  agentId: string,
  color: Color,
  page: string | undefined
): PresencePersonRow[] {
  const row = owner.agents.find((entry) => entry.id === agentId)
  return [{ ...owner, agents: row ? [{ ...row, page, renamable: false, color }] : [] }]
}

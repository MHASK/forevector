import { computed, ref, shallowRef } from 'vue'

import { foundSkills, refreshSkills } from '@/app/ai/skills/library'
import type { Skill } from '@/app/ai/skills/types'

import { currentTeamSpace, shareSkillWithTeam, unshareTeamSkill, type ShareResult } from './team'

/** The open document's project, whose members its team skills are shared with. */
export interface SkillsTeam {
  canShare: boolean
}

/**
 * Forevector: sharing from Settings › Skills with the open document's project. `unshared` runs
 * once a skill is taken back, before the list is read again.
 */
export function useTeamSkillSharing(unshared: (skill: Skill) => void) {
  const sharing = ref(false)
  const shareResult = shallowRef<ShareResult | null>(null)

  // Read again after every refresh, which a teammate's share also starts.
  const team = computed<SkillsTeam | null>(() => {
    void foundSkills.value
    const space = currentTeamSpace()
    return space ? { canShare: space.canShare } : null
  })

  /** Shares a skill with the project, replacing one of the same name. */
  async function share(skill: Skill) {
    sharing.value = true
    shareResult.value = null
    try {
      shareResult.value = await shareSkillWithTeam(skill)
      await refreshSkills()
    } finally {
      sharing.value = false
    }
  }

  /** Takes a team skill back from the project, for every member. */
  async function unshare(skill: Skill) {
    if (!unshareTeamSkill(skill.name)) return
    unshared(skill)
    await refreshSkills()
  }

  return { team, sharing, shareResult, share, unshare }
}

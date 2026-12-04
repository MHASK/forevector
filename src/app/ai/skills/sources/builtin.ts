/**
 * Forevector: the design skills the app ships, in our own words: offered in `/`, listed for the
 * model as any installed skill is, and served to outside agents as MCP prompts
 * (`src/app/forevector/skills/agents.ts`). They are read last, so a person's own skill of the
 * same name, uploaded, shared by the team or in a folder, is offered instead.
 */
import { partition } from 'es-toolkit'

import accessibilityPass from '../builtin/accessibility-pass/SKILL.md?raw'
import brandPass from '../builtin/brand-pass/SKILL.md?raw'
import designSystemTidy from '../builtin/design-system-tidy/SKILL.md?raw'
import landingPage from '../builtin/landing-page/SKILL.md?raw'
import mobileScreen from '../builtin/mobile-screen/SKILL.md?raw'
import reviews from '../builtin/reviews/SKILL.md?raw'
import { isSkill, skillFromFolder } from '../folder'
import type { SkillScan } from '../types'

/** Each built-in skill's folder name and SKILL.md, in the order `/` lists them. */
export const BUILTIN_SKILL_FILES: readonly { folder: string; skillFile: string }[] = [
  { folder: 'landing-page', skillFile: landingPage },
  { folder: 'mobile-screen', skillFile: mobileScreen },
  { folder: 'accessibility-pass', skillFile: accessibilityPass },
  { folder: 'brand-pass', skillFile: brandPass },
  { folder: 'design-system-tidy', skillFile: designSystemTidy },
  // Forevector reviews: asking for, checking and deciding reviews.
  { folder: 'reviews', skillFile: reviews }
]

/** Where a built-in skill shows it was found. */
export const BUILTIN_SKILL_LOCATION = 'Tomadora'

/** The app's own design skills, which have no files besides their SKILL.md. */
export function builtinSkills(): SkillScan {
  const [skills, problems] = partition(
    BUILTIN_SKILL_FILES.map(({ folder, skillFile }) =>
      skillFromFolder({
        source: 'tomadora',
        folder,
        location: `${BUILTIN_SKILL_LOCATION}/${folder}`,
        skillFile,
        files: [],
        readFile: (path) => Promise.reject(new Error(`"${path}" is not in skill "${folder}".`))
      })
    ),
    isSkill
  )
  return { skills, problems }
}

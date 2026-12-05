import { noMixedCaseAcronymIdentifiers } from '#oxlint-plugin/rules/naming'
import {
  noSiblingDomainPrefixedFiles,
  noUselessPassThroughWrappers
} from '#oxlint-plugin/rules/structure'
import { definePlugin } from '@oxlint/plugins'

/** Onnich's naming and file layout rules, named `@onnich/structure/<rule>`. Every rule is off until a configuration turns it on. */
export default definePlugin({
  meta: { name: '@onnich/structure' },
  rules: {
    'no-mixed-case-acronym-identifiers': noMixedCaseAcronymIdentifiers,
    'no-sibling-domain-prefixed-files': noSiblingDomainPrefixedFiles,
    'no-useless-pass-through-wrappers': noUselessPassThroughWrappers
  }
})

import { noModuleMockingRule } from '#oxlint-plugin/rules/quality/module-mocking'
import {
  noConditionalObjectSpreads,
  noInlineDelay,
  noMathRandom,
  noReflectDeleteGlobalThisOutsideTests,
  noSilentCatch
} from '#oxlint-plugin/rules/runtime'
import { definePlugin } from '@oxlint/plugins'

/** Onnich's runtime behaviour and errors rules, named `@onnich/runtime/<rule>`. Every rule is off until a configuration turns it on. */
export default definePlugin({
  meta: { name: '@onnich/runtime' },
  rules: {
    'no-conditional-object-spreads': noConditionalObjectSpreads,
    'no-inline-delay': noInlineDelay,
    'no-math-random': noMathRandom,
    'no-module-mocking': noModuleMockingRule,
    'no-reflect-delete-global-this-outside-tests': noReflectDeleteGlobalThisOutsideTests,
    'no-silent-catch': noSilentCatch
  }
})

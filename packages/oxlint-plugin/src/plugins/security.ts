import {
  noDynamicHTMLRule,
  noSecretInQueryRule,
  noSecretLoggingRule,
  noUnvalidatedRouteParamsRule
} from '#oxlint-plugin/rules/security'
import { definePlugin } from '@oxlint/plugins'

/** Onnich's security rules, named `@onnich/security/<rule>`. Every rule is off until a configuration turns it on. */
export default definePlugin({
  meta: { name: '@onnich/security' },
  rules: {
    'no-dynamic-html': noDynamicHTMLRule,
    'no-secret-in-query': noSecretInQueryRule,
    'no-secret-logging': noSecretLoggingRule,
    'no-unvalidated-route-params': noUnvalidatedRouteParamsRule
  }
})

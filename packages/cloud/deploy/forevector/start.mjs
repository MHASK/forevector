// Forevector: renders forevector-cloud.toml from the environment compose.yml gives the server,
// then starts the server with it. `${NAME}` outside comments takes the variable's value; lines
// between `# @if NAME` and `# @end` stay only when NAME is set. Secrets never pass through here: the server reads them
// from the environment itself, as the TOML names them.
import { readFileSync, writeFileSync } from 'node:fs'

const TEMPLATE = '/etc/forevector/forevector-cloud.toml'
const RENDERED = '/tmp/forevector-cloud.toml'
// A value lands inside a TOML string or as a bare number or boolean, so it may not end either.
const SAFE_VALUE = /^[^"\\\n\r]*$/

function render(template, environment) {
  const kept = []
  let skipping = null
  for (const line of template.split('\n')) {
    const opening = /^#\s*@if\s+([A-Z0-9_]+)\s*$/.exec(line)
    if (opening) {
      if (skipping !== null) throw new Error('forevector-cloud.toml: @if blocks do not nest')
      skipping = !environment[opening[1]]
      continue
    }
    if (/^#\s*@end\s*$/.test(line)) {
      skipping = null
      continue
    }
    if (!skipping) kept.push(/^\s*#/.test(line) ? line : fill(line, environment))
  }
  return kept.join('\n')
}

function fill(line, environment) {
  return line.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name) => {
    const value = environment[name]
    if (value === undefined || value === '') {
      throw new Error(`forevector-cloud.toml needs ${name}; set it in .env`)
    }
    if (!SAFE_VALUE.test(value)) throw new Error(`${name} may not contain quotes or line breaks`)
    return value
  })
}

writeFileSync(RENDERED, render(readFileSync(TEMPLATE, 'utf8'), process.env), { mode: 0o600 })
// compose.yml passes every optional setting, empty when .env leaves it out; the server reads an
// empty value as one that was given, so those are taken away.
for (const [name, value] of Object.entries(process.env)) {
  if (value === '') Reflect.deleteProperty(process.env, name)
}
// The server reads TOMADORA_CLOUD_CONFIG first; OPENPENCIL_CLOUD_CONFIG serves older images.
process.env.TOMADORA_CLOUD_CONFIG = RENDERED
process.env.OPENPENCIL_CLOUD_CONFIG = RENDERED
await import('/app/server.mjs')

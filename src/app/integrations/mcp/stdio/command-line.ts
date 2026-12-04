/**
 * Forevector: a stdio MCP server's arguments and variables as a person types them, and its
 * command line as the approval shows it. No shell reads it: quotes only keep a word with spaces
 * together, and nothing is expanded.
 */

/** Words separated by whitespace; single or double quotes keep a word's spaces, `\` the next character. */
export function splitArgs(text: string): string[] {
  const words: string[] = []
  let word = ''
  let started = false
  let quote: '"' | "'" | null = null
  for (let index = 0; index < text.length; index++) {
    const char = text[index] ?? ''
    if (quote) {
      if (char === quote) quote = null
      else if (char === '\\' && quote === '"' && index + 1 < text.length) word += text[++index]
      else word += char
    } else if (char === '"' || char === "'") {
      quote = char
      started = true
    } else if (char === '\\' && index + 1 < text.length) {
      word += text[++index]
      started = true
    } else if (/\s/.test(char)) {
      if (started) words.push(word)
      word = ''
      started = false
    } else {
      word += char
      started = true
    }
  }
  if (quote) throw new Error('An argument has a quote that is never closed.')
  if (started) words.push(word)
  return words
}

/** A word as a person would type it back. */
export function quoteArg(word: string): string {
  if (word && /^[\w@%+=:,./~-]+$/.test(word)) return word
  return `'${word.replaceAll("'", `'"'"'`)}'`
}

export function commandLine(command: string, args: readonly string[]): string {
  return [command, ...args].map(quoteArg).join(' ')
}

const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

/** A line whose name is not an environment variable's. */
export class EnvNameError extends Error {
  constructor(readonly variable: string) {
    super(`"${variable}" is not an environment variable name.`)
    this.name = 'EnvNameError'
  }
}

/** `NAME=value` lines; blank lines and lines starting with `#` are skipped. */
export function parseEnv(text: string): Record<string, string> {
  const env: Record<string, string> = {}
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim()
    if (!line || line.startsWith('#')) continue
    const equals = line.indexOf('=')
    const name = (equals === -1 ? line : line.slice(0, equals)).trim()
    if (!ENV_NAME.test(name)) throw new EnvNameError(name)
    env[name] = equals === -1 ? '' : line.slice(equals + 1).trim()
  }
  return env
}

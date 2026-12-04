/**
 * Forevector: the sandbox a script layer runs in, the Code panel's own
 * (`src/app/code/sandbox/evaluate.ts`), loaded the first time a script runs: a session that never
 * runs one never loads its compiler and frame.
 */
import type { DesignJSXSandboxResult } from '@/app/code/sandbox/types'

/** Runs `source` in the sandbox, `prelude` on its first line before it. */
export async function runInSandbox(
  source: string,
  prelude: string
): Promise<DesignJSXSandboxResult> {
  const { evaluateDesignJSX } = await import('@/app/code/sandbox/evaluate')
  return evaluateDesignJSX(source, {}, prelude)
}

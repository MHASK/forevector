import { tool } from 'ai'
import { isPlainObject } from 'es-toolkit'

import { graphFromPageSnapshot } from '@onnich/core'
import {
  registerComponentCatalog,
  isAtomicTool,
  toolsToAI,
  type AIAdapterOptions
} from '@onnich/core/tools'

import {
  currentRun,
  EDITOR_RUN_LANE,
  markRunWork,
  runBaseline,
  runPageId,
  stepBudget,
  takeRunUndoNote
} from '@/app/ai/reply/run'
import { makeFigmaFromStore } from '@/app/automation/bridge/figma-factory'
import { recordToolCompleted, type AIDiagnosticContext } from '@/app/diagnostics/events/ai'
import type { EditorStore } from '@/app/editor/active-store'
import { runInLane } from '@/app/forevector/work/agent/lanes'
import { useLibraryService } from '@/app/libraries'

import { aiToolDefinitions } from './catalog'
import { runEditorTool } from './runner'

export {
  currentRun,
  didHitStepLimit,
  endRun,
  markRunPreview,
  recordStep,
  runAgentId,
  runPageId,
  runUndoEntries,
  startRun
} from '@/app/ai/reply/run'

/**
 * A result with the run's note about edits the user undid meanwhile, so the model does not
 * build on them; other results stay as they are.
 */
function withUndoNote(result: unknown, note: string): unknown {
  if (!note) return result
  return isPlainObject(result) ? { ...result, undoNote: note } : { result, undoNote: note }
}

export function createAITools(
  store: EditorStore,
  diagnosticContext?: AIDiagnosticContext,
  encodeModelImage?: AIAdapterOptions['encodeModelImage'],
  // The chat's lane in the document, its own run beside other chats' (`reply/run.ts`).
  lane = EDITOR_RUN_LANE
) {
  const libraryService = useLibraryService()
  libraryService.bindEditor(store)
  registerComponentCatalog(store.graph, libraryService)

  return toolsToAI(
    aiToolDefinitions,
    {
      getFigma: () => {
        // The agent pages, selects, and scrolls in the run's own view, never the person's.
        const figma = makeFigmaFromStore(
          store,
          runPageId(store, lane),
          undefined,
          currentRun(store, lane).view
        )
        figma.changeBaseline = (pageId) => {
          const baseline = runBaseline(store, pageId, lane)
          return baseline ? graphFromPageSnapshot(store.graph, baseline) : null
        }
        return figma
      },
      executeTool: async (def, figma, args, { toolCallId }) => {
        // The call belongs to the reply that made it, even if a later one starts meanwhile.
        const run = currentRun(store, lane)
        // A task run's edit keeps out of frames other agents hold (`agent/lanes.ts`).
        const result = await runInLane(
          store,
          lane,
          def.name,
          args,
          () => figma,
          (allowed) =>
            runEditorTool({ store, figma, def, args: allowed, reply: { run, toolCallId } })
        )
        return withUndoNote(result, takeRunUndoNote(store, currentRun(store, lane)))
      },
      onAfterExecute: (def) => {
        if (def.mutates && !isAtomicTool(def)) store.requestRender()
      },
      onFlashNodes: (nodeIds) => {
        markRunWork(store, nodeIds, lane)
        store.renderer?.aiClearActive()
        if (nodeIds.length > 0) {
          store.aiFlashDone(nodeIds)
        }
      },
      onToolLog: (entry) => {
        recordToolCompleted(
          {
            tool: entry.tool,
            durationMs: entry.durationMs,
            mutates: entry.mutates,
            failed: Boolean(entry.error)
          },
          diagnosticContext,
          entry.cause
        )
      },
      getStepBudget: () => stepBudget(store, lane),
      encodeModelImage
    },
    { tool }
  )
}

export type AITools = ReturnType<typeof createAITools>

import { stat } from 'node:fs/promises'

import { fromUint8Array } from 'js-base64'
import * as v from 'valibot'

import { readInsideRoot, resolveSafePath } from '#mcp/tool/output'

interface FileInput {
  /** The argument naming a file inside the MCP root. */
  path: string
  /** The Core argument the file's bytes fill, as Base64. */
  data: string
  description: string
  /** The tool runs without either argument, as `set_video_fill` without a poster. */
  optional?: boolean
}

/**
 * The tools that also take a file inside the MCP root in place of inline data. Clients can cut a
 * long argument short, so a photo sent as Base64 may arrive incomplete; a path keeps it out of
 * the call, and the server reads the file before the app runs the tool.
 */
const FILE_INPUTS: Partial<Record<string, readonly FileInput[]>> = {
  set_image_fill: [
    {
      path: 'image_path',
      data: 'image_data',
      description:
        'PNG, JPEG, or WEBP file to fill with, absolute or relative to the MCP root. ' +
        'Use it instead of image_data for photos.'
    }
  ],
  // A clip and its poster frame, each as a file or inline.
  set_video_fill: [
    {
      path: 'video_path',
      data: 'video_data',
      description:
        'MP4, MOV, or WebM file to fill with (up to 300 MB), absolute or relative to the MCP ' +
        'root. Use it instead of video_data.'
    },
    {
      path: 'poster_path',
      data: 'poster_data',
      optional: true,
      description:
        'PNG or JPEG poster frame, absolute or relative to the MCP root, shown wherever the ' +
        'video does not play; the first frame if omitted. Use it instead of poster_data.'
    }
  ]
}

/** A tool's input with its file arguments beside the data they replace, both then optional. */
export function withFileInput(toolName: string, entries: v.ObjectEntries): v.ObjectEntries {
  let result = entries
  for (const input of FILE_INPUTS[toolName] ?? []) {
    // A tool may not take this file's data at all.
    const data = result[input.data] as v.ObjectEntries[string] | undefined
    if (!data) continue
    result = {
      ...result,
      [input.data]: v.optional(data),
      [input.path]: v.optional(v.pipe(v.string(), v.minLength(1), v.description(input.description)))
    }
  }
  return result
}

/** The arguments with each file argument replaced by the file's bytes, read inside `root`. */
export async function readFileInput(
  toolName: string,
  args: Record<string, unknown>,
  root: string,
  /** Asked before each file is read, with its canonical path. */
  consent?: (path: string) => Promise<void>
): Promise<Record<string, unknown>> {
  let result = args
  for (const input of FILE_INPUTS[toolName] ?? []) {
    result = await readOneFileInput(input, result, root, consent)
  }
  return result
}

async function readOneFileInput(
  input: FileInput,
  args: Record<string, unknown>,
  root: string,
  consent?: (path: string) => Promise<void>
): Promise<Record<string, unknown>> {
  const { [input.path]: path, ...rest } = args
  const hasData = args[input.data] !== undefined
  if (typeof path !== 'string') {
    if (hasData || input.optional) return rest
    throw new Error(`Pass ${input.path} or ${input.data}`)
  }
  if (hasData) throw new Error(`Pass ${input.path} or ${input.data}, not both`)
  // The file read is the one asked about, even if a link inside the root changes meanwhile.
  const { realPath } = await resolveSafePath(path, root)
  const { dev, ino } = await stat(realPath)
  await consent?.(realPath)
  return {
    ...rest,
    [input.data]: fromUint8Array(await readInsideRoot(realPath, root, { dev, ino }))
  }
}

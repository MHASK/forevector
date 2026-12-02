import { isValid, toUint8Array } from 'js-base64'
import * as v from 'valibot'

import { parseDataURL } from '@open-pencil/scene-graph/images'

import { videoFill, type VideoReader } from '#core/editor/clipboard/video'
import { graphOf } from '#core/figma-api/graph'
import { storeImage } from '#core/figma-api/images'
import { defineTool, nodeIdInputSchema } from '#core/tools/schema'

/**
 * Forevector: the largest clip `set_video_fill` takes, as Figma takes video files up to 300 MB.
 */
export const MAX_VIDEO_FILL_BYTES = 300 * 1024 * 1024

/**
 * What draws a clip's poster frame when a call brings none: the editor's video reader, which the
 * app registers; a host without a media decoder, such as the CLI, has none.
 */
let posterReader: VideoReader | null = null

/** Forevector: lets `set_video_fill` draw poster frames with the host's video reader. */
export function setVideoFillReader(reader: VideoReader | null): void {
  posterReader = reader
}

/** The bytes `data` carries, as Base64 or a data URL; null when it is neither. */
function mediaBytes(data: string): Uint8Array | null {
  // A data URL is never valid Base64, since its scheme ends in a colon.
  return parseDataURL(data)?.bytes ?? (isValid(data) ? toUint8Array(data) : null)
}

export const setVideoFill = defineTool({
  name: 'set_video_fill',

  description:
    'Set a video fill on a node from an MP4, MOV, or WebM clip (Base64 or a data URL, up to 300 MB), ' +
    'as Figma plays video fills. The layer shows a poster frame wherever the clip does not play ' +
    '(exports, thumbnails): poster_data, or the clip’s first frame when omitted.',
  execution: { kind: 'async', mutation: 'document' },
  input: v.strictObject({
    id: nodeIdInputSchema,
    video_data: v.pipe(
      v.string(),
      v.description('Video bytes (MP4, MOV, or WebM) as Base64 or a data URL')
    ),
    poster_data: v.optional(
      v.pipe(
        v.string(),
        v.description(
          'Poster frame (PNG or JPEG) as Base64 or a data URL; the first frame if omitted'
        )
      )
    ),
    scale_mode: v.optional(
      v.pipe(v.picklist(['FILL', 'FIT', 'CROP', 'TILE']), v.description('Video scale mode')),
      'FILL'
    )
  }),
  execute: async (figma, { id, video_data, poster_data, scale_mode }) => {
    const node = figma.getNodeById(id)
    if (!node) return { error: `Node "${id}" not found` }
    const clip = mediaBytes(video_data)
    if (!clip) return { error: 'video_data is neither valid Base64 nor a data URL' }
    if (clip.byteLength > MAX_VIDEO_FILL_BYTES) {
      return { error: 'The clip is larger than 300 MB; pass a shorter or smaller video_data' }
    }
    let poster = poster_data === undefined ? null : mediaBytes(poster_data)
    if (poster_data !== undefined && !poster) {
      return { error: 'poster_data is neither valid Base64 nor a data URL' }
    }
    let size: { width: number; height: number } | null = null
    if (!poster) {
      const info = await posterReader?.read(new Blob([clip.slice()]))
      if (!info) {
        return {
          error: posterReader
            ? 'The clip could not be decoded; pass an MP4 (H.264) or WebM video_data'
            : 'This host cannot decode video to draw a poster frame; pass poster_data (or poster_path)'
        }
      }
      poster = info.poster
      size = { width: info.width, height: info.height }
    }
    const graph = graphOf(figma)
    const fill = {
      ...videoFill(storeImage(graph, poster), storeImage(graph, clip)),
      imageScaleMode: scale_mode
    }
    graph.updateNode(node.id, { fills: [fill] })
    return {
      id,
      videoHash: fill.videoHash,
      imageHash: fill.imageHash,
      scaleMode: scale_mode,
      ...(size && { videoSize: size })
    }
  }
})

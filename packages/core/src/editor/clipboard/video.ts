import type { Fill } from '@open-pencil/scene-graph'

import { TRANSPARENT } from '#core/constants'

/**
 * Forevector: what a host reads from a video clip before it is placed: its size in pixels, its
 * length, and its first frame, which the layer shows wherever the clip does not play, as Figma
 * shows a video's poster frame.
 */
export interface VideoClipInfo {
  width: number
  height: number
  /** The clip's length in seconds. */
  duration: number
  /** The clip's first frame as a PNG. */
  poster: Uint8Array
}

/**
 * Forevector: reads video clips, which takes a browser's media decoder; an editor without one
 * leaves dropped and placed clips out. A clip the host refuses, such as one past its size limit,
 * reads as null.
 */
export interface VideoReader {
  read(clip: Blob): Promise<VideoClipInfo | null>
}

/** Forevector: a VIDEO paint that plays the clip `videoHash` and shows `imageHash` where it does not. */
export function videoFill(imageHash: string, videoHash: string): Fill {
  return {
    type: 'VIDEO',
    imageHash,
    videoHash,
    imageScaleMode: 'FILL',
    color: TRANSPARENT,
    opacity: 1,
    visible: true
  }
}

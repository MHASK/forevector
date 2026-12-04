/**
 * Forevector: Remove background through the person's own fal or Recraft key, shaped as the
 * vectorization services are (`src/app/editor/vectorize/providers.ts`): one deadline over each
 * request and its body, bounded bodies, the desktop's native fetch, and results downloaded only
 * from the service's own HTTPS hosts. Both are asked for PNG, which Figma reads and WebP is not.
 */
import * as v from 'valibot'

import { IS_TAURI } from '@open-pencil/core/constants'
import { readBoundedBody } from '@open-pencil/core/io/remote'
import {
  imageDataURL,
  imageHeader,
  imageMimeType,
  parseDataURL
} from '@open-pencil/scene-graph/images'
import { MINUTE_MS, SECOND_MS } from '@open-pencil/std/timing'

import { tauriFetch } from '@/app/tauri/http'

import {
  BackgroundAuthError,
  BackgroundTimeoutError,
  type BackgroundService,
  type BackgroundServiceID
} from './types'

/** A large image through fal's heavier model takes most of a minute. */
const REQUEST_TIMEOUT_MS = 2 * MINUTE_MS
const NATIVE_TIMEOUT_GRACE_MS = SECOND_MS
/** The largest image sent, as both services take it. */
export const MAX_SOURCE_BYTES = 25 * 1024 * 1024
/** The largest result taken, a 4096 × 4096 PNG with room to spare. */
const MAX_RESULT_BYTES = 64 * 1024 * 1024
const MAX_API_RESPONSE_BYTES = 1024 * 1024
/** fal answers with the image inline, as a Base64 data URL inside its JSON. */
const MAX_INLINE_RESPONSE_BYTES = Math.ceil((MAX_RESULT_BYTES * 4) / 3) + MAX_API_RESPONSE_BYTES
const ERROR_DETAIL_BYTES = 4096
const ERROR_DETAIL_CHARS = 500

const FAL_URL = 'https://fal.run/fal-ai/birefnet'
const RECRAFT_URL = 'https://external.api.recraft.ai/v1/images/removeBackground'

/** Where each service serves the images it links to. */
const ASSET_HOSTS: Record<BackgroundServiceID, readonly string[]> = {
  fal: ['fal.media', 'fal.run', 'fal.ai'],
  recraft: ['recraft.ai']
}

interface BackgroundResponse {
  ok: boolean
  status: number
  url: string
  bytes: Uint8Array
}

/** One deadline over the request and its body, as a stalled body would otherwise hang the layer. */
async function backgroundFetch(
  input: string,
  init: RequestInit,
  maxResponseBytes: number,
  sizeError: string
): Promise<BackgroundResponse> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)
  try {
    const requestInit = { ...init, signal: controller.signal }
    const response = await (IS_TAURI
      ? tauriFetch(
          input,
          requestInit,
          maxResponseBytes,
          REQUEST_TIMEOUT_MS + NATIVE_TIMEOUT_GRACE_MS
        )
      : fetch(input, requestInit))
    const bytes = response.ok
      ? await readBoundedBody(response, maxResponseBytes, { sizeError })
      : await readBoundedBody(response, ERROR_DETAIL_BYTES, { sizeError }).catch(
          () => new Uint8Array()
        )
    if (controller.signal.aborted) throw new BackgroundTimeoutError()
    return { ok: response.ok, status: response.status, url: response.url, bytes }
  } catch (error) {
    if (controller.signal.aborted) throw new BackgroundTimeoutError()
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

function responseText(response: BackgroundResponse): string {
  return new TextDecoder().decode(response.bytes)
}

function failure(name: string, response: BackgroundResponse): Error {
  const detail = responseText(response).trim().slice(0, ERROR_DETAIL_CHARS)
  return new Error(
    detail
      ? `${name} could not remove the background (${response.status}): ${detail}`
      : `${name} could not remove the background (${response.status})`
  )
}

function checkAnswer(name: string, response: BackgroundResponse): void {
  if (response.ok) return
  if (response.status === 401 || response.status === 403) throw new BackgroundAuthError(name)
  throw failure(name, response)
}

/** Where a service's answer says its image is: an `image` with a `url`, as both write it. */
const imageAnswerSchema = v.object({
  image: v.object({ url: v.pipe(v.string(), v.minLength(1)) })
})

function answerImageURL(name: string, response: BackgroundResponse): string {
  const parsed = v.safeParse(
    v.pipe(v.string(), v.parseJson(), imageAnswerSchema),
    responseText(response)
  )
  if (!parsed.success) throw new Error(`${name} returned no image`)
  return parsed.output.image.url
}

export function validateBackgroundAssetURL(serviceID: BackgroundServiceID, rawURL: string): URL {
  const url = new URL(rawURL)
  const hostname = url.hostname.toLowerCase()
  const trusted = ASSET_HOSTS[serviceID].some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`)
  )
  if (url.protocol !== 'https:' || !trusted) {
    throw new Error('Background removal returned an untrusted download URL')
  }
  return url
}

/** The bytes, refused unless they are an image. */
function imageBytes(name: string, bytes: Uint8Array): Uint8Array {
  if (!imageHeader(bytes)) throw new Error(`${name} returned no image`)
  return bytes
}

/** The result an answer points at: inline as a data URL, or downloaded from the service's host. */
async function resultImage(service: BackgroundService, rawURL: string): Promise<Uint8Array> {
  if (rawURL.startsWith('data:')) {
    const inline = parseDataURL(rawURL)
    if (!inline) throw new Error(`${service.name} returned no image`)
    return imageBytes(service.name, inline.bytes)
  }
  const url = validateBackgroundAssetURL(service.id, rawURL)
  let response: BackgroundResponse
  try {
    response = await backgroundFetch(
      url.href,
      { credentials: 'omit', redirect: 'error' },
      MAX_RESULT_BYTES,
      'The image without its background is too large'
    )
  } catch (error) {
    if (error instanceof BackgroundTimeoutError) throw error
    throw new Error('The image without its background could not be downloaded. Try again.')
  }
  if (!response.ok) throw new Error(`Failed to download the result (${response.status})`)
  if (response.url) validateBackgroundAssetURL(service.id, response.url)
  return imageBytes(service.name, response.bytes)
}

function checkSource(image: Uint8Array): void {
  if (image.byteLength > MAX_SOURCE_BYTES) {
    throw new Error('Image is too large to remove its background')
  }
}

const fal: BackgroundService = {
  id: 'fal',
  name: 'fal.ai',
  async removeBackground(image, apiKey) {
    checkSource(image)
    const response = await backgroundFetch(
      FAL_URL,
      {
        method: 'POST',
        headers: { Authorization: `Key ${apiKey}`, 'Content-Type': 'application/json' },
        // Inline, so the result comes back in this answer and stays out of the request history.
        body: JSON.stringify({
          image_url: imageDataURL(image),
          output_format: 'png',
          sync_mode: true
        }),
        credentials: 'omit',
        redirect: 'error'
      },
      MAX_INLINE_RESPONSE_BYTES,
      'fal.ai response is too large'
    )
    checkAnswer(fal.name, response)
    return resultImage(fal, answerImageURL(fal.name, response))
  }
}

const recraft: BackgroundService = {
  id: 'recraft',
  name: 'Recraft',
  async removeBackground(image, apiKey) {
    checkSource(image)
    const form = new FormData()
    const payload = image.buffer.slice(
      image.byteOffset,
      image.byteOffset + image.byteLength
    ) as ArrayBuffer
    form.append('file', new Blob([payload], { type: imageMimeType(image) }), 'image')
    form.append('image_format', 'png')
    const response = await backgroundFetch(
      RECRAFT_URL,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}` },
        body: form,
        credentials: 'omit',
        redirect: 'error'
      },
      MAX_API_RESPONSE_BYTES,
      'Recraft response is too large'
    )
    checkAnswer(recraft.name, response)
    return resultImage(recraft, answerImageURL(recraft.name, response))
  }
}

const services: Record<BackgroundServiceID, BackgroundService> = { fal, recraft }

export function getBackgroundService(id: BackgroundServiceID): BackgroundService {
  return services[id]
}

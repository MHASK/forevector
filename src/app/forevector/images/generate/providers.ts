/**
 * Forevector: the image services Generate image and `generate_image` send prompts to, each with
 * the person's own key. Every request has one deadline for its whole answer, reads a bounded
 * body, and is checked against the shape the service documents; a picture a service links to is
 * fetched only over https from that service's own hosts.
 */
import { isValid, toUint8Array } from 'js-base64'
import * as v from 'valibot'

import { IS_TAURI } from '@open-pencil/core/constants'
import { readBoundedBody } from '@open-pencil/core/io/remote'
import type { ImageAspect } from '@open-pencil/core/tools'
import { isRecord } from '@open-pencil/std/records'
import {
  DEADLINE_MS,
  isDeadline,
  MINUTE_MS,
  SECOND_MS,
  withDeadline
} from '@open-pencil/std/timing'

import { tauriFetch } from '@/app/tauri/http'

import {
  DEFAULT_GOOGLE_IMAGE_MODEL,
  ImageGenerationAuthError,
  ImageGenerationTimeoutError,
  type GoogleImageModelID,
  type ImageProvider,
  type ImageProviderDefinition,
  type ImageProviderID
} from './types'

/** A service works on a picture before it answers; the largest take a minute or more. */
const GENERATE_DEADLINE_MS = 2 * MINUTE_MS
/** The desktop's request runs a little longer than ours, so ours answers first. */
const NATIVE_GRACE_MS = SECOND_MS
/** A picture as Base64 in JSON, or a linked one, at the largest sizes the services make. */
const MAX_ANSWER_BYTES = 32 * 1024 * 1024
/** How much of a refusal's body its message quotes. */
const FAILURE_BYTES = 4096
const FAILURE_CHARS = 300

export const IMAGE_PROVIDER_DEFINITIONS: readonly ImageProviderDefinition[] = [
  {
    id: 'openai',
    name: 'OpenAI',
    keySource: 'models',
    keyURL: 'https://platform.openai.com/api-keys'
  },
  {
    id: 'google',
    name: 'Google',
    keySource: 'models',
    keyURL: 'https://aistudio.google.com/apikey'
  },
  {
    id: 'recraft',
    name: 'Recraft',
    keySource: 'integrations',
    keyURL: 'https://www.recraft.ai/profile/api'
  },
  { id: 'fal', name: 'fal.ai', keySource: 'integrations', keyURL: 'https://fal.ai/dashboard/keys' }
]

export function imageProviderDefinition(id: ImageProviderID): ImageProviderDefinition {
  const found = IMAGE_PROVIDER_DEFINITIONS.find((definition) => definition.id === id)
  if (!found) throw new Error(`Unknown image service ${id}`)
  return found
}

interface ServiceAnswer {
  ok: boolean
  status: number
  /** Where the answer came from, after any redirect a native request followed. */
  url: string
  body: Uint8Array
}

/**
 * Sends one request and reads its whole answer under one deadline: a browser's fetch settles on
 * the headers, so a service that stalls in the body would otherwise hold the request open. A
 * refusal's body is read only as far as its message needs.
 */
async function serviceRequest(
  provider: string,
  url: string,
  init: RequestInit,
  deadlineMs = GENERATE_DEADLINE_MS
): Promise<ServiceAnswer> {
  try {
    return await withDeadline(deadlineMs, async (signal) => {
      const request: RequestInit = { ...init, signal, credentials: 'omit', redirect: 'error' }
      const response = IS_TAURI
        ? await tauriFetch(url, request, MAX_ANSWER_BYTES, deadlineMs + NATIVE_GRACE_MS)
        : await fetch(url, request)
      const body = response.ok
        ? await readBoundedBody(response, MAX_ANSWER_BYTES, {
            sizeError: `${provider} answered with more than a picture's worth of data`
          })
        : await readBoundedBody(response, FAILURE_BYTES).catch(() => new Uint8Array())
      return { ok: response.ok, status: response.status, url: response.url, body }
    })
  } catch (error) {
    if (isDeadline(error)) throw new ImageGenerationTimeoutError(provider)
    throw error
  }
}

const textOf = (answer: ServiceAnswer) => new TextDecoder().decode(answer.body)

/** The message a refusal carries, as OpenAI, Google, Recraft, and fal.ai word theirs. */
export function refusalDetail(text: string): string {
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson()), text)
  const record = parsed.success && isRecord(parsed.output) ? parsed.output : null
  const nested = record && isRecord(record.error) ? record.error.message : undefined
  const detail = [nested, record?.error, record?.detail, record?.message, record?.code].find(
    (value): value is string => typeof value === 'string' && value.trim() !== ''
  )
  return (detail ?? text).trim().slice(0, FAILURE_CHARS)
}

function refused(provider: string, answer: ServiceAnswer): Error {
  const detail = refusalDetail(textOf(answer))
  return new Error(
    detail
      ? `${provider} refused the request (${answer.status}): ${detail}`
      : `${provider} refused the request (${answer.status})`
  )
}

/** The answer's JSON in the shape `schema` describes, or a failure naming the service. */
function answerOf<S extends v.GenericSchema>(
  provider: string,
  answer: ServiceAnswer,
  schema: S
): v.InferOutput<S> {
  const parsed = v.safeParse(v.pipe(v.string(), v.parseJson(), schema), textOf(answer))
  if (!parsed.success) throw new Error(`${provider} answered without a picture`)
  return parsed.output
}

function base64Picture(provider: string, data: string): Uint8Array {
  if (!isValid(data)) throw new Error(`${provider} sent a picture that could not be read`)
  return toUint8Array(data)
}

/** Where each service that links to its pictures serves them. */
const PICTURE_HOSTS: Partial<Record<ImageProviderID, readonly string[]>> = {
  recraft: ['recraft.ai'],
  fal: ['fal.media', 'fal.run', 'fal.ai']
}

/** `raw` when it is an https address on one of `id`'s own hosts; a failure otherwise. */
export function trustedPictureURL(id: ImageProviderID, raw: string): URL {
  const url = URL.canParse(raw) ? new URL(raw) : null
  const host = url?.hostname.toLowerCase() ?? ''
  const trusted = (PICTURE_HOSTS[id] ?? []).some(
    (suffix) => host === suffix || host.endsWith(`.${suffix}`)
  )
  if (url?.protocol !== 'https:' || !trusted) {
    throw new Error(`${imageProviderDefinition(id).name} linked to a picture somewhere else`)
  }
  return url
}

async function downloadPicture(id: ImageProviderID, raw: string): Promise<Uint8Array> {
  const { name } = imageProviderDefinition(id)
  const url = trustedPictureURL(id, raw)
  const answer = await serviceRequest(name, url.href, { method: 'GET' }, DEADLINE_MS.transfer)
  if (!answer.ok) throw new Error(`Could not download the picture from ${name} (${answer.status})`)
  if (answer.url) trustedPictureURL(id, answer.url)
  return answer.body
}

/** Throws the service's refusal, the key's first: a refused key sends the person to Settings. */
function checkAnswer(provider: string, answer: ServiceAnswer, authStatuses: number[]): void {
  if (answer.ok) return
  if (authStatuses.includes(answer.status)) throw new ImageGenerationAuthError(provider)
  throw refused(provider, answer)
}

const jsonPost = (headers: Record<string, string>, body: unknown): RequestInit => ({
  method: 'POST',
  headers: { ...headers, 'Content-Type': 'application/json' },
  body: JSON.stringify(body)
})

/** OpenAI's GPT Image makes three shapes: square, landscape, and portrait. */
const OPENAI_SIZES: Record<ImageAspect, string> = {
  '1:1': '1024x1024',
  '4:3': '1536x1024',
  '3:2': '1536x1024',
  '16:9': '1536x1024',
  '3:4': '1024x1536',
  '2:3': '1024x1536',
  '9:16': '1024x1536'
}

const openaiAnswerSchema = v.object({
  data: v.pipe(v.array(v.object({ b64_json: v.pipe(v.string(), v.minLength(1)) })), v.minLength(1))
})

const openai: ImageProvider = {
  ...imageProviderDefinition('openai'),
  maxPromptLength: 32_000,
  async generate(prompt, aspect, apiKey) {
    const answer = await serviceRequest(
      openai.name,
      'https://api.openai.com/v1/images/generations',
      jsonPost(
        { Authorization: `Bearer ${apiKey}` },
        { model: 'gpt-image-1', prompt, size: OPENAI_SIZES[aspect], n: 1 }
      )
    )
    checkAnswer(openai.name, answer, [401])
    const [picture] = answerOf(openai.name, answer, openaiAnswerSchema).data
    return base64Picture(openai.name, picture.b64_json)
  }
}

const GOOGLE = imageProviderDefinition('google').name

/** Asks Google's Gemini API for `model`'s `method`; a key Google refuses is an auth failure. */
async function googleRequest(
  model: GoogleImageModelID,
  method: 'generateContent' | 'predict',
  body: unknown,
  apiKey: string
): Promise<ServiceAnswer> {
  const answer = await serviceRequest(
    GOOGLE,
    `https://generativelanguage.googleapis.com/v1beta/models/${model}:${method}`,
    jsonPost({ 'x-goog-api-key': apiKey }, body)
  )
  // Google answers a key it does not know with a 400 that says so.
  if (!answer.ok && textOf(answer).includes('API_KEY_INVALID')) {
    throw new ImageGenerationAuthError(GOOGLE)
  }
  checkAnswer(GOOGLE, answer, [401, 403])
  return answer
}

/** A prompt Google's safety filter stops comes back with no picture rather than a refusal. */
function googlePicture(picture: string | undefined): Uint8Array {
  if (!picture) throw new Error(`${GOOGLE} made no picture for this prompt`)
  return base64Picture(GOOGLE, picture)
}

const geminiAnswerSchema = v.object({
  candidates: v.optional(
    v.array(
      v.object({
        content: v.optional(
          v.object({
            parts: v.optional(
              v.array(
                v.object({ inlineData: v.optional(v.object({ data: v.optional(v.string()) })) })
              ),
              () => []
            )
          })
        )
      })
    ),
    () => []
  )
})

/**
 * Gemini 2.5 Flash Image (`models/gemini-2.5-flash-image:generateContent`), Google's default,
 * which more keys reach than Imagen. It is asked for a picture only, in every shape Generate
 * image offers.
 */
const googleGemini: ImageProvider = {
  ...imageProviderDefinition('google'),
  maxPromptLength: 4_000,
  async generate(prompt, aspect, apiKey) {
    const answer = await googleRequest(
      'gemini-2.5-flash-image',
      'generateContent',
      {
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseModalities: ['IMAGE'], imageConfig: { aspectRatio: aspect } }
      },
      apiKey
    )
    const parts = answerOf(GOOGLE, answer, geminiAnswerSchema).candidates.flatMap(
      (candidate) => candidate.content?.parts ?? []
    )
    return googlePicture(parts.find((part) => part.inlineData?.data)?.inlineData?.data)
  }
}

/** Imagen takes five shapes; 3:2 and 2:3 go to the nearest of them. */
const IMAGEN_ASPECTS: Record<ImageAspect, string> = {
  '1:1': '1:1',
  '4:3': '4:3',
  '3:2': '4:3',
  '16:9': '16:9',
  '3:4': '3:4',
  '2:3': '3:4',
  '9:16': '9:16'
}

const imagenAnswerSchema = v.object({
  predictions: v.optional(
    v.array(v.object({ bytesBase64Encoded: v.optional(v.string()) })),
    () => []
  )
})

/**
 * Imagen 4 through the Gemini API (`models/imagen-4.0-generate-001:predict`), which takes the
 * picture's shape as its own setting; Google bills it to the key's paid tier.
 */
const googleImagen: ImageProvider = {
  ...imageProviderDefinition('google'),
  maxPromptLength: 4_000,
  async generate(prompt, aspect, apiKey) {
    const answer = await googleRequest(
      'imagen-4.0-generate-001',
      'predict',
      {
        instances: [{ prompt }],
        parameters: { sampleCount: 1, aspectRatio: IMAGEN_ASPECTS[aspect] }
      },
      apiKey
    )
    const predictions = answerOf(GOOGLE, answer, imagenAnswerSchema).predictions
    return googlePicture(predictions.find((item) => item.bytesBase64Encoded)?.bytesBase64Encoded)
  }
}

const RECRAFT_SIZES: Record<ImageAspect, string> = {
  '1:1': '1024x1024',
  '4:3': '1365x1024',
  '3:4': '1024x1365',
  '3:2': '1536x1024',
  '2:3': '1024x1536',
  '16:9': '1820x1024',
  '9:16': '1024x1820'
}

const linkedPictureSchema = v.object({ url: v.pipe(v.string(), v.minLength(1)) })
const recraftAnswerSchema = v.object({
  data: v.pipe(v.array(linkedPictureSchema), v.minLength(1))
})

const recraft: ImageProvider = {
  ...imageProviderDefinition('recraft'),
  maxPromptLength: 1_000,
  async generate(prompt, aspect, apiKey) {
    const answer = await serviceRequest(
      recraft.name,
      'https://external.api.recraft.ai/v1/images/generations',
      jsonPost(
        { Authorization: `Bearer ${apiKey}` },
        { prompt, size: RECRAFT_SIZES[aspect], n: 1, response_format: 'url' }
      )
    )
    checkAnswer(recraft.name, answer, [401, 403])
    const [picture] = answerOf(recraft.name, answer, recraftAnswerSchema).data
    return downloadPicture(recraft.id, picture.url)
  }
}

/** FLUX's named shapes, and a size of its own for 3:2 and 2:3, which it has no name for. */
const FAL_SIZES: Record<ImageAspect, string | { width: number; height: number }> = {
  '1:1': 'square_hd',
  '4:3': 'landscape_4_3',
  '3:4': 'portrait_4_3',
  '16:9': 'landscape_16_9',
  '9:16': 'portrait_16_9',
  '3:2': { width: 1536, height: 1024 },
  '2:3': { width: 1024, height: 1536 }
}

const falAnswerSchema = v.object({
  images: v.pipe(v.array(linkedPictureSchema), v.minLength(1))
})

/** FLUX.1 [schnell] on fal.ai, which answers in seconds. */
const fal: ImageProvider = {
  ...imageProviderDefinition('fal'),
  maxPromptLength: 4_000,
  async generate(prompt, aspect, apiKey) {
    const answer = await serviceRequest(
      fal.name,
      'https://fal.run/fal-ai/flux/schnell',
      jsonPost(
        { Authorization: `Key ${apiKey}` },
        { prompt, image_size: FAL_SIZES[aspect], num_images: 1, enable_safety_checker: true }
      )
    )
    checkAnswer(fal.name, answer, [401, 403])
    const [picture] = answerOf(fal.name, answer, falAnswerSchema).images
    return downloadPicture(fal.id, picture.url)
  }
}

const providers: Record<ImageProviderID, ImageProvider> = {
  openai,
  google: googleGemini,
  recraft,
  fal
}

const googleModels: Record<GoogleImageModelID, ImageProvider> = {
  'gemini-2.5-flash-image': googleGemini,
  'imagen-4.0-generate-001': googleImagen
}

/** The service `id`; for Google, the one that makes pictures with `googleModel`. */
export function getImageProvider(
  id: ImageProviderID,
  googleModel: GoogleImageModelID = DEFAULT_GOOGLE_IMAGE_MODEL
): ImageProvider {
  return id === 'google' ? googleModels[googleModel] : providers[id]
}

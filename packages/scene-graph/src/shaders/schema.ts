import * as v from 'valibot'

/** One effect of a shader preset, as the `shaders` library names it, with the effects it holds. */
export interface ShaderComponent {
  type: string
  id?: string
  props?: Record<string, unknown>
  children?: ShaderComponent[]
}

const shaderComponentSchema: v.GenericSchema<unknown, ShaderComponent> = v.object({
  type: v.pipe(v.string(), v.nonEmpty(), v.maxLength(100)),
  id: v.optional(v.string()),
  props: v.optional(v.record(v.string(), v.unknown())),
  children: v.optional(v.array(v.lazy(() => shaderComponentSchema)))
})

/**
 * A shader as the `shaders` library describes it and shaders.com exports it: a tree of effects,
 * drawn first to last.
 */
export const shaderPresetSchema = v.object({
  components: v.pipe(v.array(shaderComponentSchema), v.minLength(1)),
  structureVersion: v.optional(v.number())
})

export type ShaderPreset = v.InferOutput<typeof shaderPresetSchema>

/**
 * A paint that draws a shader. The paint itself is an image fill of the shader's still frame, so
 * every format and renderer that reads images shows it; this entry says which image it is, the
 * preset that draws it, and the layer size and preset the frame was rendered for, which is
 * missing until it is first rendered.
 */
export const shaderPaintSchema = v.object({
  image: v.pipe(v.string(), v.nonEmpty()),
  preset: shaderPresetSchema,
  frame: v.optional(
    v.object({
      width: v.pipe(v.number(), v.finite(), v.minValue(0)),
      height: v.pipe(v.number(), v.finite(), v.minValue(0)),
      /** The preset's key (`stillContentKey`) when the frame was rendered. */
      preset: v.pipe(v.string(), v.nonEmpty())
    })
  )
})

export type ShaderPaint = v.InferOutput<typeof shaderPaintSchema>

// Forevector: shader effects (`./effects`), as `.fig` plugin data and outside input keep them.
const shaderEffectValueSchema = v.union([
  v.pipe(v.number(), v.finite()),
  v.object({
    r: v.pipe(v.number(), v.finite()),
    g: v.pipe(v.number(), v.finite()),
    b: v.pipe(v.number(), v.finite()),
    a: v.pipe(v.number(), v.finite())
  })
])

/**
 * A shader effect's settings. A kind this build does not draw is kept as written, so a file from
 * a newer one keeps it; settings that are neither a number nor a colour are dropped.
 */
export const shaderEffectParamsSchema = v.object({
  kind: v.pipe(v.string(), v.nonEmpty(), v.maxLength(64)),
  values: v.pipe(
    v.record(v.string(), v.unknown()),
    v.transform((values) =>
      Object.fromEntries(
        Object.entries(values).flatMap(([key, value]) => {
          const parsed = v.safeParse(shaderEffectValueSchema, value)
          return parsed.success ? [[key, parsed.output]] : []
        })
      )
    )
  )
})

/**
 * A `.fig` record's note of its layer's shader effects, which Kiwi has no effect type for: each
 * one whole, at its place among the layer's effects.
 */
export const shaderEffectsRecordSchema = v.object({
  effects: v.array(
    v.object({
      index: v.pipe(v.number(), v.integer(), v.minValue(0)),
      visible: v.boolean(),
      shader: shaderEffectParamsSchema
    })
  )
})

export type ShaderEffectsRecord = v.InferOutput<typeof shaderEffectsRecordSchema>

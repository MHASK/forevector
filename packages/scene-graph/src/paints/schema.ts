import * as v from 'valibot'

import { colorSchema } from '../color/schema'
import { finiteNumberSchema, matrixSchema, vectorSchema } from '../primitives/schema'
import type { FillType, GradientTransform, LayerFilter } from '../types'
import { LAYER_FILTER_TYPES } from './filters'

export const gradientStopSchema = v.object({ position: finiteNumberSchema, color: colorSchema })

/**
 * Forevector: a `.fig` file's note of a gradient that blends in OKLab or OKLCH. The file's paint
 * holds the sampled stops Figma draws; this keeps the author's stops and the space, and how many
 * stops were written, so a paint edited elsewhere since (its stop count changed) is read as the
 * file has it.
 */
export const gradientInterpolationRecordSchema = v.object({
  list: v.picklist(['fills', 'strokes']),
  index: v.pipe(v.number(), v.integer(), v.minValue(0)),
  mode: v.picklist(['OKLAB', 'OKLCH']),
  stops: v.pipe(v.array(gradientStopSchema), v.minLength(2)),
  drawn: v.pipe(v.number(), v.integer(), v.minValue(2))
})

export type GradientInterpolationRecord = v.InferOutput<typeof gradientInterpolationRecordSchema>

export const gradientInterpolationRecordsSchema = v.array(gradientInterpolationRecordSchema)

/** Forevector: one CSS-style layer filter, as files and scripts give it. */
export const layerFilterSchema: v.GenericSchema<unknown, LayerFilter> = v.object({
  type: v.picklist(LAYER_FILTER_TYPES),
  amount: finiteNumberSchema,
  visible: v.optional(v.boolean(), true)
})

/** A layer's filters; one invalid entry is dropped, the others kept. */
export const layerFiltersSchema: v.GenericSchema<unknown, LayerFilter[]> = v.pipe(
  v.array(v.unknown()),
  v.transform((items) =>
    items.flatMap((item) => {
      const parsed = v.safeParse(layerFilterSchema, item)
      return parsed.success ? [parsed.output] : []
    })
  )
)

/**
 * Forevector: a `.fig` file's note of a layer's filters, which Figma has no slot for. `blur` is
 * the radius of the layer blur the file was written with in place of the blur filters, so a
 * reopen takes that blur back off; one changed since stands in for them instead.
 */
export const layerFiltersRecordSchema = v.object({
  filters: layerFiltersSchema,
  blur: v.optional(v.pipe(finiteNumberSchema, v.minValue(0)))
})

export type LayerFiltersRecord = v.InferOutput<typeof layerFiltersRecordSchema>

const transformRowSchema = v.strictTuple([
  finiteNumberSchema,
  finiteNumberSchema,
  finiteNumberSchema
])

/**
 * A paint's `gradientTransform` or `imageTransform` as an author writes it, read into the matrix
 * fields: Figma's two rows of three, as its plugin API gives them, or the fields themselves. An
 * extra row, value, or field is refused rather than dropped.
 */
export const paintTransformSchema = v.union(
  [
    v.pipe(
      v.strictTuple([transformRowSchema, transformRowSchema]),
      v.transform(([[m00, m01, m02], [m10, m11, m12]]): GradientTransform => ({
        m00,
        m01,
        m02,
        m10,
        m11,
        m12
      }))
    ),
    v.strictObject(matrixSchema.entries)
  ],
  (issue) =>
    `Expected [[a, b, c], [d, e, f]] or { m00, m01, m02, m10, m11, m12 } but received ${issue.received}`
)

/** Every fill type, as a record so a type added to `FillType` fails to compile until listed. */
const FILL_TYPES = {
  SOLID: true,
  GRADIENT_LINEAR: true,
  GRADIENT_RADIAL: true,
  GRADIENT_ANGULAR: true,
  GRADIENT_DIAMOND: true,
  IMAGE: true,
  VIDEO: true,
  PATTERN: true,
  NOISE: true,
  CUSTOM: true
} as const satisfies Record<FillType, true>

/**
 * A fill as data from outside the process, such as a collaborator's, can hold it: the fields a
 * renderer reads without checking are checked, and the rest pass through as they are.
 */
export const fillSchema = v.looseObject({
  type: v.picklist(Object.keys(FILL_TYPES) as FillType[]),
  color: colorSchema,
  opacity: finiteNumberSchema,
  visible: v.boolean(),
  gradientStops: v.optional(v.array(gradientStopSchema)),
  gradientTransform: v.optional(matrixSchema),
  gradientInterpolation: v.optional(v.picklist(['SRGB', 'OKLAB', 'OKLCH'])),
  imageTransform: v.optional(matrixSchema),
  patternSpacing: v.optional(vectorSchema),
  noiseSize: v.optional(vectorSchema)
})

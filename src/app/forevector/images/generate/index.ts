/**
 * Forevector: Generate image, from the canvas menu and for agents' `generate_image`, with the
 * person's own OpenAI, Google, Recraft, or fal.ai key and the brand kit's imagery guidance. The
 * editor loads this with the canvas menu, so it exports only what opens the dialog; the
 * services and keys load with the dialog (`use.ts`) or on an agent's first call (`generator.ts`).
 */
export { canGenerateImage, openImageGeneration, selectedImageTarget } from './open'
export { imageGenerationDialog } from './dialog'

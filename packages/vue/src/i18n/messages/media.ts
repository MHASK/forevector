import { params } from '@nanostores/i18n'

export const mediaMessageDefaults = {
  vectorization: 'Image vectorization',
  vectorizationDescription:
    'Send image layers to Recraft, fal.ai, or QuiverAI and return editable vectors. Provider charges may apply.',
  vectorizeProvider: 'Vectorization service',
  // Forevector: Remove background (forevector/images/background).
  removeBackground: 'Remove background',
  removeBackgroundDescription:
    'Cuts the subject out of an image layer and makes the rest transparent. This Mac does it on the device; fal.ai and Recraft use your own key, and provider charges may apply.',
  removeBackgroundProvider: 'Remove backgrounds with',
  removeBackgroundThisMac: 'This Mac',
  removeBackgroundThisMacHint: 'Runs on this Mac. The image never leaves the device.',
  removeBackgroundSharedKey: params('{provider} uses the same key as image vectorization.'),
  // Forevector: Generate image (forevector/images/generate).
  imageGeneration: 'Image generation',
  imageGenerationDescription:
    'Makes pictures from a prompt with OpenAI, Google, Recraft, or fal.ai, following the brand kit’s imagery guidance. Uses your own key; provider charges apply.',
  imageGenerationProvider: 'Generate images with',
  imageGenerationModel: 'Model',
  imageGenerationNeedsPaidKey: params('{model} needs a paid key.'),
  imageGenerationModelKey: params('Uses your {provider} key from Settings › Models.'),
  imageGenerationModelKeyMissing: params(
    'Add your {provider} key in Settings › Models to generate images.'
  ),
  imageGenerationServiceKeyMissing: params(
    'Add a {provider} key in Settings › Integrations › Image generation.'
  ),
  imageGenerationSharedKey:
    'Recraft and fal.ai keys are shared with vectorization and Remove background.',
  imageGenerationOpenModels: 'Open Models',
  imageGenerationTitle: 'Generate image',
  imageGenerationFillsLayer: params('Fills “{layer}” with the picture.'),
  imageGenerationNewLayer: 'Places the picture as a new image layer.',
  imageGenerationPrompt: 'Prompt',
  imageGenerationPromptPlaceholder: 'Describe the picture',
  imageGenerationFollowsBrand: 'The brand kit’s imagery guidance is added to the prompt.',
  imageGenerationService: 'Service',
  imageGenerationAspect: 'Aspect ratio',
  imageGenerationBrandRatios: 'Brand kit',
  imageGenerationGenerate: 'Generate',
  imageGenerationWorking: 'Generating…',
  stockPhotos: 'Stock photos',
  webSearch: 'Web search',
  webSearchDescription:
    'With your own Exa key, the AI agent and agents using Tomadora’s tools can search the web with any model, and Exa bills you instead of using Cloud credits.',
  pexelsAPIKey: 'Pexels API Key (stock photos)',
  unsplashAccessKey: 'Unsplash Access Key',
  stockPhotoToolOptional: 'Optional — for search_stock_photos tool',
  pexelsAlternativeOptional: 'Optional — alternative to Pexels',
  getPexelsAPIKey: 'Get free Pexels API key →',
  getUnsplashAccessKey: 'Get free Unsplash access key →',
  photoKeyWorks: params('{service} accepted this key.'),
  photoKeyRejected: params('{service} refused this key. Check that you copied all of it.'),
  unsplashKeyRejected:
    'Unsplash refused this key. Paste your app’s Access Key, not its Secret key.',
  photoKeyRateLimited: params(
    'This key has used up its {service} requests for this hour. Try again later.'
  ),
  photoKeyUnreachable: params('Couldn’t reach {service}. Check your network connection.'),
  photoKeyCheckFailed: params('{service} didn’t answer the test. Try again later.')
} as const

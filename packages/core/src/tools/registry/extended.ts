import {
  analyzeClusters,
  analyzeColors,
  analyzeOverlaps,
  analyzeSpacing,
  analyzeTypography,
  diffApply,
  diffShow,
  lint,
  lintFix
} from '#core/tools/analyze'
import { designToComponentMap, designToTokens, importDesignTokens } from '#core/tools/codegen'
import {
  addComment,
  getCommentImage,
  getComments,
  replyToComment,
  resolveComment
} from '#core/tools/comments'
import {
  createInstance,
  createPage,
  createConnectorTool,
  createShape,
  createSlice,
  createVector,
  exposeInstanceSwap,
  combineAsVariants,
  createSlot,
  fetchIconsTool,
  getBehaviour,
  importMermaid,
  importSVG,
  insertIcon,
  resetInstanceOverrides,
  searchIconsTool,
  setBehaviour,
  swapInstance
} from '#core/tools/create'
// Forevector: pictures from the image service the person chose (`#core/tools/generate-image`).
import { generateImage } from '#core/tools/generate-image'
import {
  setBlend,
  setConstraints,
  setEffects,
  setFont,
  setFontRange,
  setImageFill,
  setMinMax,
  setVideoFill
} from '#core/tools/modify'
// Forevector: a layer's prototype (Prototype tab) for agents.
import { getPrototype, setPrototype } from '#core/tools/prototype'
import {
  diffJSX,
  getComponents,
  getCurrentPage,
  getFontStatus,
  getPageTree,
  insertLibraryComponent,
  listAvailableFonts,
  listLibraries,
  listPages,
  getBounds,
  queryNodes,
  selectNodes,
  switchPage
} from '#core/tools/read'
// Forevector: reviews, which agents ask for and decide (`#core/tools/reviews`).
import { decideReviewTool, getReview, listReviews, requestReview } from '#core/tools/reviews'
import type { ToolDef } from '#core/tools/schema'
import { createSlides, getDeck, moveSlides, setAnimations, setSlides } from '#core/tools/slides'
import { createSpec, editSpec, getSpec, setSpec } from '#core/tools/specs'
import { getStatuses, setStatus } from '#core/tools/statuses'
import {
  arrangeNodes,
  cloneNodes,
  flattenNodes,
  groupNodes,
  nodeAncestors,
  nodeBindings,
  nodeReplaceWith,
  nodeToComponent,
  ungroupNodes
} from '#core/tools/structure'
// Forevector: shared styles for agents (`#core/tools/styles`).
import { applyStyle, listStyles } from '#core/tools/styles'
import {
  bindVariable,
  createCollection,
  createVariable,
  deleteCollection,
  deleteVariable,
  getCollection,
  getVariable,
  getVariableModes,
  listCollections,
  listVariables,
  setVariable,
  setVariableMode
} from '#core/tools/variables'
import {
  booleanOperation,
  exportImage,
  exportPDF,
  exportSVG,
  pathGet,
  pathSet,
  pathTransform,
  viewportGet,
  viewportSet
} from '#core/tools/vector'

/**
 * Extended tools not in CORE_TOOLS — variables, vector ops, analysis,
 * codegen, advanced structure, path manipulation, etc.
 */
export const EXTENDED_TOOLS: ToolDef[] = [
  // Read (advanced)
  getPageTree,
  getCurrentPage,
  listPages,
  selectNodes,
  queryNodes,
  getComponents,
  listLibraries,
  insertLibraryComponent,
  switchPage,
  getBounds,
  getComments,
  // Forevector: an image a comment carries, for agents to see.
  getCommentImage,
  addComment,
  replyToComment,
  resolveComment,
  // Forevector: reviews.
  requestReview,
  listReviews,
  getReview,
  decideReviewTool,
  // Specs
  createSpec,
  getSpec,
  editSpec,
  setSpec,
  getStatuses,
  setStatus,
  // Slides
  getDeck,
  createSlides,
  moveSlides,
  setSlides,
  setAnimations,
  // Forevector: prototype.
  getPrototype,
  setPrototype,
  getFontStatus,
  listAvailableFonts,
  // Create (advanced)
  createShape,
  searchIconsTool,
  insertIcon,
  fetchIconsTool,
  combineAsVariants,
  createInstance,
  exposeInstanceSwap,
  // Forevector: instance essentials.
  swapInstance,
  resetInstanceOverrides,
  createSlot,
  getBehaviour,
  setBehaviour,
  createPage,
  createVector,
  createSlice,
  createConnectorTool,
  importSVG,
  importMermaid,
  // Modify (advanced)
  setEffects,
  setFont,
  setConstraints,
  setMinMax,
  setFontRange,
  setBlend,
  setImageFill,
  // Forevector: video fills.
  setVideoFill,
  // Forevector: generated pictures.
  generateImage,
  // Structure (advanced)
  cloneNodes,
  groupNodes,
  ungroupNodes,
  flattenNodes,
  nodeToComponent,
  nodeAncestors,
  nodeBindings,
  nodeReplaceWith,
  arrangeNodes,
  // Variables
  listVariables,
  listCollections,
  getVariable,
  createVariable,
  setVariable,
  deleteVariable,
  bindVariable,
  setVariableMode,
  getVariableModes,
  getCollection,
  createCollection,
  deleteCollection,
  // Forevector: shared styles.
  listStyles,
  applyStyle,
  // Vector & export
  booleanOperation,
  pathGet,
  pathSet,
  pathTransform,
  viewportGet,
  viewportSet,
  exportSVG,
  exportPDF,
  exportImage,
  // Analyze & diff
  analyzeColors,
  analyzeTypography,
  lint,
  lintFix,
  analyzeSpacing,
  analyzeClusters,
  analyzeOverlaps,
  diffShow,
  diffApply,
  diffJSX,
  // Codegen
  designToTokens,
  importDesignTokens,
  designToComponentMap
]

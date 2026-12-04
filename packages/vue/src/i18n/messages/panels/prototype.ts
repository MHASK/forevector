import { params } from '@nanostores/i18n'

/**
 * Forevector: the right panel's Prototype tab, the connections it draws on the canvas, and the
 * player that runs a prototype. Transition styles, directions, duration and easing are the
 * `slides` namespace's.
 */
export const prototypePanelMessageDefaults = {
  tabPrototype: 'Prototype',

  interactions: 'Interactions',
  addInteraction: 'Add interaction',
  removeInteraction: 'Remove interaction',
  interactionDetails: 'Interaction details',
  trigger: 'Trigger',
  triggerOnClick: 'On click',
  triggerOnDrag: 'On drag',
  triggerWhileHovering: 'While hovering',
  triggerWhilePressing: 'While pressing',
  triggerKey: 'Key/Gamepad',
  triggerMouseEnter: 'Mouse enter',
  triggerMouseLeave: 'Mouse leave',
  triggerMouseDown: 'Mouse down',
  triggerMouseUp: 'Mouse up',
  triggerAfterDelay: 'After delay',
  delay: 'Delay',
  key: 'Key',
  pressKey: 'Press a key',

  action: 'Action',
  actionNavigate: 'Navigate to',
  actionBack: 'Back',
  actionScrollTo: 'Scroll to',
  actionUrl: 'Open link',
  actionOverlay: 'Open overlay',
  actionSwap: 'Swap overlay',
  actionClose: 'Close overlay',
  actionChangeTo: 'Change to',
  actionOther: 'Kept from the file',
  destination: 'Destination',
  url: 'Link',
  openInNewTab: 'Open in new tab',

  animation: 'Animation',
  instant: 'Instant',
  matchLayers: 'Smart animate matching layers',
  preserveScroll: 'Keep scroll position',

  overlay: 'Overlay',
  overlayPosition: 'Placement',
  positionCenter: 'Center',
  positionTopLeft: 'Top left',
  positionTopCenter: 'Top center',
  positionTopRight: 'Top right',
  positionBottomLeft: 'Bottom left',
  positionBottomCenter: 'Bottom center',
  positionBottomRight: 'Bottom right',
  positionManual: 'Manual',
  closeOnClickOutside: 'Close when clicking outside',
  overlayBackground: 'Background behind overlay',

  scrollBehavior: 'Scroll behavior',
  overflow: 'Overflow',
  overflowNone: 'No scrolling',
  overflowHorizontal: 'Horizontal',
  overflowVertical: 'Vertical',
  overflowBoth: 'Both directions',
  scrollPosition: 'Scroll position',
  scrollWithParent: 'Scroll with parent',
  scrollFixed: 'Fixed',
  scrollSticky: 'Sticky',

  flows: 'Flows',
  flowStart: 'Flow starting point',
  addFlow: 'Add flow starting point',
  removeFlow: 'Remove flow starting point',
  flowName: 'Flow name',
  flowDescription: 'Flow description',
  newFlowName: params('Flow {number}'),
  noFlows: 'Select a top-level frame to start a flow from it.',

  prototypeSettings: 'Prototype settings',
  device: 'Device',
  deviceCustom: 'Custom size',
  landscape: 'Landscape',
  background: 'Background',

  connect: 'Drag to connect',

  present: 'Present prototype',
  preview: 'Preview',
  playOptions: 'Play options',
  restart: 'Restart',
  previousFrame: 'Previous frame',
  nextFrame: 'Next frame',
  closePlayer: 'Close',
  frameCounter: params('{current} of {total}'),
  nothingToPresent: 'Add a frame to the page to present it.',
  // Forevector: a link that plays the prototype for whoever opens it (prototype/link.ts).
  copyPrototypeLink: 'Copy prototype link',
  prototypeLinkCopied: 'Prototype link copied',
  prototypeLinkNotSetUp: 'Live sharing isn’t set up yet, so the prototype has no link to share.',
  prototypeLinkServerRoom: 'This file is kept on a server. Share it with the server’s own link.'
}

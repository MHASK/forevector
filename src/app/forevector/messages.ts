/** Forevector's own interface strings (English), kept apart from upstream's i18n catalogs. */
export const fvMessages = {
  mainMenu: 'Main menu',
  backToFiles: 'Back to files',
  /** The artboard canvas (`/canvas`). */
  canvas: {
    viewCanvas: 'Canvas',
    viewFocused: 'One artboard',
    play: 'Play',
    properties: 'Properties',
    home: 'Home',
    resizeChat: 'Resize chat',
    layersPanel: 'Pages and layers',
    pages: 'Pages',
    addPage: 'Add page',
    pageName: 'Page name',
    layers: 'Layers',
    resizeLayers: 'Resize layers',
    resizePages: 'Resize pages',
    searchPages: 'Search pages',
    noPages: 'No pages match',
    renamePage: 'Rename',
    deletePage: 'Delete',
    moveToPage: 'Move to page',
    newPage: 'New page',
    hidePanel: 'Hide panel',
    showPanel: 'Show panel',
    fileName: 'File name',
    untitled: 'Untitled',
    openFolder: 'Open folder…',
    saveToFolder: 'Save to folder…',
    newCanvas: 'New canvas',
    rename: 'Rename',
    addExport: 'Add export settings',
    removeExport: 'Remove export setting',
    exportSize: 'Size',
    exportSuffix: 'Suffix',
    exportFormat: 'Format',
    exportPreview: 'Preview',
    copyAs: 'Copy as'
  },
  /** The canvas's brand kit and design system (`brand.json`). */
  brand: {
    title: 'Brand',
    panel: 'Brand kit',
    checks: 'Checks',
    colors: 'Colors',
    type: 'Type',
    voice: 'Voice and language',
    imagery: 'Imagery',
    components: 'Components',
    agents: 'Agents',
    add: 'Add',
    remove: 'Remove',
    addTag: 'Add, then press Enter',
    writeGuides: 'Write agent guides',
    startFromCanvas: 'Start from this canvas',
    startEmpty: 'Start empty',
    reload: 'Reload brand.json',
    fixWithAgent: 'Fix with agent',
    drawStates: 'Draw states with agent',
    colorName: 'Color name',
    colorRole: 'Role',
    styleName: 'Style name',
    family: 'Font family',
    size: 'Size',
    weight: 'Weight',
    summary: 'How the brand sounds',
    tone: 'Tone',
    locale: 'Language',
    readingGrade: 'Reading grade',
    rules: 'Rules',
    terms: 'Terms',
    termUse: 'Say',
    termAvoid: 'Instead of',
    banned: 'Never write',
    style: 'Style',
    imagePrompt: 'Prompt prefix',
    do: 'Do',
    dont: 'Don’t',
    ratios: 'Aspect ratios',
    sources: 'Allowed sources',
    folder: 'Save to folder',
    requireAlt: 'Require alt text',
    componentName: 'Component name',
    states: 'States',
    code: 'Code',
    story: 'Story',
    taskDesign: 'Design',
    taskImages: 'Images',
    taskCopy: 'Copy'
  },
  /** The design system workspace (Brand in the rail). */
  system: {
    title: 'Design system',
    story: {
      addState: 'Add a state',
      artboard: 'Artboard size',
      mobile: 'Mobile, 375',
      tablet: 'Tablet, 768',
      desktop: 'Desktop, 1440',
      zoomIn: 'Zoom in',
      zoomOut: 'Zoom out',
      zoomReset: 'Reset zoom',
      background: 'Change the background of the preview',
      grid: 'Apply a grid to the preview',
      viewport: 'Change the size of the preview',
      outline: 'Apply outlines to the preview',
      showOnCanvas: 'Show on canvas',
      fullscreen: 'Go full screen',
      exitFullscreen: 'Exit full screen',
      showAddons: 'Show addons',
      hideAddons: 'Hide addons',
      find: 'Find components',
      create: 'Create a new component',
      deleteComponent: 'Delete component',
      docs: 'Docs',
      stories: 'Stories',
      showCode: 'Show code',
      hideCode: 'Hide code',
      copyCode: 'Copy code',
      copied: 'Copied',
      tabs: { controls: 'Controls', variables: 'Variables', checks: 'Checks', code: 'Code' },
      backgrounds: { none: 'Clear background', light: 'light', dark: 'dark' }
    },
    pages: {
      variables: 'Variables',
      styles: 'Styles',
      components: 'Components',
      memory: 'Memory'
    },
    collections: 'Collections',
    newCollection: 'New collection',
    collectionName: 'Collection name',
    allVariables: 'All variables',
    newVariable: 'Create variable',
    variableName: 'Variable name',
    addMode: 'Add mode',
    modeName: 'Mode name',
    removeMode: 'Delete mode',
    removeVariable: 'Delete variable',
    renameVariable: 'Rename',
    search: 'Search',
    alias: 'Use a variable',
    adjust: 'Adjust',
    layers: 'Layers',
    addLayer: 'Add library',
    layerName: 'Name',
    layerSource: 'Folder or address',
    removeLayer: 'Remove library',
    writeGuides: 'Write agent guides',
    copy: 'Copy',
    download: 'Download',
    textStyles: 'Text styles',
    colorStyles: 'Colors',
    addTextStyle: 'Create text style',
    addComponent: 'Create component',
    inherited: 'Inherited from',
    showMode: 'Mode shown'
  },
  /** The canvas chat's agents. */
  agent: {
    chat: 'Chat',
    chats: 'Chats',
    backToChats: 'Chats',
    noChats: 'No chats yet',
    today: 'Today',
    earlier: 'Earlier',
    more: 'More',
    send: 'Send',
    copyCommand: 'Copy command',
    stop: 'Stop',
    newChat: 'New chat',
    hide: 'Hide chat',
    addContext: 'Add context',
    prompt: 'Prompt for the agent',
    placeholder: 'Ask for changes',
    queuePlaceholder: 'Add message to queue',
    queued: 'Queued',
    working: 'Working',
    stopped: 'Stopped',
    failed: 'The agent stopped with an error',
    exitCode: (code: number) => `exit ${code}`,
    copyLog: 'Copy log',
    edited: 'Edited',
    scrollDown: 'Scroll to the newest message',
    removeContext: 'Remove from context',
    agent: 'Agent',
    work: 'Work',
    notInstalled: 'Not installed',
    copiesCommand: 'Copies a command to run',
    selection: 'Add the selection',
    brand: 'Brand kit',
    settings: 'Agent settings',
    bridgeCommand: 'Copy bridge command',
    whatsNext: 'What’s next?',
    noBridge: (command: string) =>
      `Without the bridge, sending copies a command to run. To run agents here, start ${command} in the project folder.`,
    copied: (folder: string) => `Copied. Run it in ${folder}.`,
    steps: {
      reading: 'Reading',
      editing: 'Editing',
      searching: 'Searching',
      fetching: 'Fetching',
      running: 'Running',
      planning: 'Planning',
      delegating: 'Delegating'
    },
    groups: {
      polish: {
        title: 'Tidy and polish',
        items: [
          {
            label: 'Use the brand kit',
            prompt:
              'Replace the raw colors, sizes and fonts on the selected artboard with the brand’s variables and text styles.'
          },
          {
            label: 'Fix spacing',
            prompt:
              'Snap the spacing and corner radii on the selected artboard to the brand’s scales.'
          },
          {
            label: 'Fix the checks',
            prompt:
              'Fix every issue the Checks view lists for this page without changing the layout.'
          }
        ]
      },
      generate: {
        title: 'Generate designs',
        items: [
          {
            label: 'Fill in missing states',
            prompt:
              'Add the missing states of the selected component (hover, focus, disabled, empty, error, loading) as new artboards.'
          },
          {
            label: 'Add variations',
            prompt:
              'Make two variations of the selected artboard as new artboards beside it, each with a different layout.'
          },
          {
            label: 'Next screen of the journey',
            prompt:
              'Design the screen a person sees after the selected artboard, as a new artboard to its right.'
          },
          {
            label: 'Improve the roughest screen',
            prompt:
              'Find the roughest artboard on this page and improve its hierarchy, spacing and alignment.'
          }
        ]
      },
      copy: {
        title: 'Write copy',
        items: [
          {
            label: 'Tighten the copy',
            prompt:
              'Tighten the text on the selected artboard: shorter and plainer, in the brand’s voice.'
          },
          {
            label: 'Write empty and error states',
            prompt: 'Write the empty, error and success messages the selected screen needs.'
          }
        ]
      },
      images: {
        title: 'Make pictures',
        items: [
          {
            label: 'Make a hero image',
            prompt: 'Make a hero image for the selected artboard and place it at the top.'
          },
          {
            label: 'Replace placeholders',
            prompt:
              'Replace the placeholder images on the selected artboard with pictures in the brand’s style.'
          }
        ]
      }
    }
  },
  settings: 'Settings…',
  railLabel: 'Panels',
  railChecks: 'Checks',
  railSettings: 'Settings',
  checksView: {
    title: 'Checks',
    all: 'All issues',
    kinds: { color: 'Color', type: 'Type', component: 'Components' }
  },
  settingsView: {
    title: 'Settings',
    pages: { general: 'General', libraries: 'Libraries', code: 'Code', agents: 'Agents' },
    targets: {
      artboards: 'Artboards',
      css: 'CSS variables',
      tailwind: 'Tailwind v4',
      scss: 'SCSS',
      js: 'TypeScript',
      json: 'JSON',
      ci: 'Command line',
      studio: 'Tokens Studio'
    }
  },
  /** The Design editor's chrome taken from the canvas, and its right panel's Figma sections. */
  design: {
    textStyles: 'Text styles',
    colorStyles: 'Color styles',
    effectStyles: 'Effect styles',
    gridStyles: 'Layout guide styles',
    cornerRadius: 'Corner radius',
    moreActions: 'More actions',
    padding: 'Padding',
    /** The selection header's title: the layer's kind, as Figma UI3 names it. */
    types: {
      FRAME: 'Frame',
      GROUP: 'Group',
      SECTION: 'Section',
      RECTANGLE: 'Rectangle',
      ROUNDED_RECTANGLE: 'Rectangle',
      ELLIPSE: 'Ellipse',
      LINE: 'Line',
      POLYGON: 'Polygon',
      STAR: 'Star',
      VECTOR: 'Vector',
      BOOLEAN_OPERATION: 'Boolean',
      TEXT: 'Text',
      COMPONENT: 'Component',
      COMPONENT_SET: 'Component set',
      INSTANCE: 'Instance',
      SLICE: 'Slice'
    } as Record<string, string>,
    noStyles:
      'This file has no styles yet. Styles made from a fill, text, effect or layout guide are listed here.',
    save: {
      saved: 'Saved',
      saving: 'Saving…',
      unsaved: 'Unsaved changes',
      offline: 'Offline',
      failed: 'Couldn’t save',
      conflict: 'Changed in two places',
      trashed: 'In trash'
    }
  },
  file: 'File',
  agents: 'Agents',
  /** Dev Mode's right panel tab, as Figma names it. */
  inspect: 'Inspect',
  drafts: 'Drafts',
  /** A canvas tab's name until its project says its own. */
  canvasTab: 'Canvas',
  hideUI: 'Hide UI',
  askAgent: 'Ask agent',
  tools: 'Tools',
  drawInArtboard: 'Draw shapes inside an artboard, or draw a frame first.',
  placeInArtboard: 'Place images inside an artboard.',
  slice: 'Slice',
  section: 'Section',
  sliceName: (n: number) => `Slice ${n}`,
  sectionName: (n: number) => `Section ${n}`,
  imageUnreadable: 'Couldn’t read that image.',
  live: {
    share: 'Share',
    title: 'Share this canvas',
    copyLink: 'Copy link',
    linkCopied: 'Link copied',
    anyone: 'Anyone with the link can edit while this canvas is open.',
    you: 'you',
    stop: 'Stop sharing',
    joining: 'Joining…',
    nobodyYet: 'Waiting for the canvas from the room…',
    noTransport:
      'Live sharing needs a team server or peer-to-peer settings. Set one up in Settings.'
  },
  modes: { draw: 'Draw', design: 'Design', motion: 'Motion', dev: 'Dev Mode' },
  timeline: 'Timeline',
  play: 'Play',
  pause: 'Pause',
  /** Video fills (`src/app/forevector/video/`). */
  video: {
    tooLarge: 'Videos can be up to 300 MB.',
    unreadable: 'Couldn’t read that video.',
    video: 'Video',
    uploadFromComputer: 'Upload from computer',
    replace: 'Replace',
    play: 'Play',
    pause: 'Pause',
    position: 'Video position',
    time: 'Time',
    mute: 'Mute',
    unmute: 'Unmute',
    fullScreen: 'Full screen',
    speed: 'Playback speed'
  }
} as const

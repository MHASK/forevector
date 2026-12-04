import type { AppMenuActionItem, AppMenuGroupSchema } from './types'

/** Settings…, where each platform expects it: the macOS application menu, otherwise File. */
export const SETTINGS_MENU_ITEM = {
  id: 'settings',
  label: 'Settings…',
  shortcut: 'Mod+,'
} satisfies AppMenuActionItem

/** The File menu: documents, tabs, saving, export, and Settings outside macOS. */
export const FILE_MENU: AppMenuGroupSchema = {
  label: 'File',
  paletteIcon: 'file',
  items: [
    { id: 'new', label: 'New Design', shortcut: 'Mod+N' },
    // Forevector: Design only for now (src/app/forevector/kinds.ts); no New Board.
    { id: 'new-tab', label: 'New Tab', shortcut: 'Mod+T' },
    { id: 'open', label: 'Open…', shortcut: 'Mod+O' },
    { id: 'open-url', label: 'Open from URL…' },
    // Forevector: a file kept in a git folder, desktop only (forevector/git/open.ts).
    { id: 'open-git', feature: 'desktop', label: 'Open a Git Folder…' },
    { id: 'open-recent', label: 'Open Recent', target: 'native' },
    // Forevector: Figma's Place image/video shortcut; it places video clips too.
    { id: 'place', feature: 'document', label: 'Place…', shortcut: 'Mod+Shift+K' },
    { type: 'separator' },
    { id: 'save', feature: 'document', label: 'Save', shortcut: 'Mod+S' },
    { id: 'save-as', feature: 'document', label: 'Save As…', shortcut: 'Mod+Shift+S' },
    { id: 'save-to', feature: 'document', label: 'Save To…' },
    // Forevector: the file as a folder of text files in a git repository (forevector/git).
    { id: 'save-to-git', feature: 'git-folder', label: 'Save to a Git Folder…' },
    {
      id: 'save-version',
      label: 'Save to Version History…',
      shortcut: 'Mod+Alt+S',
      feature: 'cloud-document'
    },
    { id: 'version-history', label: 'Show Version History', feature: 'cloud-document' },
    { type: 'separator' },
    // Forevector: Figma's Export… (⇧⌘E), every layer with export settings in one download.
    {
      id: 'export-all',
      feature: 'document',
      label: 'Export…',
      palette: { icon: 'download', label: 'exportAll' },
      shortcut: 'Mod+Shift+E'
    },
    {
      id: 'export-selection',
      feature: 'document',
      label: 'Export Selection',
      palette: { icon: 'download' },
      sub: [
        {
          id: 'export-png',
          label: 'PNG',
          palette: { icon: 'download', label: 'exportSelectionAsPNG' }
        },
        // Forevector: every image format the Export section offers.
        {
          id: 'export-jpg',
          label: 'JPG',
          palette: { icon: 'download', label: 'exportSelectionAsJPG' }
        },
        {
          id: 'export-webp',
          label: 'WebP',
          palette: { icon: 'download', label: 'exportSelectionAsWebP' }
        },
        {
          id: 'export-svg',
          label: 'SVG',
          palette: { icon: 'download', label: 'exportSelectionAsSVG' }
        },
        {
          id: 'export-pdf',
          label: 'PDF',
          palette: { icon: 'download', label: 'exportSelectionAsPDF' }
        },
        {
          id: 'export-pptx',
          label: 'PPTX',
          palette: { icon: 'download', label: 'exportSelectionAsPPTX' }
        },
        {
          id: 'export-drawio',
          label: 'draw.io',
          palette: { icon: 'download', label: 'exportSelectionAsDrawIO' }
        },
        {
          id: 'export-fig',
          label: '.fig',
          palette: { icon: 'download', label: 'exportSelectionAsFig' }
        },
        // Forevector: the selection, or the page, as a web page with its files in a zip.
        {
          id: 'export-html-project',
          label: 'HTML project',
          palette: { icon: 'download', label: 'exportAsHTMLProject' }
        }
      ]
    },
    { type: 'separator' },
    { id: 'autosave', label: 'Autosave', checkbox: true, feature: 'local-file' },
    { id: 'close', feature: 'document', label: 'Close Tab', shortcut: 'Mod+W' },
    // ⌃Tab on every platform, as in Figma's desktop app, so it is not a MOD shortcut.
    { id: 'previous-tab', label: 'Select Previous Tab', shortcut: 'Control+Shift+Tab' },
    { id: 'next-tab', label: 'Select Next Tab', shortcut: 'Control+Tab' },
    // Windows, Linux, and the browser menu; macOS shows it in the application menu instead.
    { type: 'separator' },
    { ...SETTINGS_MENU_ITEM, handler: 'shell' }
  ]
}

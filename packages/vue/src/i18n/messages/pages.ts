import { params } from '@nanostores/i18n'

export const pageMessageDefaults = {
  newPage: 'New page',
  rename: 'Rename',
  delete: 'Delete',
  pageName: params('Page {number}'),
  pages: 'Pages',
  goToPage: 'Go to page…',
  recentPage: 'Recent',
  currentPage: 'Current page',
  pageNameLabel: 'Page name',
  // Forevector: Duplicate page, and the copy's name.
  duplicatePage: 'Duplicate',
  // Forevector: the Pages list's Add divider.
  addDivider: 'Add divider',
  copyOfPage: params('Copy of {name}')
} as const

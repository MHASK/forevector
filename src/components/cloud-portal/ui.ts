import { tv } from 'tailwind-variants'

import { portalPublicTheme } from '@open-pencil/theme'

import formTheme from '@/theme/cloud-portal/form'

export const portalForm = tv(formTheme)

/**
 * Forevector: the server's own pages take Figma's full-page form type (its Create team page,
 * research/figma-overlays.md): the title 22/32 at weight 550, body text 13/22, links 13px.
 * Later classes win, so these follow upstream's own.
 */
export const portalPublic = tv({
  ...portalPublicTheme,
  slots: {
    ...portalPublicTheme.slots,
    title: [portalPublicTheme.slots.title, 'text-[1.375rem] leading-8 font-[550]'],
    description: [portalPublicTheme.slots.description, 'text-[0.8125rem] leading-[1.375rem]'],
    aside: [portalPublicTheme.slots.aside, 'text-[0.8125rem] leading-[1.375rem]'],
    body: [portalPublicTheme.slots.body, 'gap-3']
  }
})

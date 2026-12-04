import { computed, inject, provide, type ComputedRef, type InjectionKey } from 'vue'

import { settingsTheme } from '@open-pencil/theme'

/**
 * Forevector: how settings pages are laid out. The editor's Settings window lays its pages out as
 * Aura's (`@/theme/forevector/settings-aura`); everything else, such as the Cloud console, keeps
 * the shared `settingsTheme`.
 */
export interface SettingsLayoutTheme {
  slots: {
    [
      Slot in keyof typeof settingsTheme.slots | 'page' | 'title' | CapabilitySlot | FieldSlot
    ]: string
  }
}

/** A capability page (Tool access, Skills): its fixed header, the line in it, and its list. */
type CapabilitySlot = 'capabilityHeader' | 'capabilityDescription' | 'capabilityBody'

/** A form's field among a page's rows: the label over its control, then its hint or error. */
type FieldSlot = 'field' | 'fieldLabel' | 'fieldHint' | 'fieldError'

const DEFAULT_THEME: SettingsLayoutTheme = {
  slots: {
    ...settingsTheme.slots,
    page: 'p-5 sm:p-6',
    title: 'mb-4 text-lg font-semibold text-surface',
    capabilityHeader: 'flex shrink-0 flex-col gap-3 border-b border-border px-5 pt-4 pb-3 sm:px-6',
    capabilityDescription: 'max-w-prose text-xs leading-relaxed text-muted',
    capabilityBody: 'flex flex-col gap-3 p-5 sm:p-6',
    field: 'flex flex-col gap-1',
    fieldLabel: 'text-xs text-surface',
    fieldHint: 'text-2xs leading-relaxed text-muted',
    fieldError: 'text-xs text-error'
  }
}

const LAYOUT_THEME: InjectionKey<SettingsLayoutTheme> = Symbol('settings-layout-theme')
const PAGE_TITLE: InjectionKey<ComputedRef<string | null>> = Symbol('settings-page-title')
const NO_TITLE = computed(() => null)

/** Lays out the settings pages inside this component's subtree with `theme`. */
export function provideSettingsLayoutTheme(theme: SettingsLayoutTheme): void {
  provide(LAYOUT_THEME, theme)
}

export function useSettingsLayoutTheme(): SettingsLayoutTheme {
  return inject(LAYOUT_THEME, DEFAULT_THEME)
}

/**
 * Names the open page, as Aura's settings page opens on its own `<h1>` and scrolls it away with
 * the page. `null` while an editor stands in for the page under the toolbar's breadcrumb.
 */
export function provideSettingsPageTitle(title: ComputedRef<string | null>): void {
  provide(PAGE_TITLE, title)
}

/**
 * The title the outermost settings page draws. A page takes it for itself, so a page nested in it,
 * such as a drill-in's list, draws none.
 */
export function useSettingsPageTitle(): ComputedRef<string | null> {
  const title = inject(PAGE_TITLE, NO_TITLE)
  provide(PAGE_TITLE, NO_TITLE)
  return title
}

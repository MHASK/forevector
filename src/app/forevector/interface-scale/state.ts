/**
 * Forevector: the desktop window's interface scale, Figma's View › Interface scale. It is the
 * webview's own zoom (`desktop/src/system/zoom.rs`), as a browser zooms a page, so CSS pixels,
 * pointer positions, and the device pixel ratio stay in step, and the canvas maps the pointer and
 * sizes its bitmap from them as before; a CSS `zoom` on the page would not keep them so in WebKit.
 * Kept on this device with the other preferences. The browser zooms its pages itself, so only the
 * desktop app has one.
 */
import { invoke } from '@tauri-apps/api/core'
import { computed, toRaw, watch } from 'vue'

import { appPreferences } from '@/app/settings/preferences/store'
import { IS_TAURI } from '@/constants'

import { applyInterfaceScaleProperty } from './native-size'
import {
  DEFAULT_INTERFACE_SCALE,
  largerInterfaceScale,
  nearestInterfaceScale,
  smallerInterfaceScale,
  type InterfaceScaleStep
} from './steps'

/** View › Interface scale's first item, which shows the scale, here and in the native menu. */
export const INTERFACE_SCALE_CURRENT_ID = 'interface-scale-current'

/**
 * The window's interface scale: the one picked, else the step nearest the Interface size picked
 * before, which the browser's root font size follows and the desktop app no longer does.
 */
export const desktopInterfaceScale = computed<InterfaceScaleStep>(() => {
  const { desktopInterfaceScale: picked, interfaceScale } = appPreferences.value.appearance
  return picked ?? nearestInterfaceScale(interfaceScale)
})

export function setDesktopInterfaceScale(percent: InterfaceScaleStep): void {
  // Raw, so the stored value holds plain objects rather than reactive views of them.
  const stored = toRaw(appPreferences.value)
  appPreferences.value = {
    ...stored,
    appearance: { ...stored.appearance, desktopInterfaceScale: percent }
  }
}

/** View › Interface scale › Make larger: the next step up. */
export function makeInterfaceLarger(): void {
  setDesktopInterfaceScale(largerInterfaceScale(desktopInterfaceScale.value))
}

/** View › Interface scale › Make smaller: the next step down. */
export function makeInterfaceSmaller(): void {
  setDesktopInterfaceScale(smallerInterfaceScale(desktopInterfaceScale.value))
}

/** View › Interface scale › Reset to default. */
export function resetInterfaceScale(): void {
  setDesktopInterfaceScale(DEFAULT_INTERFACE_SCALE)
}

/** A scale as the menus and Settings show it: `110 %` in French. */
export function formatInterfaceScale(percent: number, locale?: string): string {
  return new Intl.NumberFormat(locale, { style: 'percent' }).format(percent / 100)
}

function applyInterfaceScale(percent: InterfaceScaleStep): void {
  applyInterfaceScaleProperty(percent)
  // When the window could not zoom (an app built before the command existed), nothing on the
  // page may undo a zoom that never happened: the tab strip would shrink as the scale grows.
  invoke('set_interface_scale', { percent }).catch((error: unknown) => {
    applyInterfaceScaleProperty(DEFAULT_INTERFACE_SCALE)
    console.error('[Interface scale] Failed to zoom the window:', error)
  })
  // The native menu's labels are the schema's English ones, so its scale is written as there.
  invoke('set_native_menu_label', {
    id: INTERFACE_SCALE_CURRENT_ID,
    label: formatInterfaceScale(percent, 'en')
  }).catch((error: unknown) => {
    console.error('[Menu] Failed to show the interface scale in the native menu:', error)
  })
}

let started = false

/**
 * Zooms the desktop window to the stored scale and follows every change. Called as the app boots,
 * before it mounts; the app has already zoomed the window to the scale it last had, before the
 * page first painted.
 */
export function startInterfaceScale(): void {
  if (!IS_TAURI || started) return
  started = true
  watch(desktopInterfaceScale, applyInterfaceScale, { immediate: true })
}

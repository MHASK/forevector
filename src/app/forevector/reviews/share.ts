/**
 * Forevector: the right panel's header asks Share to open (its "Only on this device · Share" and
 * the Checks tab's "Not shared with the room yet · Share"), which the faces row owns
 * (`DesignPanelPeople.vue`): the Cloud document's popover or the room's.
 */
import { ref } from 'vue'

/** Counts each ask, so asking again while Share is open still opens it. */
export const shareAsked = ref(0)

/** Opens Share, as its button does. */
export function askShare(): void {
  shareAsked.value++
}

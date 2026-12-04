import { ref } from 'vue'

/**
 * Forevector: the project tab the Board shows, or null for every project. Kept while Home is left
 * and set when Home's list opens on one project, so the Board opens where the person was looking.
 */
export const boardTab = ref<string | null>(null)

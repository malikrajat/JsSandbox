import type { Tab } from '../types'

export type ExternalFileDecision = 'unchanged' | 'sync' | 'reload' | 'conflict'

export function isTabDirty(tab: Pick<Tab, 'code' | 'filePath' | 'savedCode'>): boolean {
  return !!tab.filePath && tab.code !== (tab.savedCode ?? '')
}

/**
 * Decides what to do when the on-disk content of an open file is observed.
 * - unchanged: disk matches the last saved snapshot and local code.
 * - sync: disk matches local code, but the stored saved snapshot differs.
 * - reload: tab has no unsaved edits and should reload the disk content.
 * - conflict: local edits and disk differ from the saved snapshot.
 */
export function externalFileDecision(
  localCode: string,
  savedCode: string | undefined,
  diskCode: string
): ExternalFileDecision {
  const saved = savedCode ?? localCode
  if (diskCode === localCode) return saved === diskCode ? 'unchanged' : 'sync'
  if (diskCode === saved) return 'unchanged'
  if (localCode === saved) return 'reload'
  return 'conflict'
}

export const OFFLINE_CAPABILITIES = [
  'Editing, tabs, snippets and crash recovery',
  'Node.js, Browser and Hybrid runs',
  'Run history, regression pins and snapshots',
  'Tests, benchmarks and the offline error explainer',
  'Bug capsules, workspace snapshots and Markdown copy',
  'Standalone HTML and embed export',
  'Local data backup and import'
]

export const NETWORK_DEPENDENCIES = [
  'npm package installs, uninstalls and registry lookups (a local cache/registry may still work)',
  'Cloud AI provider requests (local Ollama/LM Studio servers can work offline)',
  'Update checks, release downloads and update notifications'
]

export function offlineStatusLabel(online: boolean): string {
  return online ? 'Online' : 'Offline'
}

export function offlineTooltip(online: boolean): string {
  return online
    ? 'Online. Local work never depends on a connection; updates, npm installs and cloud AI requests use the network.'
    : 'Offline. Editing, runs, history, snapshots, capsules, exports and backups still work locally. npm installs, cloud AI and update checks need a connection.'
}

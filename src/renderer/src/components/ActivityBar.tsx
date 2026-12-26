import {
  BookmarkIcon,
  HistoryIcon,
  InfoIcon,
  PackageIcon,
  PlusIcon,
  SettingsIcon
} from './icons'

interface ActivityBarProps {
  isMac: boolean
  onNewTab: () => void
  onSnippets: () => void
  onRuns: () => void
  onPackages: () => void
  onSettings: () => void
  onAbout: () => void
}

export function ActivityBar({
  isMac,
  onNewTab,
  onSnippets,
  onRuns,
  onPackages,
  onSettings,
  onAbout
}: ActivityBarProps) {
  return (
    <aside className="activity-bar" aria-label="Activity bar">
      <div className="activity-group">
        <button
          type="button"
          className="activity-button"
          onClick={onNewTab}
          title={isMac ? 'New snippet (⌘T)' : 'New snippet (Ctrl+T)'}
          aria-label="New snippet"
        >
          <PlusIcon />
        </button>
        <button
          type="button"
          className="activity-button"
          onClick={onSnippets}
          title="Snippets"
          aria-label="Snippets"
        >
          <BookmarkIcon />
        </button>
        <button
          type="button"
          className="activity-button"
          onClick={onRuns}
          title={isMac ? 'Run history (⌘⇧H)' : 'Run history (Ctrl+Shift+H)'}
          aria-label="Run history"
        >
          <HistoryIcon />
        </button>
        <button
          type="button"
          className="activity-button"
          onClick={onPackages}
          title={isMac ? 'NPM Packages (⌘I)' : 'NPM Packages (Ctrl+I)'}
          aria-label="NPM Packages"
        >
          <PackageIcon />
        </button>
      </div>
      <div className="activity-group activity-bottom">
        <button
          type="button"
          className="activity-button"
          onClick={onAbout}
          title="About JsSandbox and the developer"
          aria-label="About JsSandbox"
        >
          <InfoIcon />
        </button>
        <button
          type="button"
          className="activity-button"
          onClick={onSettings}
          title="Settings"
          aria-label="Settings"
        >
          <SettingsIcon />
        </button>
      </div>
    </aside>
  )
}

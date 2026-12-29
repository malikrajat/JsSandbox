import { useState } from 'react'
import {
  FolderIcon,
  HeartIcon,
  LogoMark,
  MenuIcon,
  PlayIcon,
  PlusIcon,
  SparkIcon,
  StopIcon
} from './icons'
import { MainMenu } from './MainMenu'
import type { MainMenuProps } from './MainMenu'

interface ToolbarProps {
  autoRun: boolean
  cwd: string
  isMac: boolean
  running: boolean
  assistantOpen: boolean
  menu: Omit<MainMenuProps, 'open' | 'onClose'>
  onAutoRunChange: (value: boolean) => void
  onPickDirectory: () => void
  onRun: () => void
  onStop: () => void
  onToggleAssistant: () => void
  onNewTab: () => void
}

function folderName(path: string): string {
  if (!path) return 'Workspace'
  const parts = path.split(/[\\/]/).filter(Boolean)
  return parts[parts.length - 1] ?? path
}

export function Toolbar({
  autoRun,
  cwd,
  isMac,
  running,
  assistantOpen,
  menu,
  onAutoRunChange,
  onPickDirectory,
  onRun,
  onStop,
  onToggleAssistant,
  onNewTab
}: ToolbarProps) {
  const [menuOpen, setMenuOpen] = useState(false)

  return (
    <header className="topbar">
      <div className="brand">
        <button
          type="button"
          className={`icon-button menu-trigger ${menuOpen ? 'is-active' : ''}`}
          onClick={() => setMenuOpen((open) => !open)}
          title="Main menu"
          aria-label="Main menu"
        >
          <MenuIcon />
        </button>
        <button
          type="button"
          className="brand-home"
          onClick={menu.actions.about}
          title="About JsSandbox"
          aria-label="About JsSandbox"
        >
          <LogoMark />
          <span className="brand-copy">
            <span className="brand-name">JsSandbox</span>
            <span className="brand-tag">JavaScript playground</span>
          </span>
        </button>
      </div>

      <div className="topbar-actions">
        <button
          type="button"
          className="folder-button"
          onClick={onPickDirectory}
          title={`Working directory: ${cwd}\nClick to change`}
        >
          <FolderIcon />
          <span>{folderName(cwd)}</span>
        </button>

        <span className="topbar-separator" />

        <div className="run-group">
          <button type="button" className="run-button" onClick={onRun} title="Run snippet">
            <PlayIcon />
            <span>Run</span>
            <kbd>{isMac ? '⌘' : 'Ctrl'} ↵</kbd>
          </button>
          {running && (
            <button
              type="button"
              className="stop-button"
              onClick={onStop}
              title="Stop running snippet"
            >
              <StopIcon />
            </button>
          )}
        </div>

        <label className="switch" title="Run automatically while you type">
          <input
            type="checkbox"
            checked={autoRun}
            onChange={(event) => onAutoRunChange(event.target.checked)}
            aria-label="Auto-run"
          />
          <span className="switch-track">
            <span className="switch-thumb" />
          </span>
          <span className="switch-label">Auto-run</span>
        </label>

        <button
          type="button"
          className="sponsor-button topbar-sponsor"
          onClick={menu.actions.sponsor}
          title="Sponsor JsSandbox on GitHub"
          aria-label="Sponsor JsSandbox on GitHub"
        >
          <HeartIcon className="sponsor-heart-icon" />
          <span>Sponsor</span>
        </button>

        <span className="topbar-separator" />

        <div className="toolbar-icon-group">
          <button
            type="button"
            className="icon-button"
            onClick={onNewTab}
            title={isMac ? 'New tab (⌘T)' : 'New tab (Ctrl+T)'}
            aria-label="New tab"
          >
            <PlusIcon />
          </button>
          <button
            type="button"
            className={`icon-button ${assistantOpen ? 'is-active' : ''}`}
            onClick={onToggleAssistant}
            title="AI assistant"
            aria-label="AI assistant"
          >
            <SparkIcon />
          </button>
        </div>
      </div>

      <MainMenu {...menu} open={menuOpen} onClose={() => setMenuOpen(false)} />
    </header>
  )
}

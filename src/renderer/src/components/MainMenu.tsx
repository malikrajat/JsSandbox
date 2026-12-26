import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import type { ThemeId, ThemeMode, WorkspaceLayout } from '../types'
import { THEMES } from '../types'

export interface MainMenuActions {
  newTab: () => void
  reopenClosedTab: () => void
  openFile: () => void
  saveFile: () => void
  saveFileAs: () => void
  openSettings: () => void
  closeTab: () => void
  exit: () => void

  undo: () => void
  redo: () => void
  cut: () => void
  copy: () => void
  paste: () => void
  selectAll: () => void
  clear: () => void
  find: () => void
  replace: () => void
  toggleLineComment: () => void
  toggleBlockComment: () => void
  toggleMagicComment: () => void

  run: () => void
  stop: () => void
  pickDirectory: () => void
  format: () => void
  createSnippet: () => void
  runTests: () => void
  runBenchmarks: () => void
  runMatrix: () => void
  copyRunMarkdown: () => void
  explainRun: () => void
  embedSnippet: () => void
  startTour: () => void
  showOffline: () => void

  openPackages: () => void
  openEnvironment: () => void
  openSnippets: () => void
  openPalette: () => void
  openQuickOpen: () => void
  openRuns: () => void
  openSnapshots: () => void
  exportCapsule: () => void
  importCapsule: () => void
  exportSnapshot: () => void
  exportHtml: () => void
  exportData: () => void
  importData: () => void
  toggleTimeline: () => void

  actualSize: () => void
  increaseFontSize: () => void
  decreaseFontSize: () => void
  toggleFullScreen: () => void
  toggleActivityBar: () => void
  toggleStatusBar: () => void
  setLayout: (layout: WorkspaceLayout) => void

  setTheme: (theme: ThemeId) => void
  setThemeMode: (mode: ThemeMode) => void

  editTabTitle: () => void
  minimize: () => void
  bringToFront: () => void

  whatsNew: () => void
  documentation: () => void
  reportIssue: () => void
  openTwitter: () => void
  sponsor: () => void
  copyDebugLog: () => void
  checkForUpdates: () => void
  about: () => void
}

export interface MainMenuProps {
  open: boolean
  isMac: boolean
  currentTheme: ThemeId
  themeMode: ThemeMode
  layout: WorkspaceLayout
  activityBarVisible: boolean
  statusBarVisible: boolean
  canReopenTab: boolean
  onClose: () => void
  actions: MainMenuActions
}

type RootId = 'file' | 'edit' | 'actions' | 'tools' | 'view' | 'themes' | 'window' | 'help'

type MenuRow =
  | { type: 'separator' }
  | {
      type: 'item'
      label: string
      shortcut?: string
      run: () => void
      disabled?: boolean
      checked?: boolean
    }
  | { type: 'theme'; theme: (typeof THEMES)[number] }
  | { type: 'submenu'; label: string; id: 'layout' }

const ROOTS: Array<{ id: RootId; label: string }> = [
  { id: 'file', label: 'File' },
  { id: 'edit', label: 'Edit' },
  { id: 'actions', label: 'Actions' },
  { id: 'tools', label: 'Tools' },
  { id: 'view', label: 'View' },
  { id: 'themes', label: 'Themes' },
  { id: 'window', label: 'Window' },
  { id: 'help', label: 'Help' }
]

const SEPARATOR: MenuRow = { type: 'separator' }

export function MainMenu({
  open,
  isMac,
  currentTheme,
  themeMode,
  layout,
  activityBarVisible,
  statusBarVisible,
  canReopenTab,
  onClose,
  actions
}: MainMenuProps) {
  const [activeRoot, setActiveRoot] = useState<RootId>('file')
  const [layoutOpen, setLayoutOpen] = useState(false)
  const [flyoutOffset, setFlyoutOffset] = useState(0)
  const [nestedOffset, setNestedOffset] = useState(6)
  const shellRef = useRef<HTMLDivElement>(null)
  const flyoutRef = useRef<HTMLDivElement>(null)
  const nestedRef = useRef<HTMLDivElement>(null)
  const layoutRowRef = useRef<HTMLButtonElement>(null)
  const rootRowRefs = useRef<Partial<Record<RootId, HTMLButtonElement | null>>>({})

  useEffect(() => {
    if (!open) return
    const listener = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      if (layoutOpen) {
        setLayoutOpen(false)
        return
      }
      onClose()
    }
    window.addEventListener('keydown', listener, true)
    return () => window.removeEventListener('keydown', listener, true)
  }, [open, onClose, layoutOpen])

  useEffect(() => {
    if (!open) {
      setLayoutOpen(false)
      setActiveRoot('file')
    }
  }, [open])

  useLayoutEffect(() => {
    if (!open) return

    const align = () => {
      const shell = shellRef.current
      const flyout = flyoutRef.current
      const row = rootRowRefs.current[activeRoot]
      if (!shell || !flyout || !row) return

      const shellTop = shell.getBoundingClientRect().top
      const desired = row.getBoundingClientRect().top - shellTop - 6
      const available = window.innerHeight - shellTop - flyout.offsetHeight - 10
      const next = Math.max(0, Math.min(desired, Math.max(0, available)))
      setFlyoutOffset((current) => (Math.abs(current - next) < 0.5 ? current : next))
    }

    align()
    const frame = window.requestAnimationFrame(align)
    window.addEventListener('resize', align)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', align)
    }
  }, [activeRoot, open])

  useLayoutEffect(() => {
    if (!open || !layoutOpen) return

    const align = () => {
      const shell = shellRef.current
      const nested = nestedRef.current
      const row = layoutRowRef.current
      if (!shell || !nested || !row) return

      const shellTop = shell.getBoundingClientRect().top
      const desired = row.getBoundingClientRect().top - shellTop - 6
      const available = window.innerHeight - shellTop - nested.offsetHeight - 10
      const next = Math.max(0, Math.min(desired, Math.max(0, available)))
      setNestedOffset((current) => (Math.abs(current - next) < 0.5 ? current : next))
    }

    align()
    const frame = window.requestAnimationFrame(align)
    window.addEventListener('resize', align)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', align)
    }
  }, [activeRoot, flyoutOffset, layoutOpen, open])

  if (!open) return null

  const mod = isMac ? '⌘' : 'Ctrl'
  const alt = isMac ? '⌥' : 'Alt'
  const shift = isMac ? '⇧' : 'Shift'

  const activate = (run: () => void) => {
    onClose()
    window.setTimeout(run, 0)
  }

  const rowsFor = (root: RootId): MenuRow[] => {
    switch (root) {
      case 'file':
        return [
          { type: 'item', label: 'New Tab', shortcut: `${mod}+T`, run: actions.newTab },
          {
            type: 'item',
            label: 'Re-open Closed Tab',
            shortcut: `${mod}+${shift}+T`,
            run: actions.reopenClosedTab,
            disabled: !canReopenTab
          },
          { type: 'item', label: 'Open', shortcut: `${mod}+O`, run: actions.openFile },
          SEPARATOR,
          { type: 'item', label: 'Save', shortcut: `${mod}+S`, run: actions.saveFile },
          {
            type: 'item',
            label: 'Save As',
            shortcut: `${mod}+${shift}+S`,
            run: actions.saveFileAs
          },
          SEPARATOR,
          {
            type: 'item',
            label: 'Settings',
            shortcut: `${mod}+Comma`,
            run: actions.openSettings
          },
          SEPARATOR,
          { type: 'item', label: 'Close Tab', shortcut: `${mod}+W`, run: actions.closeTab },
          { type: 'item', label: 'Exit', run: actions.exit }
        ]

      case 'edit':
        return [
          { type: 'item', label: 'Undo', shortcut: `${mod}+Z`, run: actions.undo },
          { type: 'item', label: 'Redo', shortcut: `${mod}+${shift}+Z`, run: actions.redo },
          SEPARATOR,
          { type: 'item', label: 'Cut', shortcut: `${mod}+X`, run: actions.cut },
          { type: 'item', label: 'Copy', shortcut: `${mod}+C`, run: actions.copy },
          { type: 'item', label: 'Paste', shortcut: `${mod}+V`, run: actions.paste },
          { type: 'item', label: 'Select All', shortcut: `${mod}+A`, run: actions.selectAll },
          { type: 'item', label: 'Clear', shortcut: `${mod}+${shift}+K`, run: actions.clear },
          SEPARATOR,
          { type: 'item', label: 'Find', shortcut: `${mod}+F`, run: actions.find },
          {
            type: 'item',
            label: 'Replace',
            shortcut: `${alt}+${mod}+F`,
            run: actions.replace
          },
          SEPARATOR,
          {
            type: 'item',
            label: 'Toggle Line Comment',
            shortcut: `${mod}+/`,
            run: actions.toggleLineComment
          },
          {
            type: 'item',
            label: 'Toggle Block Comment',
            shortcut: `${alt}+${mod}+/`,
            run: actions.toggleBlockComment
          },
          {
            type: 'item',
            label: 'Toggle Magic Comment',
            shortcut: `${alt}+${mod}+${shift}+/`,
            run: actions.toggleMagicComment
          }
        ]

      case 'actions':
        return [
          { type: 'item', label: 'Run', shortcut: `${mod}+R`, run: actions.run },
          { type: 'item', label: 'Stop', shortcut: `${mod}+${shift}+R`, run: actions.stop },
          SEPARATOR,
          { type: 'item', label: 'Set Working Directory', run: actions.pickDirectory },
          {
            type: 'item',
            label: 'Format Code',
            shortcut: `${alt}+${shift}+F`,
            run: actions.format
          },
          { type: 'item', label: 'Create Snippet', run: actions.createSnippet },
          SEPARATOR,
          { type: 'item', label: 'Run Tests', run: actions.runTests },
          { type: 'item', label: 'Run Benchmarks', run: actions.runBenchmarks },
          { type: 'item', label: 'Run Runtime Matrix', run: actions.runMatrix },
          { type: 'item', label: 'Copy Run as Markdown', run: actions.copyRunMarkdown },
          { type: 'item', label: 'Explain This Run with AI', run: actions.explainRun }
        ]

      case 'tools':
        return [
          {
            type: 'item',
            label: 'Command Palette',
            shortcut: `${mod}+${shift}+P`,
            run: actions.openPalette
          },
          { type: 'item', label: 'Quick Open', shortcut: `${mod}+P`, run: actions.openQuickOpen },
          SEPARATOR,
          {
            type: 'item',
            label: 'Run History & Regression Pins',
            shortcut: `${mod}+${shift}+H`,
            run: actions.openRuns
          },
          { type: 'item', label: 'Output Snapshots', run: actions.openSnapshots },
          { type: 'item', label: 'Export Bug Capsule', run: actions.exportCapsule },
          { type: 'item', label: 'Import Bug Capsule / Snapshot', run: actions.importCapsule },
          { type: 'item', label: 'Export Workspace Snapshot', run: actions.exportSnapshot },
          { type: 'item', label: 'Export Standalone HTML', run: actions.exportHtml },
          { type: 'item', label: 'Embed Snippet / Iframe', run: actions.embedSnippet },
          SEPARATOR,
          { type: 'item', label: 'Export All Data', run: actions.exportData },
          { type: 'item', label: 'Import Data Backup', run: actions.importData },
          SEPARATOR,
          {
            type: 'item',
            label: 'NPM Packages',
            shortcut: `${mod}+I`,
            run: actions.openPackages
          },
          { type: 'item', label: 'Environment Profiles', run: actions.openEnvironment },
          { type: 'item', label: 'Snippets', shortcut: `${mod}+B`, run: actions.openSnippets }
        ]

      case 'view':
        return [
          { type: 'item', label: 'Expression Timeline', run: actions.toggleTimeline },
          SEPARATOR,
          { type: 'item', label: 'Actual Size', shortcut: `${mod}+0`, run: actions.actualSize },
          {
            type: 'item',
            label: 'Increase Font Size',
            shortcut: `${mod}++`,
            run: actions.increaseFontSize
          },
          {
            type: 'item',
            label: 'Decrease Font Size',
            shortcut: `${mod}+-`,
            run: actions.decreaseFontSize
          },
          { type: 'item', label: 'Full Screen', shortcut: 'F11', run: actions.toggleFullScreen },
          SEPARATOR,
          {
            type: 'item',
            label: 'Activity Bar',
            run: actions.toggleActivityBar,
            checked: activityBarVisible
          },
          {
            type: 'item',
            label: 'Status Bar',
            run: actions.toggleStatusBar,
            checked: statusBarVisible
          },
          { type: 'submenu', label: 'Layout', id: 'layout' }
        ]

      case 'themes':
        return [
          {
            type: 'item',
            label: 'Follow System',
            run: () => actions.setThemeMode('system'),
            checked: themeMode === 'system'
          },
          {
            type: 'item',
            label: 'Light Mode',
            run: () => actions.setThemeMode('light'),
            checked: themeMode === 'light'
          },
          {
            type: 'item',
            label: 'Dark Mode',
            run: () => actions.setThemeMode('dark'),
            checked: themeMode === 'dark'
          },
          SEPARATOR,
          ...THEMES.slice(0, 12).map<MenuRow>((theme) => ({ type: 'theme', theme })),
          SEPARATOR,
          ...THEMES.slice(12, 16).map<MenuRow>((theme) => ({ type: 'theme', theme })),
          SEPARATOR,
          ...THEMES.slice(16).map<MenuRow>((theme) => ({ type: 'theme', theme }))
        ]

      case 'window':
        return [
          { type: 'item', label: 'Edit Tab Title', run: actions.editTabTitle },
          SEPARATOR,
          { type: 'item', label: 'Minimize', shortcut: `${mod}+M`, run: actions.minimize },
          SEPARATOR,
          { type: 'item', label: 'Bring All to Front', run: actions.bringToFront }
        ]

      case 'help':
        return [
          { type: 'item', label: "What's New", run: actions.whatsNew },
          { type: 'item', label: 'Documentation', run: actions.documentation },
          { type: 'item', label: 'Report Issue', run: actions.reportIssue },
          { type: 'item', label: 'X/Twitter', run: actions.openTwitter },
          SEPARATOR,
          { type: 'item', label: 'Sponsor JsSandbox on GitHub', run: actions.sponsor },
          SEPARATOR,
          { type: 'item', label: 'Take a Guided Tour', run: actions.startTour },
          { type: 'item', label: 'Offline & Local-first Guarantees', run: actions.showOffline },
          SEPARATOR,
          { type: 'item', label: 'Copy Debug Log to Clipboard', run: actions.copyDebugLog },
          SEPARATOR,
          { type: 'item', label: 'Check for Updates', run: actions.checkForUpdates },
          SEPARATOR,
          { type: 'item', label: 'About JsSandbox', run: actions.about }
        ]
    }
  }

  const renderRows = (rows: MenuRow[]): ReactNode =>
    rows.map((row, index) => {
      if (row.type === 'separator') {
        return <div className="menu-separator" key={`sep-${index}`} role="separator" />
      }

      if (row.type === 'theme') {
        const current = row.theme.id === currentTheme
        return (
          <button
            key={row.theme.id}
            type="button"
            role="menuitemradio"
            aria-checked={current}
            className={`menu-row menu-theme-row ${current ? 'is-current' : ''}`}
            onClick={() => activate(() => actions.setTheme(row.theme.id))}
          >
            <span className="menu-row-check">{current ? '✓' : ''}</span>
            <span className="menu-swatches" aria-hidden="true">
              {row.theme.swatches.map((color, swatchIndex) => (
                <i key={`${row.theme.id}-${swatchIndex}`} style={{ background: color }} />
              ))}
            </span>
            <span className="menu-row-label">{row.theme.label}</span>
          </button>
        )
      }

      if (row.type === 'submenu') {
        return (
          <button
            key={row.id}
            ref={layoutRowRef}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={layoutOpen}
            className={`menu-row menu-row-submenu ${layoutOpen ? 'is-open' : ''}`}
            onMouseEnter={() => setLayoutOpen(true)}
            onClick={() => setLayoutOpen((value) => !value)}
          >
            <span className="menu-row-label">{row.label}</span>
            <span className="menu-row-chevron" aria-hidden="true">
              ›
            </span>
          </button>
        )
      }

      return (
        <button
          key={`${row.label}-${index}`}
          type="button"
          role={row.checked === undefined ? 'menuitem' : 'menuitemcheckbox'}
          aria-checked={row.checked}
          className={`menu-row ${row.disabled ? 'is-disabled' : ''}`}
          disabled={row.disabled}
          onMouseEnter={() => setLayoutOpen(false)}
          onClick={() => {
            if (row.disabled) return
            activate(row.run)
          }}
        >
          <span className="menu-row-label">{row.label}</span>
          {row.checked && <span className="menu-row-check-trailing">✓</span>}
          {row.shortcut && <span className="menu-row-shortcut">{row.shortcut}</span>}
        </button>
      )
    })

  return (
    <>
      <div className="menu-scrim" onMouseDown={onClose} />
      <div className="menu-shell" role="menu" aria-label="Application menu" ref={shellRef}>
        <div className="menu-panel menu-roots">
          {ROOTS.map((root) => (
            <button
              key={root.id}
              ref={(node) => {
                rootRowRefs.current[root.id] = node
              }}
              type="button"
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={activeRoot === root.id}
              className={`menu-root-row ${activeRoot === root.id ? 'is-active' : ''}`}
              onMouseEnter={() => {
                setActiveRoot(root.id)
                setLayoutOpen(false)
              }}
              onClick={() => {
                setActiveRoot(root.id)
                setLayoutOpen(false)
              }}
            >
              <span>{root.label}</span>
              <span className="menu-root-chevron" aria-hidden="true">
                ›
              </span>
            </button>
          ))}
        </div>

        <div
          className="menu-panel menu-flyout"
          role="menu"
          aria-label={`${activeRoot} menu`}
          ref={flyoutRef}
          style={{ marginTop: flyoutOffset }}
        >
          {renderRows(rowsFor(activeRoot))}
        </div>

        {layoutOpen && activeRoot === 'view' && (
          <div
            className="menu-panel menu-flyout menu-nested"
            role="menu"
            aria-label="Layout"
            ref={nestedRef}
            style={{ marginTop: nestedOffset }}
          >
            <button
              type="button"
              role="menuitemradio"
              aria-checked={layout === 'horizontal'}
              className="menu-row"
              onClick={() => activate(() => actions.setLayout('horizontal'))}
            >
              <span className="menu-row-label">Horizontal</span>
              {layout === 'horizontal' && <span className="menu-row-check-trailing">✓</span>}
            </button>
            <button
              type="button"
              role="menuitemradio"
              aria-checked={layout === 'vertical'}
              className="menu-row"
              onClick={() => activate(() => actions.setLayout('vertical'))}
            >
              <span className="menu-row-label">Vertical</span>
              {layout === 'vertical' && <span className="menu-row-check-trailing">✓</span>}
            </button>
          </div>
        )}
      </div>
    </>
  )
}

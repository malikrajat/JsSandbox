import { useEffect, useState } from 'react'
import type { Language, PackageInfo, Runtime, UpdateCheckResult } from '../../../shared/types'
import type { AiConfig, EditorSettings, EnvProfile, EnvVar, ThemeId, ThemeMode } from '../types'
import { DEFAULT_SETTINGS, FONT_OPTIONS, THEMES, isLightTheme } from '../types'
import { AiSettingsPanel } from './AiSettingsPanel'
import { Modal } from './Modal'
import { PackagesPanel } from './PackagesPanel'
import { Toggle } from './Toggle'
import {
  DownloadIcon,
  FormatIcon,
  KeyIcon,
  PackageIcon,
  PencilIcon,
  SettingsIcon,
  SlidersIcon,
  SparkIcon,
  TextIcon,
  TrashIcon
} from './icons'

export type SettingsSection =
  | 'general'
  | 'editor'
  | 'formatting'
  | 'appearance'
  | 'ai'
  | 'packages'
  | 'environment'
  | 'advanced'
  | 'data'

interface SettingsDialogProps {
  open: boolean
  initialSection?: SettingsSection
  settings: EditorSettings
  envVars: EnvVar[]
  envProfiles: EnvProfile[]
  activeProfileId: string
  aiConfig: AiConfig
  hasAiKey: boolean
  effectiveTheme: ThemeId
  cwd: string
  missingTypes: string[]
  online?: boolean
  onClose: () => void
  onSettingsChange: (patch: Partial<EditorSettings>) => void
  onAddEnv: () => void
  onUpdateEnv: (id: string, patch: Partial<EnvVar>) => void
  onRemoveEnv: (id: string) => void
  onSelectProfile: (id: string) => void
  onAddProfile: () => void
  onUpdateProfile: (id: string, patch: Partial<Pick<EnvProfile, 'name' | 'baseUrl'>>) => void
  onRemoveProfile: (id: string) => void
  onExportData?: () => void
  onImportData?: () => void
  onAiConfigChange: (patch: Partial<AiConfig>) => void
  onAiKeyStatusChange: (hasKey: boolean) => void
  onPackagesChanged?: (packages: PackageInfo[]) => void
  onShowUpdate?: (result: UpdateCheckResult) => void
}

const NAV: Array<{
  id: SettingsSection
  label: string
  description: string
  icon: typeof SettingsIcon
}> = [
  { id: 'general', label: 'General', description: 'Behavior and defaults', icon: SettingsIcon },
  { id: 'editor', label: 'Editor', description: 'Editing and suggestions', icon: PencilIcon },
  { id: 'formatting', label: 'Formatting', description: 'Prettier options', icon: FormatIcon },
  { id: 'appearance', label: 'Appearance', description: 'Theme, font and bars', icon: TextIcon },
  { id: 'ai', label: 'AI', description: 'Bring your own key', icon: SparkIcon },
  { id: 'packages', label: 'NPM', description: 'Packages and .npmrc', icon: PackageIcon },
  { id: 'environment', label: 'Environment', description: 'Profiles and variables', icon: KeyIcon },
  { id: 'advanced', label: 'Advanced', description: 'Protection and updates', icon: SlidersIcon },
  { id: 'data', label: 'Data', description: 'Export and import everything', icon: DownloadIcon }
]

const VALID_ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/

const LANGUAGES: Array<{ value: Language; label: string }> = [
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'tsx', label: 'TSX' },
  { value: 'jsx', label: 'JSX' }
]

const RUNTIMES: Array<{ value: Runtime; label: string }> = [
  { value: 'hybrid', label: 'Browser & Node.js' },
  { value: 'browser', label: 'Browser' },
  { value: 'node', label: 'Node.js' }
]

const THEME_MODES: Array<{ value: ThemeMode; label: string; hint: string }> = [
  { value: 'system', label: 'System', hint: 'Follow the operating system' },
  { value: 'light', label: 'Light', hint: 'Daylight palette' },
  { value: 'dark', label: 'Dark', hint: 'Your selected dark palette' }
]

function SectionHead({ title, description }: { title: string; description: string }) {
  return (
    <div className="settings-section-head">
      <div>
        <h3>{title}</h3>
        <p>{description}</p>
      </div>
    </div>
  )
}

export function SettingsDialog({
  open,
  initialSection = 'general',
  settings,
  envVars,
  envProfiles,
  activeProfileId,
  aiConfig,
  hasAiKey,
  effectiveTheme,
  cwd,
  missingTypes,
  online = true,
  onClose,
  onSettingsChange,
  onAddEnv,
  onUpdateEnv,
  onRemoveEnv,
  onSelectProfile,
  onAddProfile,
  onUpdateProfile,
  onRemoveProfile,
  onExportData,
  onImportData,
  onAiConfigChange,
  onAiKeyStatusChange,
  onPackagesChanged,
  onShowUpdate
}: SettingsDialogProps) {
  const [section, setSection] = useState<SettingsSection>(initialSection)
  const [updateMessage, setUpdateMessage] = useState<string | null>(null)
  const [updateBusy, setUpdateBusy] = useState(false)
  const [updateUrl, setUpdateUrl] = useState<string | null>(null)
  const [updateResult, setUpdateResult] = useState<UpdateCheckResult | null>(null)

  useEffect(() => {
    if (open) setSection(initialSection)
  }, [open, initialSection])

  if (!open) return null

  const checkUpdates = async () => {
    if (!online) {
      setUpdateMessage(
        'You are offline. Update checks need an internet connection; local work continues normally.'
      )
      setUpdateUrl(null)
      setUpdateResult(null)
      return
    }
    setUpdateBusy(true)
    setUpdateMessage(null)
    setUpdateUrl(null)
    setUpdateResult(null)
    try {
      const result = await window.jssandbox.checkUpdates(settings.updateFeed.trim() || undefined)
      setUpdateMessage(result.message)
      setUpdateUrl(result.url ?? null)
      setUpdateResult(result.newer ? result : null)
    } catch (error) {
      setUpdateMessage(error instanceof Error ? error.message : String(error))
    } finally {
      setUpdateBusy(false)
    }
  }

  return (
    <Modal
      title="Settings"
      subtitle="Everything is stored locally. No account required."
      className="modal-settings"
      onClose={onClose}
      footer={<span className="modal-foot-note">Settings save automatically · Stored locally</span>}
    >
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {NAV.map((item) => {
            const Icon = item.icon
            return (
              <button
                key={item.id}
                type="button"
                className={`settings-nav-item ${section === item.id ? 'is-active' : ''}`}
                onClick={() => setSection(item.id)}
              >
                <Icon />
                <span>
                  <strong>{item.label}</strong>
                  <small>{item.description}</small>
                </span>
              </button>
            )
          })}
        </nav>

        <div className="settings-content">
          {!online && (
            <div className="settings-offline-banner" role="status">
              You are offline. Editing, runs, history, snapshots, exports and backups still work;
              npm installs, cloud AI and update checks need a connection.
            </div>
          )}
          {section === 'general' && (
            <div className="settings-section">
              <SectionHead
                title="General"
                description="How the playground runs, logs and opens new tabs."
              />

              <div className="settings-group">
                <Toggle
                  checked={settings.autoRun}
                  onChange={(value) => onSettingsChange({ autoRun: value })}
                  label="Auto Run"
                  description="Automatically run code when the snippet changes."
                />
                <Toggle
                  checked={settings.autoLog}
                  onChange={(value) => onSettingsChange({ autoLog: value })}
                  label="Auto Log"
                  description="Show values from top-level expressions as they run."
                />
                <Toggle
                  checked={settings.clearOnRun}
                  onChange={(value) => onSettingsChange({ clearOnRun: value })}
                  label="Clear output on every run"
                  description="Start each run with an empty console."
                />
                <Toggle
                  checked={settings.confirmClose}
                  onChange={(value) => onSettingsChange({ confirmClose: value })}
                  label="Confirm Close"
                  description="Ask before closing a tab that contains code."
                />
                <Toggle
                  checked={settings.autoSave}
                  onChange={(value) => onSettingsChange({ autoSave: value })}
                  label="Auto-save files"
                  description="Automatically write changes back to file-backed tabs after a short delay."
                />
              </div>

              <div className="field-grid two-column">
                <label className="field">
                  <span>Default Runtime Environment</span>
                  <select
                    className="text-input"
                    value={settings.defaultRuntime}
                    onChange={(event) =>
                      onSettingsChange({ defaultRuntime: event.target.value as Runtime })
                    }
                  >
                    {RUNTIMES.map((entry) => (
                      <option key={entry.value} value={entry.value}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>Default Language</span>
                  <select
                    className="text-input"
                    value={settings.defaultLanguage}
                    onChange={(event) =>
                      onSettingsChange({ defaultLanguage: event.target.value as Language })
                    }
                  >
                    {LANGUAGES.map((entry) => (
                      <option key={entry.value} value={entry.value}>
                        {entry.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <button
                type="button"
                className="ghost-button small reset-settings"
                title="Resets editor, formatting, appearance and advanced settings. Keeps npm path/.npmrc, workspace tabs, environment variables, snippets and AI settings."
                onClick={() =>
                  onSettingsChange({
                    ...DEFAULT_SETTINGS,
                    npmPath: settings.npmPath,
                    npmrc: settings.npmrc
                  })
                }
              >
                Reset preferences (keeps npm settings)
              </button>
            </div>
          )}

          {section === 'editor' && (
            <div className="settings-section">
              <SectionHead
                title="Editor"
                description="Control editing, suggestions and live feedback."
              />

              <div className="settings-group">
                <Toggle
                  checked={settings.wordWrap}
                  onChange={(value) => onSettingsChange({ wordWrap: value })}
                  label="Line Wrap"
                  description="Wrap long lines instead of scrolling horizontally."
                />
                <Toggle
                  checked={settings.vimMode}
                  onChange={(value) => onSettingsChange({ vimMode: value })}
                  label="Vim Keys"
                  description="Use Vim key-bindings inside the editor."
                />
                <Toggle
                  checked={settings.autoCloseBrackets}
                  onChange={(value) => onSettingsChange({ autoCloseBrackets: value })}
                  label="Close Brackets"
                  description="Automatically close brackets and quotes."
                />
                <Toggle
                  checked={settings.fontLigatures}
                  onChange={(value) => onSettingsChange({ fontLigatures: value })}
                  label="Font Ligatures"
                  description="Enable ligatures for supported fonts."
                />
                <Toggle
                  checked={settings.lineNumbers}
                  onChange={(value) => onSettingsChange({ lineNumbers: value })}
                  label="Line Numbers"
                />
                <Toggle
                  checked={settings.invisibles}
                  onChange={(value) => onSettingsChange({ invisibles: value })}
                  label="Invisibles"
                  description="Show spaces, tabs and other invisible characters."
                />
                <Toggle
                  checked={settings.highlightActiveLine}
                  onChange={(value) => onSettingsChange({ highlightActiveLine: value })}
                  label="Active Line"
                  description="Highlight the line containing the cursor."
                />
                <Toggle
                  checked={settings.minimap}
                  onChange={(value) => onSettingsChange({ minimap: value })}
                  label="Minimap"
                  description="Show a small overview of the whole snippet."
                />
              </div>

              <div className="settings-subhead">
                <h4>Language features</h4>
              </div>
              <div className="settings-group">
                <Toggle
                  checked={settings.suggestions}
                  onChange={(value) => onSettingsChange({ suggestions: value })}
                  label="Autocomplete"
                  description="Show suggestions while typing."
                />
                <Toggle
                  checked={settings.inlineDiagnostics}
                  onChange={(value) => onSettingsChange({ inlineDiagnostics: value })}
                  label="Linting"
                  description="Show inline errors and warnings, Error Lens style."
                />
                <Toggle
                  checked={settings.hoverInfo}
                  onChange={(value) => onSettingsChange({ hoverInfo: value })}
                  label="Hover Info"
                  description="Show information on hover."
                />
                <Toggle
                  checked={settings.signatures}
                  onChange={(value) => onSettingsChange({ signatures: value })}
                  label="Signatures"
                  description="Show function signatures while typing."
                />
              </div>

              <div className="field-grid two-column">
                <label className="field">
                  <span>Tab size</span>
                  <select
                    className="text-input"
                    value={settings.tabSize}
                    onChange={(event) =>
                      onSettingsChange({ tabSize: Number(event.target.value) === 4 ? 4 : 2 })
                    }
                  >
                    <option value={2}>2 spaces</option>
                    <option value={4}>4 spaces</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {section === 'formatting' && (
            <div className="settings-section">
              <SectionHead
                title="Formatting"
                description="Run Prettier with these options when formatting or running code."
              />

              <div className="settings-group">
                <Toggle
                  checked={settings.autoFormat}
                  onChange={(value) => onSettingsChange({ autoFormat: value })}
                  label="Auto Format"
                  description="Automatically format code before running it."
                />
              </div>

              <div className="field-grid two-column">
                <label className="field">
                  <span>Print Width</span>
                  <input
                    className="text-input"
                    type="number"
                    min={40}
                    max={160}
                    value={settings.printWidth}
                    onChange={(event) =>
                      onSettingsChange({ printWidth: Number(event.target.value) })
                    }
                  />
                </label>
                <label className="field">
                  <span>Tab Width</span>
                  <input
                    className="text-input"
                    type="number"
                    min={1}
                    max={8}
                    value={settings.formatTabWidth}
                    onChange={(event) =>
                      onSettingsChange({ formatTabWidth: Number(event.target.value) })
                    }
                  />
                </label>
              </div>

              <div className="settings-group">
                <Toggle
                  checked={settings.semi}
                  onChange={(value) => onSettingsChange({ semi: value })}
                  label="Semicolons"
                  description="Print semicolons at the ends of statements."
                />
                <Toggle
                  checked={settings.singleQuote}
                  onChange={(value) => onSettingsChange({ singleQuote: value })}
                  label="Single Quotes"
                  description="Use single quotes instead of double quotes."
                />
                <Toggle
                  checked={settings.jsxSingleQuote}
                  onChange={(value) => onSettingsChange({ jsxSingleQuote: value })}
                  label="JSX Quotes"
                  description="Use single quotes instead of double quotes in JSX."
                />
                <Toggle
                  checked={settings.bracketSpacing}
                  onChange={(value) => onSettingsChange({ bracketSpacing: value })}
                  label="Bracket Spacing"
                  description="Print spaces between brackets in object literals."
                />
              </div>

              <div className="field-grid">
                <label className="field">
                  <span>Quote Props</span>
                  <select
                    className="text-input"
                    value={settings.quoteProps}
                    onChange={(event) =>
                      onSettingsChange({
                        quoteProps: event.target.value as EditorSettings['quoteProps']
                      })
                    }
                  >
                    <option value="as-needed">as-needed</option>
                    <option value="consistent">consistent</option>
                    <option value="preserve">preserve</option>
                  </select>
                </label>
                <label className="field">
                  <span>Trailing Commas</span>
                  <select
                    className="text-input"
                    value={settings.trailingComma}
                    onChange={(event) =>
                      onSettingsChange({
                        trailingComma: event.target.value as EditorSettings['trailingComma']
                      })
                    }
                  >
                    <option value="none">none</option>
                    <option value="es5">es5</option>
                    <option value="all">all</option>
                  </select>
                </label>
                <label className="field">
                  <span>Arrow Function Parentheses</span>
                  <select
                    className="text-input"
                    value={settings.arrowParens}
                    onChange={(event) =>
                      onSettingsChange({
                        arrowParens: event.target.value as EditorSettings['arrowParens']
                      })
                    }
                  >
                    <option value="always">always</option>
                    <option value="avoid">avoid</option>
                  </select>
                </label>
              </div>
            </div>
          )}

          {section === 'appearance' && (
            <div className="settings-section">
              <SectionHead
                title="Appearance"
                description="Themes, typography and the bars around the editor."
              />

              <div className="settings-subhead">
                <h4>Theme mode</h4>
                <p>Choose Light, Dark, or follow the operating system automatically.</p>
              </div>
              <div className="theme-mode-grid" role="radiogroup" aria-label="Theme mode">
                {THEME_MODES.map((mode) => {
                  const active = settings.themeMode === mode.value
                  return (
                    <button
                      key={mode.value}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`theme-mode-card ${active ? 'is-active' : ''}`}
                      onClick={() => {
                        if (mode.value === 'light') {
                          onSettingsChange({
                            themeMode: 'light',
                            theme: isLightTheme(settings.theme) ? settings.theme : 'jssandbox-light'
                          })
                        } else if (mode.value === 'dark') {
                          onSettingsChange({
                            themeMode: 'dark',
                            theme: isLightTheme(settings.theme) ? 'jssandbox-dark' : settings.theme
                          })
                        } else {
                          onSettingsChange({ themeMode: 'system' })
                        }
                      }}
                    >
                      <span className={`theme-mode-dot ${mode.value}`} aria-hidden="true" />
                      <span className="theme-mode-copy">
                        <strong>{mode.label}</strong>
                        <small>{mode.hint}</small>
                      </span>
                      {active && <span className="theme-mode-check">✓</span>}
                    </button>
                  )
                })}
              </div>
              {settings.themeMode === 'system' && (
                <p className="theme-mode-note">
                  System mode uses Daylight when your computer is in light appearance, and your
                  selected dark palette when it is in dark appearance.
                </p>
              )}

              <div className="settings-subhead">
                <h4>Theme palette</h4>
                <p>The interface and syntax colors update together.</p>
              </div>
              <div className="theme-grid">
                {THEMES.map((theme) => (
                  <button
                    key={theme.id}
                    type="button"
                    className={`theme-card ${effectiveTheme === theme.id ? 'is-active' : ''}`}
                    onClick={() =>
                      onSettingsChange({
                        theme: theme.id as ThemeId,
                        themeMode: isLightTheme(theme.id) ? 'light' : 'dark'
                      })
                    }
                  >
                    <span className="theme-swatches">
                      {theme.swatches.map((color) => (
                        <span key={color} style={{ background: color }} />
                      ))}
                    </span>
                    <span className="theme-copy">
                      <strong>{theme.label}</strong>
                      <small>{theme.description}</small>
                    </span>
                    {effectiveTheme === theme.id && <span className="theme-check">✓</span>}
                  </button>
                ))}
              </div>

              <div className="field-grid two-column">
                <label className="field">
                  <span>Font</span>
                  <select
                    className="text-input mono"
                    value={settings.fontFamily}
                    onChange={(event) => onSettingsChange({ fontFamily: event.target.value })}
                  >
                    {FONT_OPTIONS.map((font) => (
                      <option key={font.label} value={font.value}>
                        {font.label}
                      </option>
                    ))}
                    {!FONT_OPTIONS.some((font) => font.value === settings.fontFamily) && (
                      <option value={settings.fontFamily}>Custom</option>
                    )}
                  </select>
                </label>
                <label className="field range-field">
                  <span>
                    Font Size <strong>{settings.fontSize.toFixed(1)}px</strong>
                  </span>
                  <input
                    type="range"
                    min={10}
                    max={24}
                    step={0.5}
                    value={settings.fontSize}
                    onChange={(event) => onSettingsChange({ fontSize: Number(event.target.value) })}
                  />
                </label>
              </div>

              <div className="settings-subhead">
                <h4>Accessibility</h4>
                <p>High contrast and reduced motion respect your viewing preferences.</p>
              </div>
              <div className="settings-group">
                <Toggle
                  checked={settings.highContrast}
                  onChange={(value) => onSettingsChange({ highContrast: value })}
                  label="High contrast"
                  description="Strengthen text, borders, focus outlines and status colors for a high-contrast workspace."
                />
                <Toggle
                  checked={settings.reduceMotion}
                  onChange={(value) => onSettingsChange({ reduceMotion: value })}
                  label="Reduce motion"
                  description="Minimize animations and transitions (OS reduced-motion preferences are also honoured)."
                />
              </div>

              <div className="settings-group">
                <Toggle
                  checked={settings.showTabBarSingle}
                  onChange={(value) => onSettingsChange({ showTabBarSingle: value })}
                  label="Tab Bar"
                  description="Show the tab bar when there is only a single tab."
                />
                <Toggle
                  checked={settings.showActivityBar}
                  onChange={(value) => onSettingsChange({ showActivityBar: value })}
                  label="Activity Bar"
                  description="Show the left activity bar."
                />
                <Toggle
                  checked={settings.showStatusBar}
                  onChange={(value) => onSettingsChange({ showStatusBar: value })}
                  label="Status Bar"
                  description="Show the bottom runtime and language bar."
                />
              </div>
            </div>
          )}

          {section === 'ai' && (
            <AiSettingsPanel
              config={aiConfig}
              hasKey={hasAiKey}
              online={online}
              onChange={onAiConfigChange}
              onKeyStatusChange={onAiKeyStatusChange}
            />
          )}

          {section === 'packages' && (
            <PackagesPanel
              cwd={cwd}
              npmPath={settings.npmPath}
              npmrc={settings.npmrc}
              missingTypes={missingTypes}
              online={online}
              onNpmPathChange={(value) => onSettingsChange({ npmPath: value })}
              onNpmrcChange={(value) => onSettingsChange({ npmrc: value })}
              onPackagesChanged={onPackagesChanged}
            />
          )}

          {section === 'environment' && (
            <div className="settings-section">
              <div className="settings-section-head">
                <div>
                  <h3>Environment profiles</h3>
                  <p>
                    Keep separate variable sets for dev, staging and production. The active profile
                    is passed to runs as <code>process.env</code> and exposed to the Browser preview
                    too.
                  </p>
                </div>
                <button type="button" className="primary-button small" onClick={onAddEnv}>
                  Add variable
                </button>
              </div>

              {(() => {
                const activeProfile =
                  envProfiles.find((profile) => profile.id === activeProfileId) ?? envProfiles[0]
                if (!activeProfile) return null
                return (
                  <>
                    <div className="env-profile-bar">
                      <label className="field env-profile-select">
                        <span>Active profile (used for the next run)</span>
                        <select
                          className="text-input"
                          value={activeProfile.id}
                          onChange={(event) => onSelectProfile(event.target.value)}
                          aria-label="Active environment profile"
                        >
                          {envProfiles.map((profile) => (
                            <option key={profile.id} value={profile.id}>
                              {profile.name || 'Untitled profile'} ({profile.vars.length})
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="field env-profile-name">
                        <span>Profile name</span>
                        <input
                          className="text-input"
                          value={activeProfile.name}
                          onChange={(event) =>
                            onUpdateProfile(activeProfile.id, { name: event.target.value })
                          }
                          placeholder="Staging"
                          maxLength={80}
                        />
                      </label>
                      <button type="button" className="ghost-button small" onClick={onAddProfile}>
                        Add profile
                      </button>
                      <button
                        type="button"
                        className="ghost-button small danger"
                        onClick={() => onRemoveProfile(activeProfile.id)}
                        disabled={envProfiles.length <= 1}
                        title={
                          envProfiles.length <= 1
                            ? 'Keep at least one environment profile'
                            : 'Delete this profile'
                        }
                      >
                        Delete profile
                      </button>
                    </div>
                    <label className="field env-profile-url">
                      <span>Base URL</span>
                      <input
                        className="text-input mono"
                        value={activeProfile.baseUrl}
                        onChange={(event) =>
                          onUpdateProfile(activeProfile.id, { baseUrl: event.target.value })
                        }
                        placeholder="https://staging.api.example.com"
                        spellCheck={false}
                        autoComplete="off"
                      />
                      <small className="settings-note">
                        Exposed as <code>API_BASE_URL</code> for this profile unless a variable with
                        that key is defined below.
                      </small>
                    </label>
                  </>
                )
              })()}

              {envVars.length === 0 ? (
                <div className="env-empty">
                  <KeyIcon />
                  <h4>No variables in this profile</h4>
                  <p>
                    Add things like <code>API_URL</code> or <code>NODE_ENV</code>. Each profile
                    keeps its own set, stored locally on this machine.
                  </p>
                </div>
              ) : (
                <div className="env-list">
                  {envVars.map((entry) => {
                    const keyValid = !entry.key || VALID_ENV_KEY.test(entry.key)
                    return (
                      <div
                        className={`env-row ${entry.enabled ? '' : 'is-disabled'}`}
                        key={entry.id}
                      >
                        <label className="check-box" title="Enable or disable this variable">
                          <input
                            type="checkbox"
                            checked={entry.enabled}
                            onChange={(event) =>
                              onUpdateEnv(entry.id, { enabled: event.target.checked })
                            }
                            aria-label={`Enable ${entry.key || 'variable'}`}
                          />
                        </label>
                        <div className="env-fields">
                          <input
                            className={`text-input mono ${keyValid ? '' : 'is-invalid'}`}
                            value={entry.key}
                            onChange={(event) => onUpdateEnv(entry.id, { key: event.target.value })}
                            placeholder="KEY"
                            spellCheck={false}
                            aria-label="Environment variable key"
                          />
                          <input
                            className="text-input mono"
                            type={entry.secret ? 'password' : 'text'}
                            value={entry.value}
                            onChange={(event) =>
                              onUpdateEnv(entry.id, { value: event.target.value })
                            }
                            placeholder={entry.secret ? 'secret value' : 'value'}
                            spellCheck={false}
                            autoComplete="off"
                            aria-label={`Value for ${entry.key || 'environment variable'}`}
                          />
                        </div>
                        <label
                          className="env-secret-toggle"
                          title="Mask this value in the UI and redact it from logs, run history and exports"
                        >
                          <input
                            type="checkbox"
                            checked={entry.secret === true}
                            onChange={(event) =>
                              onUpdateEnv(entry.id, { secret: event.target.checked })
                            }
                          />
                          <span>Secret</span>
                        </label>
                        <button
                          type="button"
                          className="icon-button subtle"
                          onClick={() => onRemoveEnv(entry.id)}
                          title="Remove variable"
                          aria-label="Remove environment variable"
                        >
                          <TrashIcon />
                        </button>
                        {!keyValid && (
                          <div className="env-row-error">
                            Keys must start with a letter or underscore and contain only letters,
                            numbers, and underscores.
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )}

              <p className="settings-note">
                Disabled or invalid keys are skipped. Reserved system and runner variables cannot be
                overridden. Values are stored locally and not encrypted. Values marked Secret are
                masked in the UI and redacted from logs, run history and bug capsules; standalone
                HTML exports omit environment values. Only the active profile is sent to a run;
                switch profiles before running.
              </p>
            </div>
          )}

          {section === 'advanced' && (
            <div className="settings-section">
              <SectionHead
                title="Advanced"
                description="Protection, undefined results and update behavior."
              />

              <div className="settings-group">
                <Toggle
                  checked={settings.showUndefined}
                  onChange={(value) => onSettingsChange({ showUndefined: value })}
                  label="Show Undefined"
                  description="Show top-level expression results even when their value is undefined."
                />
                <Toggle
                  checked={settings.loopProtection}
                  onChange={(value) => onSettingsChange({ loopProtection: value })}
                  label="Loop Protection"
                  description="Stop snippets that run for too long. Turn off to allow long-running code; use Stop to cancel it."
                />
                <Toggle
                  checked={settings.autoUpdates}
                  onChange={(value) => onSettingsChange({ autoUpdates: value })}
                  label="Auto Updates"
                  description="Check GitHub Releases on launch and every four hours while JsSandbox is open."
                />
              </div>

              <label className="field">
                <span>Update feed or GitHub repository</span>
                <input
                  className="text-input mono"
                  value={settings.updateFeed}
                  onChange={(event) => onSettingsChange({ updateFeed: event.target.value })}
                  placeholder="https://github.com/malikrajat/JSandbox"
                  spellCheck={false}
                />
                <small>
                  Optional, HTTPS only. Accepts a JSON feed with <code>version</code>,{' '}
                  <code>url</code>, <code>sha256</code> and <code>notes</code>, a GitHub repository
                  such as <code>owner/repo</code>, or a GitHub repository URL. Leave empty to use
                  the repository configured for this build.
                </small>
              </label>

              <div className="update-check">
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => void checkUpdates()}
                  disabled={updateBusy}
                >
                  {updateBusy ? 'Checking…' : 'Check for updates'}
                </button>
                {updateResult && onShowUpdate && (
                  <button
                    type="button"
                    className="primary-button small"
                    onClick={() => onShowUpdate(updateResult)}
                  >
                    Review update
                  </button>
                )}
                {updateMessage && <span className="update-message">{updateMessage}</span>}
                {updateUrl && (
                  <a className="update-link" href={updateUrl} target="_blank" rel="noreferrer">
                    Download update
                  </a>
                )}
              </div>

              <p className="settings-note">
                On Windows, Update now downloads the installer over HTTPS, verifies its SHA-256
                checksum and opens it; JsSandbox then closes so the installer can replace the app.
                Releases without a published checksum open in your browser instead of running
                automatically. Skip a version to stop its prompt, or use “Remind me later” to
                suppress the prompt for 24 hours.
              </p>
            </div>
          )}

          {section === 'data' && (
            <div className="settings-section">
              <SectionHead
                title="Data & backup"
                description="Everything JsSandbox stores locally, in one restorable archive."
              />
              <div className="data-backup-grid">
                <div className="data-backup-card">
                  <DownloadIcon />
                  <div>
                    <h4>Export all data</h4>
                    <p>
                      Save tabs, snippets, environment profiles, run history, regression pins,
                      snapshots, benchmark baselines, settings and recent files as one JSON archive.
                    </p>
                    <button
                      type="button"
                      className="primary-button small"
                      onClick={onExportData}
                      disabled={!onExportData}
                    >
                      Export backup…
                    </button>
                  </div>
                </div>
                <div className="data-backup-card">
                  <KeyIcon />
                  <div>
                    <h4>Import backup</h4>
                    <p>
                      Restore an archive created by JsSandbox. Existing local data is replaced after
                      you confirm the summary, then the app reloads.
                    </p>
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={onImportData}
                      disabled={!onImportData}
                    >
                      Import backup…
                    </button>
                  </div>
                </div>
              </div>
              <p className="settings-note">
                The archive is plain JSON and can contain sensitive local values such as non-secret
                environment variables and npmrc contents. Store it somewhere safe. AI provider API
                keys live in the operating-system keychain and are not included.
              </p>
            </div>
          )}
        </div>
      </div>
    </Modal>
  )
}

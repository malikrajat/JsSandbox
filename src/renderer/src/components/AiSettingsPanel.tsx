import { useEffect, useState } from 'react'
import type { AiConfig } from '../types'
import {
  AI_PROVIDERS,
  AI_PROVIDER_GROUPS,
  getAiProvider
} from '../types'
import { EyeIcon, EyeOffIcon, KeyIcon, RefreshIcon } from './icons'

interface AiSettingsPanelProps {
  config: AiConfig
  hasKey: boolean
  online?: boolean
  onChange: (patch: Partial<AiConfig>) => void
  onKeyStatusChange: (hasKey: boolean) => void
}

const IS_WINDOWS =
  typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent)

const SECURE_STORAGE_LABEL = IS_WINDOWS
  ? 'Windows DPAPI credential storage'
  : "the operating system's secure storage"

export function AiSettingsPanel({
  config,
  hasKey,
  online = true,
  onChange,
  onKeyStatusChange
}: AiSettingsPanelProps) {
  const [keyInput, setKeyInput] = useState('')
  const [showKey, setShowKey] = useState(false)
  const [status, setStatus] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [testResult, setTestResult] = useState<string | null>(null)
  const [models, setModels] = useState<string[]>([])
  const [modelsLoading, setModelsLoading] = useState(false)
  const [modelsError, setModelsError] = useState<string | null>(null)

  const preset = getAiProvider(config.provider)
  const keyRequired = preset.keyRequired
  const providerReady = hasKey || !keyRequired
  const canTest = !busy && (providerReady || !!keyInput.trim())

  useEffect(() => {
    setStatus(null)
    setError(null)
    setTestResult(null)
    setModels([])
    setModelsError(null)
    setModelsLoading(false)
  }, [config.provider, config.baseUrl])

  useEffect(() => {
    if (!providerReady) {
      setModels([])
      setModelsError(null)
      setModelsLoading(false)
      return
    }
    let cancelled = false
    const timer = window.setTimeout(() => {
      setModelsLoading(true)
      setModelsError(null)
      window.jssandbox
        .aiModels({
          provider: config.protocol,
          providerId: config.provider,
          baseUrl: config.baseUrl,
          apiKeyRequired: keyRequired
        })
        .then((result) => {
          if (!cancelled) setModels(result.models)
        })
        .catch((reason) => {
          if (!cancelled) {
            setModelsError(reason instanceof Error ? reason.message : String(reason))
          }
        })
        .finally(() => {
          if (!cancelled) setModelsLoading(false)
        })
    }, 600)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    config.baseUrl,
    config.protocol,
    config.provider,
    keyRequired,
    providerReady
  ])

  const refreshModels = async () => {
    setModelsLoading(true)
    setModelsError(null)
    try {
      const result = await window.jssandbox.aiModels({
        provider: config.protocol,
        providerId: config.provider,
        baseUrl: config.baseUrl,
        apiKeyRequired: keyRequired,
        apiKey: keyInput.trim() || undefined
      })
      setModels(result.models)
    } catch (reason) {
      setModelsError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setModelsLoading(false)
    }
  }

  const saveKey = async () => {
    if (!keyInput.trim()) {
      setError('Paste an API key first.')
      return
    }
    setBusy(true)
    setError(null)
    try {
      await window.jssandbox.setApiKey(config.provider, keyInput.trim())
      onKeyStatusChange(true)
      setKeyInput('')
      setStatus(`API key saved for ${preset.label} in ${SECURE_STORAGE_LABEL}.`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  const clearKey = async () => {
    setBusy(true)
    setError(null)
    try {
      await window.jssandbox.clearApiKey(config.provider)
      onKeyStatusChange(false)
      setStatus(`API key removed for ${preset.label}.`)
      setTestResult(null)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  const test = async () => {
    if (!canTest) {
      setError('Save an API key before testing.')
      return
    }
    setBusy(true)
    setError(null)
    setTestResult(null)
    try {
      const response = await window.jssandbox.aiChat({
        provider: config.protocol,
        providerId: config.provider,
        baseUrl: config.baseUrl,
        model: config.model,
        apiKeyRequired: keyRequired,
        apiKey: keyInput.trim() || undefined,
        system: 'You are a connectivity test. Reply briefly.',
        messages: [{ role: 'user', content: 'Reply with exactly: OK' }]
      })
      setTestResult(`Connected. ${preset.label} replied: ${response.text.slice(0, 200)}`)
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason))
    } finally {
      setBusy(false)
    }
  }

  const handleProviderChange = (providerId: string) => {
    const next = getAiProvider(providerId)
    onChange({
      provider: next.id,
      protocol: next.protocol,
      baseUrl: next.baseUrl,
      model: next.model
    })
    setKeyInput('')
  }

  const modelSuggestions = models.length > 0 ? models : preset.suggestions

  return (
    <div className="settings-section ai-settings-panel">
      <div className="settings-section-head">
        <div>
          <h3>AI assistant</h3>
          <p>
            Bring your own key. Requests run in the Rust backend (Tauri), keyed per provider.
            The assistant can read the active tab and its errors, then apply returned code
            back to the editor.
          </p>
        </div>
      </div>

      {!online && (
        <div className="ai-offline-note" role="note">
          You are offline. Cloud AI providers need a connection; a local model server such as
          Ollama or LM Studio may still work. Local snippets are unaffected.
        </div>
      )}

      <div className="field-grid two-column">
        <label className="field">
          <span>Provider</span>
          <select
            className="text-input"
            value={config.provider}
            onChange={(event) => handleProviderChange(event.target.value)}
          >
            {AI_PROVIDER_GROUPS.map((group) => (
              <optgroup key={group} label={group}>
                {AI_PROVIDERS.filter((provider) => provider.group === group).map(
                  (provider) => (
                    <option key={provider.id} value={provider.id}>
                      {provider.label}
                    </option>
                  )
                )}
              </optgroup>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Model</span>
          <div className="model-row">
            <input
              className="text-input mono"
              list="ai-model-options"
              value={config.model}
              onChange={(event) => onChange({ model: event.target.value })}
              placeholder="Model name"
              spellCheck={false}
            />
            <datalist id="ai-model-options">
              {modelSuggestions.map((model) => (
                <option key={model} value={model} />
              ))}
            </datalist>
            <button
              type="button"
              className="icon-button"
              onClick={() => void refreshModels()}
              title="Refresh model list"
              aria-label="Refresh model list"
              disabled={modelsLoading || (!providerReady && !keyInput.trim())}
            >
              <RefreshIcon />
            </button>
          </div>
          {models.length > 0 && (
            <small>
              {models.length} models available. Pick one or type a custom model name.
            </small>
          )}
          {models.length === 0 && !modelsLoading && !modelsError && (
            <small>
              Suggested models: {preset.suggestions.join(', ')}. You can also type a custom
              name.
            </small>
          )}
          {modelsLoading && <small>Loading models…</small>}
          {modelsError && <div className="form-error">{modelsError}</div>}
        </label>
      </div>

      <label className="field">
        <span>API base URL</span>
        <input
          className="text-input mono"
          value={config.baseUrl}
          onChange={(event) => onChange({ baseUrl: event.target.value })}
          placeholder={preset.baseUrl}
        />
        <small>
          {preset.label}
          {preset.note ? ` — ${preset.note}` : '. Works with any compatible API endpoint.'}
        </small>
      </label>

      <label className="field">
        <span>API key{keyRequired ? '' : ' (optional)'}</span>
        <div className="key-row">
          <div className="key-input-wrap">
            <KeyIcon />
            <input
              className="text-input mono"
              type={showKey ? 'text' : 'password'}
              value={keyInput}
              onChange={(event) => setKeyInput(event.target.value)}
              placeholder={
                hasKey
                  ? 'A key is already saved'
                  : keyRequired
                    ? 'Paste your API key'
                    : 'Optional API key'
              }
              autoComplete="off"
              spellCheck={false}
            />
            <button
              type="button"
              className="icon-button subtle"
              onClick={() => setShowKey((value) => !value)}
              aria-label={showKey ? 'Hide API key' : 'Show API key'}
            >
              {showKey ? <EyeOffIcon /> : <EyeIcon />}
            </button>
          </div>
          <button
            type="button"
            className="primary-button"
            onClick={() => void saveKey()}
            disabled={busy || !keyInput.trim()}
          >
            Save key
          </button>
        </div>
        <small>
          Encrypted with {SECURE_STORAGE_LABEL} when available. If secure storage
          fails, the key falls back to the local <code>secrets.json</code> app-data
          file (user-only permissions on Unix) unless{' '}
          <code>JSSANDBOX_REQUIRE_SECURE_SECRETS=1</code> is set. Keys are keyed
          per provider and never sent back to the page. The assistant sends the
          current tab code and diagnostics you include to the selected provider.
          {preset.keyUrl && (
            <>
              {' '}
              Get a key from{' '}
              <a href={preset.keyUrl} target="_blank" rel="noreferrer">
                {preset.label}
              </a>
              .
            </>
          )}
        </small>
      </label>

      <div className="ai-key-status-row">
        <span
          className={`ai-key-status ${hasKey ? 'has-key' : keyRequired ? '' : 'optional'}`}
        >
          {hasKey ? 'Key saved' : keyRequired ? 'No key saved' : 'No key needed'}
        </span>
        {hasKey && (
          <button
            type="button"
            className="ghost-button small danger"
            onClick={() => void clearKey()}
            disabled={busy}
          >
            Remove key
          </button>
        )}
        <button
          type="button"
          className="ghost-button small"
          onClick={() => void test()}
          disabled={!canTest}
        >
          Test connection
        </button>
        <button
          type="button"
          className="ghost-button small"
          onClick={() =>
            onChange({
              protocol: preset.protocol,
              baseUrl: preset.baseUrl,
              model: preset.model
            })
          }
          title="Restore this provider's default URL and model"
        >
          Reset endpoint &amp; model
        </button>
      </div>

      <label className="field">
        <span>System prompt</span>
        <textarea
          className="text-area"
          value={config.systemPrompt}
          onChange={(event) => onChange({ systemPrompt: event.target.value })}
          rows={4}
        />
      </label>

      {status && <div className="form-success">{status}</div>}
      {error && <div className="form-error">{error}</div>}
      {testResult && <div className="form-success">{testResult}</div>}
    </div>
  )
}

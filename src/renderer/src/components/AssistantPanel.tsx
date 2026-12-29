import { useEffect, useMemo, useRef, useState } from 'react'
import type { AiChatRequest } from '../../../shared/types'
import type {
  AiConfig,
  AiChatMessage,
  AssistantRequest,
  AssistantRequestKind,
  AssistantVerification,
  Tab
} from '../types'
import { LANGUAGE_LABELS, getAiProvider } from '../types'
import { applyHunks, diffHunks, diffStats } from '../lib/diff'
import { redactAiRequest, type SecretFinding } from '../lib/privacy'
import { newId } from '../lib/storage'
import { AiPayloadPreviewDialog } from './AiPayloadPreviewDialog'
import { CloseIcon, EyeIcon, SettingsIcon, SparkIcon, TrashIcon } from './icons'

interface AssistantPanelProps {
  open: boolean
  tab: Tab
  config: AiConfig
  hasKey: boolean
  canUndo?: boolean
  online?: boolean
  secretValues?: string[]
  request?: AssistantRequest | null
  verification?: AssistantVerification | null
  onClose: () => void
  onOpenSettings: () => void
  onInsert: (code: string, mode: 'replace' | 'append', tabId?: string) => void
  onUndo?: () => void
  onVerifyApplied?: (tabId: string) => void
  onExplainRun?: () => void
  onClearVerification?: () => void
  getDiagnostics?: () => string
}

interface SendOptions {
  kind?: AssistantRequestKind
  extraContext?: string
  skipDefaultContext?: boolean
  forceEdit?: boolean
}

interface BuiltRequest {
  prompt: string
  request: AiChatRequest
  findings: SecretFinding[]
  total: number
  wantsEdit: boolean
  kind: AssistantRequestKind
}

const SUGGESTIONS = [
  'Explain this snippet',
  'Fix the errors in this code',
  'Add error handling',
  'Convert this to TypeScript'
]

const EXTENSIONS: Record<Tab['language'], string> = {
  javascript: 'js',
  typescript: 'ts',
  jsx: 'jsx',
  tsx: 'tsx'
}

const AUTO_APPLY_KEY = 'jssandbox:ai-auto-apply.v2'

const EDIT_INSTRUCTION =
  'The user wants the current snippet changed. Return the complete updated file in a single fenced code block, without placeholders or omitted code. Keep any explanation outside the code block brief.'

const EDIT_INTENT =
  /\b(fix|fixes|fixing|repair|repairs|update|updates|change|changes|modify|refactor|rewrite|convert|apply|replace|insert|append|correct|resolve|patch|debug|improve|enhance|optimi[sz]e|simplify|clean|format|rename|implement|remove|delete|add|create|handle|support|adjust|make|ensure)\b/i

function isEditRequest(text: string): boolean {
  return EDIT_INTENT.test(text)
}

function extractCodeBlocks(text: string): string[] {
  const blocks: string[] = []
  const pattern = /```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)```/g
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    const code = match[1].replace(/\r?\n$/, '')
    if (code.trim()) blocks.push(code)
  }

  return blocks
}

function codeFromMessage(text: string): string | null {
  const match = text.match(/```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)```/)
  if (match?.[1]?.trim()) return match[1].replace(/\r?\n$/, '')
  return null
}

function splitMessage(text: string): Array<{ type: 'text' | 'code'; content: string }> {
  const parts: Array<{ type: 'text' | 'code'; content: string }> = []
  const pattern = /```[a-zA-Z0-9_-]*\r?\n([\s\S]*?)```/g
  let lastIndex = 0
  let match: RegExpExecArray | null

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push({ type: 'text', content: text.slice(lastIndex, match.index) })
    }
    parts.push({ type: 'code', content: match[1].replace(/\r?\n$/, '') })
    lastIndex = pattern.lastIndex
  }

  if (lastIndex < text.length) {
    parts.push({ type: 'text', content: text.slice(lastIndex) })
  }

  return parts.length > 0 ? parts : [{ type: 'text', content: text }]
}

function loadAutoApply(): boolean {
  try {
    return localStorage.getItem(AUTO_APPLY_KEY) === 'true'
  } catch {
    return false
  }
}

export function AssistantPanel({
  open,
  tab,
  config,
  hasKey,
  canUndo = false,
  online = true,
  secretValues = [],
  request,
  verification,
  onClose,
  onOpenSettings,
  onInsert,
  onUndo,
  onVerifyApplied,
  onExplainRun,
  onClearVerification,
  getDiagnostics
}: AssistantPanelProps) {
  const [messages, setMessages] = useState<AiChatMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [includeCode, setIncludeCode] = useState(true)
  const [autoApply, setAutoApply] = useState(loadAutoApply)
  const [insertedId, setInsertedId] = useState<string | null>(null)
  const [autoAppliedId, setAutoAppliedId] = useState<string | null>(null)
  const [rejectedHunks, setRejectedHunks] = useState<Record<string, number[]>>({})
  const [fixMessageIds, setFixMessageIds] = useState<Set<string>>(() => new Set())
  const [preview, setPreview] = useState<{ built: BuiltRequest; pending: boolean } | null>(null)
  const [lastPrivacy, setLastPrivacy] = useState<{
    findings: SecretFinding[]
    total: number
  } | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const handledRequestRef = useRef('')
  const sendRef = useRef<((text?: string, options?: SendOptions) => Promise<void>) | null>(null)

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [messages, busy])

  useEffect(() => {
    if (open) window.setTimeout(() => inputRef.current?.focus(), 80)
  }, [open])

  useEffect(() => {
    try {
      localStorage.setItem(AUTO_APPLY_KEY, String(autoApply))
    } catch {
      // Local storage is optional; keep the in-memory preference.
    }
  }, [autoApply])

  const usableMessages = useMemo(
    () =>
      messages
        .filter((message) => !message.error)
        .map((message) => ({ role: message.role, content: message.content })),
    [messages]
  )

  useEffect(() => {
    if (!open || !request) return
    if (handledRequestRef.current === request.id) return
    handledRequestRef.current = request.id
    void sendRef.current?.(request.prompt, {
      kind: request.kind ?? 'default',
      extraContext: request.context,
      skipDefaultContext: true,
      forceEdit: request.kind === 'fix'
    })
  }, [open, request])

  if (!open) return null

  const markInserted = (id: string) => {
    setInsertedId(id)
    window.setTimeout(() => {
      setInsertedId((current) => (current === id ? null : current))
    }, 1_600)
  }

  const buildRequest = (prompt: string, options?: SendOptions): BuiltRequest => {
    const provider = getAiProvider(config.provider)
    const kind = options?.kind ?? 'default'
    const wantsEdit =
      kind === 'explain'
        ? false
        : kind === 'fix' ||
          (includeCode && (options?.forceEdit || isEditRequest(prompt)) && !!tab.code.trim())
    const contextParts: string[] = []

    if (options?.extraContext) {
      contextParts.push(options.extraContext)
    } else if (!options?.skipDefaultContext) {
      if (includeCode && tab.code.trim()) {
        contextParts.push(
          `Current ${LANGUAGE_LABELS[tab.language]} code:\n\`\`\`${EXTENSIONS[tab.language]}\n${tab.code}\n\`\`\``
        )
      }

      if (includeCode) {
        const diagnostics = getDiagnostics?.().trim()
        if (diagnostics) {
          contextParts.push(`Current editor errors and warnings:\n\`\`\`\n${diagnostics}\n\`\`\``)
        }
      }
    }

    const context = contextParts.length > 0 ? `\n\n${contextParts.join('\n\n')}` : ''
    const system = [config.systemPrompt.trim(), wantsEdit ? EDIT_INSTRUCTION : '']
      .filter(Boolean)
      .join('\n\n')

    const raw: AiChatRequest = {
      provider: config.protocol,
      providerId: config.provider,
      baseUrl: config.baseUrl,
      model: config.model,
      apiKeyRequired: provider.keyRequired,
      system,
      messages: [...usableMessages, { role: 'user', content: prompt + context }]
    }
    const redacted = redactAiRequest(raw, secretValues)
    return {
      prompt,
      request: redacted.request,
      findings: redacted.findings,
      total: redacted.total,
      wantsEdit,
      kind
    }
  }

  const dispatchSend = async (built: BuiltRequest) => {
    setPreview(null)
    const userMessage: AiChatMessage = {
      id: newId(),
      role: 'user',
      content: built.prompt
    }
    setMessages((previous) => [...previous, userMessage])
    setInput('')
    setBusy(true)
    setLastPrivacy(built.total > 0 ? { findings: built.findings, total: built.total } : null)

    try {
      const response = await window.jssandbox.aiChat(built.request)

      const assistantMessage: AiChatMessage = {
        id: newId(),
        role: 'assistant',
        content: response.text
      }
      if (built.kind === 'fix') {
        setFixMessageIds((previous) => {
          const next = new Set(previous)
          next.add(assistantMessage.id)
          return next
        })
      }
      setMessages((previous) => [...previous, assistantMessage])

      // Auto-apply is opt-in. By default the user reviews the returned code and
      // applies it explicitly; every applied edit can be reverted with Undo.
      if (built.wantsEdit && autoApply) {
        const blocks = extractCodeBlocks(response.text)
        if (blocks.length === 1) {
          onInsert(blocks[0], 'replace', tab.id)
          setAutoAppliedId(assistantMessage.id)
          markInserted(assistantMessage.id)
          if (built.kind === 'fix') onVerifyApplied?.(tab.id)
        }
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : String(reason)
      setMessages((previous) => [
        ...previous,
        { id: newId(), role: 'assistant', content: message, error: true }
      ])
    } finally {
      setBusy(false)
    }
  }

  const send = async (text?: string, options?: SendOptions) => {
    const prompt = (text ?? input).trim()
    if (!prompt || busy) return
    if (!hasKey) {
      onOpenSettings()
      return
    }

    const built = buildRequest(prompt, options)
    if (built.total > 0) {
      setPreview({ built, pending: true })
      return
    }
    await dispatchSend(built)
  }
  sendRef.current = send

  const openPayloadPreview = () => {
    const prompt = input.trim()
    if (!prompt || busy) return
    if (!hasKey) {
      onOpenSettings()
      return
    }
    setPreview({ built: buildRequest(prompt), pending: false })
  }

  const insert = (message: AiChatMessage, code: string, mode: 'replace' | 'append') => {
    onInsert(code, mode, tab.id)
    markInserted(message.id)
    if (fixMessageIds.has(message.id)) {
      setFixMessageIds((previous) => {
        const next = new Set(previous)
        next.delete(message.id)
        return next
      })
      onVerifyApplied?.(tab.id)
    }
  }

  const clearChat = () => {
    setMessages([])
    setInsertedId(null)
    setAutoAppliedId(null)
    setRejectedHunks({})
    setFixMessageIds(new Set())
    setPreview(null)
    setLastPrivacy(null)
  }

  return (
    <>
      <aside className="assistant-drawer" aria-label="AI assistant">
        <header className="assistant-head">
          <div className="assistant-title">
            <span className="assistant-icon">
              <SparkIcon />
            </span>
            <div>
              <strong>AI assistant</strong>
              <span>{config.model || 'Not configured'}</span>
            </div>
          </div>
          <div className="assistant-head-actions">
            <button
              type="button"
              className="icon-button"
              onClick={onOpenSettings}
              title="AI settings"
              aria-label="AI settings"
            >
              <SettingsIcon />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={clearChat}
              title="Clear chat"
              aria-label="Clear chat"
            >
              <TrashIcon />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={onClose}
              title="Close assistant"
              aria-label="Close assistant"
            >
              <CloseIcon />
            </button>
          </div>
        </header>

        {!online && (
          <div className="assistant-offline-note" role="status">
            Offline: cloud AI providers need a connection; local model servers may still work. Local
            snippets are unaffected.
          </div>
        )}

        {verification && (
          <div className={`assistant-verification is-${verification.status}`} role="status">
            <div>
              <strong>
                {verification.status === 'running'
                  ? 'Verifying fix…'
                  : verification.status === 'passed'
                    ? 'Fix verified'
                    : 'Fix still failing'}
              </strong>
              <span>{verification.message}</span>
              {verification.detail && <code>{verification.detail}</code>}
            </div>
            {verification.status !== 'running' && onClearVerification && (
              <button
                type="button"
                className="icon-button subtle"
                onClick={onClearVerification}
                aria-label="Dismiss verification"
                title="Dismiss"
              >
                <CloseIcon />
              </button>
            )}
          </div>
        )}

        {!hasKey && (
          <div className="assistant-setup">
            <SparkIcon />
            <div>
              <strong>Add an API key to start</strong>
              <p>JsSandbox uses your own provider key. It is stored in the Rust backend.</p>
            </div>
            <button type="button" className="primary-button small" onClick={onOpenSettings}>
              Set up AI
            </button>
          </div>
        )}

        <div className="assistant-messages" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="assistant-empty">
              <div className="assistant-empty-icon">
                <SparkIcon />
              </div>
              <h3>Ask about your code</h3>
              <p>
                Generate a snippet, fix an error, or get a second opinion on the current tab. The
                assistant can read editor errors and apply repairs back to the active tab. Requests
                go directly to your configured provider with the code and diagnostics you include.
              </p>
              <div className="assistant-suggestions">
                {onExplainRun && (
                  <button
                    type="button"
                    className="suggestion-chip"
                    onClick={onExplainRun}
                    disabled={busy}
                  >
                    Explain this run
                  </button>
                )}
                {SUGGESTIONS.map((suggestion) => (
                  <button
                    type="button"
                    className="suggestion-chip"
                    key={suggestion}
                    onClick={() => void send(suggestion)}
                    disabled={!hasKey || busy}
                  >
                    {suggestion}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((message) => {
              const code = message.role === 'assistant' ? codeFromMessage(message.content) : null
              const hunks = code ? diffHunks(tab.code, code) : []
              const stats = code ? diffStats(tab.code, code) : { added: 0, removed: 0 }
              const rejected = new Set(rejectedHunks[message.id] ?? [])
              const visibleHunks = hunks.filter((hunk) => !rejected.has(hunk.id))
              return (
                <article
                  className={`assistant-message ${message.role} ${message.error ? 'is-error' : ''}`}
                  key={message.id}
                >
                  <div className="assistant-message-role">
                    {message.role === 'user' ? 'You' : 'Assistant'}
                  </div>
                  <div className="assistant-message-body">
                    {splitMessage(message.content).map((part, index) =>
                      part.type === 'code' ? (
                        <pre className="assistant-code" key={index}>
                          {part.content}
                        </pre>
                      ) : part.content.trim() ? (
                        <div className="assistant-message-text" key={index}>
                          {part.content.trim()}
                        </div>
                      ) : null
                    )}
                  </div>
                  {code && (
                    <>
                      {hunks.length > 0 && (
                        <details className="assistant-diff" open>
                          <summary>
                            Inline diff ({hunks.length} hunk{hunks.length === 1 ? '' : 's'}, +
                            {stats.added} / -{stats.removed})
                          </summary>
                          {visibleHunks.length === 0 ? (
                            <div className="assistant-diff-empty">All hunks rejected.</div>
                          ) : (
                            visibleHunks.map((hunk) => (
                              <div className="diff-hunk" key={hunk.id}>
                                <div className="diff-hunk-head">
                                  <span>
                                    @@ -{hunk.oldStart},{hunk.oldCount} +{hunk.newStart},
                                    {hunk.newCount} @@
                                  </span>
                                  <div className="diff-hunk-actions">
                                    <button
                                      type="button"
                                      className="primary-button tiny"
                                      onClick={() => {
                                        const next = applyHunks(tab.code, code, [hunk.id])
                                        insert(message, next, 'replace')
                                        setRejectedHunks((previous) => ({
                                          ...previous,
                                          [message.id]: []
                                        }))
                                      }}
                                    >
                                      Accept hunk
                                    </button>
                                    <button
                                      type="button"
                                      className="ghost-button tiny"
                                      onClick={() =>
                                        setRejectedHunks((previous) => ({
                                          ...previous,
                                          [message.id]: [...(previous[message.id] ?? []), hunk.id]
                                        }))
                                      }
                                    >
                                      Reject
                                    </button>
                                  </div>
                                </div>
                                <div className="diff-hunk-lines">
                                  {hunk.lines.map((line, index) => (
                                    <div
                                      className={`diff-hunk-line is-${line.type}`}
                                      key={`${hunk.id}-${index}`}
                                    >
                                      <span className="diff-number">
                                        {line.type === 'remove' ? line.oldLine : line.newLine}
                                      </span>
                                      <span className="diff-prefix">
                                        {line.type === 'add'
                                          ? '+'
                                          : line.type === 'remove'
                                            ? '-'
                                            : ' '}
                                      </span>
                                      <span className="diff-text">{line.text || ' '}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))
                          )}
                        </details>
                      )}
                      <div className="assistant-message-actions">
                        <button
                          type="button"
                          className="primary-button tiny"
                          onClick={() => insert(message, code, 'replace')}
                        >
                          {autoAppliedId === message.id
                            ? 'Applied'
                            : insertedId === message.id
                              ? 'Inserted'
                              : 'Replace code'}
                        </button>
                        <button
                          type="button"
                          className="ghost-button tiny"
                          onClick={() => insert(message, code, 'append')}
                        >
                          Append
                        </button>
                        <button
                          type="button"
                          className="ghost-button tiny"
                          onClick={() => void navigator.clipboard.writeText(message.content)}
                        >
                          Copy
                        </button>
                        {autoAppliedId === message.id && (
                          <span className="assistant-applied">Applied automatically</span>
                        )}
                      </div>
                    </>
                  )}
                </article>
              )
            })
          )}
          {busy && (
            <div className="assistant-thinking">
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span className="typing-dot" />
              <span>Thinking…</span>
            </div>
          )}
        </div>

        <footer className="assistant-composer">
          <textarea
            ref={inputRef}
            className="assistant-input"
            placeholder={
              hasKey ? 'Ask for code, an explanation, or a fix…' : 'Add an API key first'
            }
            value={input}
            onChange={(event) => setInput(event.target.value)}
            rows={3}
            disabled={!hasKey || busy}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                void send()
              }
            }}
          />
          {lastPrivacy && lastPrivacy.total > 0 && (
            <div className="assistant-privacy-note" role="status">
              Privacy guard redacted {lastPrivacy.total} potential secret
              {lastPrivacy.total === 1 ? '' : 's'} before sending
              {lastPrivacy.findings.length > 0
                ? ` (${lastPrivacy.findings.map((finding) => `${finding.label} ×${finding.count}`).join(', ')})`
                : ''}
              .
            </div>
          )}
          <div className="assistant-composer-foot">
            <div className="assistant-composer-options">
              <button
                type="button"
                className="ghost-button tiny assistant-preview-button"
                onClick={openPayloadPreview}
                disabled={!hasKey || busy || !input.trim()}
                title="Inspect the exact redacted request before sending"
              >
                <EyeIcon />
                Preview payload
              </button>
              <label className="check-row compact">
                <input
                  type="checkbox"
                  checked={includeCode}
                  onChange={(event) => setIncludeCode(event.target.checked)}
                />
                <span>Include code and errors</span>
              </label>
              <label
                className="check-row compact"
                title="Opt-in: replace the active tab automatically when the AI returns an edit. Undo restores the previous code."
              >
                <input
                  type="checkbox"
                  checked={autoApply}
                  onChange={(event) => setAutoApply(event.target.checked)}
                />
                <span>Auto-apply edits</span>
              </label>
              {canUndo && onUndo && (
                <button
                  type="button"
                  className="ghost-button tiny"
                  onClick={onUndo}
                  title="Restore the code from before the last AI edit"
                >
                  Undo last edit
                </button>
              )}
            </div>
            <button
              type="button"
              className="primary-button small"
              onClick={() => void send()}
              disabled={!hasKey || busy || !input.trim()}
            >
              Send
            </button>
          </div>
        </footer>
      </aside>
      <AiPayloadPreviewDialog
        open={preview !== null}
        request={preview?.built.request ?? null}
        findings={preview?.built.findings ?? []}
        total={preview?.built.total ?? 0}
        pending={preview?.pending ?? false}
        onClose={() => setPreview(null)}
        onConfirm={() => {
          if (preview) void dispatchSend(preview.built)
        }}
      />
    </>
  )
}

import type { AiChatRequest, AiMessage, AiModelsRequest } from '../shared/types'
import { getSecret, setSecret } from './secrets'

const REQUEST_TIMEOUT_MS = 90_000
const MODELS_TIMEOUT_MS = 20_000
const MAX_MESSAGE_LENGTH = 100_000

export function aiKeySecretName(providerId?: string): string {
  const normalized =
    typeof providerId === 'string' ? providerId.trim().toLowerCase().slice(0, 80) : ''
  if (!normalized || normalized === 'openai') return 'apiKey'
  return `apiKey:${normalized}`
}

async function resolveApiKey(request: {
  providerId?: string
  apiKey?: string
}): Promise<string | null> {
  const typed = typeof request.apiKey === 'string' ? request.apiKey.trim() : ''
  if (typed) return typed

  const name = aiKeySecretName(request.providerId)
  const stored = await getSecret(name)
  if (stored) return stored

  // Older builds stored a single key under "apiKey". Move it to the
  // Anthropic-specific slot when that provider is selected.
  if (request.providerId === 'anthropic') {
    const legacy = await getSecret('apiKey')
    if (legacy) {
      await setSecret(name, legacy)
      return legacy
    }
  }
  return null
}

function normalizeBaseUrl(value: string, fallback: string): string {
  const trimmed = (value || fallback).trim()
  let url: URL
  try {
    url = new URL(trimmed)
  } catch {
    throw new Error(`Invalid API base URL: ${trimmed}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error('The API base URL must start with https:// or http://')
  }
  return trimmed.replace(/\/+$/, '')
}

function cleanMessages(messages: AiMessage[]): Array<{ role: 'user' | 'assistant'; content: string }> {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new Error('The AI request has no messages.')
  }
  return messages
    .filter(
      (message): message is AiMessage =>
        !!message &&
        (message.role === 'user' || message.role === 'assistant') &&
        typeof message.content === 'string'
    )
    .map((message) => ({
      role: message.role,
      content: message.content.slice(0, MAX_MESSAGE_LENGTH)
    }))
}

function openAiUrl(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl, 'https://api.openai.com/v1')
  if (/\/chat\/completions$/.test(base)) return base
  return `${base}/chat/completions`
}

function anthropicUrl(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl, 'https://api.anthropic.com')
  if (/\/v1\/messages$/.test(base)) return base
  if (/\/v1$/.test(base)) return `${base}/messages`
  return `${base}/v1/messages`
}

function openAiModelsUrl(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl, 'https://api.openai.com/v1')
  if (/\/models$/.test(base)) return base
  return `${base}/models`
}

function anthropicModelsUrl(baseUrl: string): string {
  const base = normalizeBaseUrl(baseUrl, 'https://api.anthropic.com')
  if (/\/v1\/models$/.test(base)) return base
  if (/\/v1$/.test(base)) return `${base}/models`
  return `${base}/v1/models?limit=100`
}

function extractOpenAiText(payload: unknown): string {
  const data = payload as {
    choices?: Array<{
      message?: { content?: string | Array<{ type?: string; text?: string }> }
    }>
  }
  const content = data.choices?.[0]?.message?.content
  if (typeof content === 'string') return content
  if (Array.isArray(content)) {
    return content
      .map((part) => (part && part.type === 'text' ? part.text ?? '' : ''))
      .join('')
  }
  return ''
}

function extractAnthropicText(payload: unknown): string {
  const data = payload as { content?: Array<{ type?: string; text?: string }> }
  if (!Array.isArray(data.content)) return ''
  return data.content
    .map((block) => (block && block.type === 'text' ? block.text ?? '' : ''))
    .join('')
}

async function readError(response: Response): Promise<string> {
  try {
    const text = await response.text()
    try {
      const parsed = JSON.parse(text) as { error?: { message?: unknown } | string }
      if (typeof parsed.error === 'string') return parsed.error
      if (parsed.error && typeof parsed.error.message === 'string') return parsed.error.message
    } catch {
      // Fall back to plain text.
    }
    return text.slice(0, 2_000) || response.statusText
  } catch {
    return response.statusText
  }
}

export async function chat(request: AiChatRequest): Promise<{ text: string }> {
  const apiKey = await resolveApiKey(request)
  if (request.apiKeyRequired !== false && !apiKey) {
    throw new Error('No API key is saved for this provider. Open Settings → AI to add one.')
  }

  const messages = cleanMessages(request.messages)
  const model = (request.model || '').trim()
  if (!model) throw new Error('Set an AI model name in Settings → AI.')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    let response: Response
    let text: string

    if (request.provider === 'anthropic') {
      const body: Record<string, unknown> = {
        model,
        max_tokens: 4_096,
        messages
      }
      if (request.system?.trim()) body.system = request.system.trim()

      const headers: Record<string, string> = {
        'content-type': 'application/json',
        'anthropic-version': '2023-06-01'
      }
      if (apiKey) headers['x-api-key'] = apiKey

      response = await fetch(anthropicUrl(request.baseUrl), {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
        signal: controller.signal
      })
      if (!response.ok) {
        throw new Error(`AI request failed (HTTP ${response.status}): ${await readError(response)}`)
      }
      text = extractAnthropicText(await response.json())
    } else {
      const payloadMessages: Array<{ role: string; content: string }> = []
      if (request.system?.trim()) {
        payloadMessages.push({ role: 'system', content: request.system.trim() })
      }
      payloadMessages.push(...messages)

      const headers: Record<string, string> = {
        'content-type': 'application/json'
      }
      if (apiKey) headers.authorization = `Bearer ${apiKey}`

      response = await fetch(openAiUrl(request.baseUrl), {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: payloadMessages
        }),
        signal: controller.signal
      })
      if (!response.ok) {
        throw new Error(`AI request failed (HTTP ${response.status}): ${await readError(response)}`)
      }
      text = extractOpenAiText(await response.json())
    }

    const trimmed = text.trim()
    if (!trimmed) {
      throw new Error('The AI provider returned an empty response.')
    }
    return { text: trimmed }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('The AI request timed out after 90 seconds.')
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

export async function listModels(request: AiModelsRequest): Promise<{ models: string[] }> {
  const apiKey = await resolveApiKey(request)
  if (request.apiKeyRequired !== false && !apiKey) {
    throw new Error('No API key is saved for this provider. Open Settings → AI to add one.')
  }

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), MODELS_TIMEOUT_MS)

  try {
    const anthropic = request.provider === 'anthropic'
    const url = anthropic
      ? anthropicModelsUrl(request.baseUrl)
      : openAiModelsUrl(request.baseUrl)
    const headers: Record<string, string> = anthropic
      ? {
          'anthropic-version': '2023-06-01'
        }
      : {}
    if (apiKey) {
      if (anthropic) headers['x-api-key'] = apiKey
      else headers.authorization = `Bearer ${apiKey}`
    }

    const response = await fetch(url, {
      headers,
      signal: controller.signal
    })

    if (!response.ok) {
      throw new Error(`Could not load models (HTTP ${response.status}): ${await readError(response)}`)
    }

    const payload = (await response.json()) as {
      data?: Array<{ id?: unknown; name?: unknown }>
      models?: Array<{ id?: unknown; name?: unknown }>
    }
    const entries = Array.isArray(payload.data)
      ? payload.data
      : Array.isArray(payload.models)
        ? payload.models
        : []

    const models = entries
      .map((entry) =>
        typeof entry.id === 'string'
          ? entry.id
          : typeof entry.name === 'string'
            ? entry.name
            : ''
      )
      .filter(Boolean)

    return { models: [...new Set(models)].sort((a, b) => a.localeCompare(b)) }
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      throw new Error('Loading models timed out after 20 seconds.')
    }
    throw error
  } finally {
    clearTimeout(timeout)
  }
}

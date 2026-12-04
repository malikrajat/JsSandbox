import { useCallback, useEffect, useState } from 'react'
import type { AiProtocol, AiConfig } from '../types'
import { AI_PROVIDERS, DEFAULT_AI_CONFIG, getAiProvider } from '../types'
import { readJson, writeJson } from '../lib/storage'

const AI_CONFIG_KEY = 'jssandbox:ai-config.v1'

function isProtocol(value: unknown): value is AiProtocol {
  return value === 'openai' || value === 'anthropic'
}

function loadAiConfig(): AiConfig {
  const stored = readJson<Partial<AiConfig>>(AI_CONFIG_KEY, {})
  const storedProvider =
    typeof stored.provider === 'string' && stored.provider.trim()
      ? stored.provider.trim()
      : DEFAULT_AI_CONFIG.provider
  const knownProvider = AI_PROVIDERS.some((provider) => provider.id === storedProvider)
  const preset = knownProvider
    ? getAiProvider(storedProvider)
    : storedProvider === 'anthropic'
      ? getAiProvider('anthropic')
      : getAiProvider(DEFAULT_AI_CONFIG.provider)

  return {
    provider: knownProvider ? storedProvider : preset.id,
    protocol: isProtocol(stored.protocol) ? stored.protocol : preset.protocol,
    baseUrl:
      typeof stored.baseUrl === 'string' && stored.baseUrl.trim()
        ? stored.baseUrl.trim()
        : preset.baseUrl,
    model:
      typeof stored.model === 'string' && stored.model.trim()
        ? stored.model.trim()
        : preset.model,
    systemPrompt:
      typeof stored.systemPrompt === 'string'
        ? stored.systemPrompt
        : DEFAULT_AI_CONFIG.systemPrompt
  }
}

export function useAiConfig() {
  const [config, setConfig] = useState<AiConfig>(loadAiConfig)

  useEffect(() => {
    writeJson(AI_CONFIG_KEY, config)
  }, [config])

  const update = useCallback((patch: Partial<AiConfig>) => {
    setConfig((previous) => ({ ...previous, ...patch }))
  }, [])

  return { config, update }
}

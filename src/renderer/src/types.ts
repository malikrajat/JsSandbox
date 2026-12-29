import type {
  InspectNode,
  LabBenchResult,
  LabTestResult,
  Language,
  Runtime
} from '../../shared/types'

export type ThemeId =
  | 'bespin'
  | 'blackboard'
  | 'colorcode'
  | 'dracula'
  | 'duotone-dark'
  | 'lesser-dark'
  | 'lucario'
  | 'material'
  | 'monokai'
  | 'neo'
  | 'tomorrow-night-bright'
  | 'visual-studio'
  | 'ayu'
  | 'one-dark'
  | 'shades-of-purple'
  | 'synthwave-84'
  | 'jssandbox-dark'
  | 'jssandbox-light'
  | 'midnight'
  | 'graphite'

export type WorkspaceLayout = 'horizontal' | 'vertical'

export type ThemeMode = 'system' | 'light' | 'dark'

export interface Tab {
  id: string
  name: string
  code: string
  language: Language
  runtime: Runtime
  preview: boolean
  filePath?: string
  /** Last content known to match the file on disk (used for dirty state and external changes). */
  savedCode?: string
}

export interface Snippet {
  id: string
  name: string
  code: string
  language: Language
  runtime: Runtime
  createdAt: number
  updatedAt: number
}

export interface EnvVar {
  id: string
  key: string
  value: string
  enabled: boolean
  secret?: boolean
}

export interface EnvProfile {
  id: string
  name: string
  baseUrl: string
  vars: EnvVar[]
}

export interface ConsoleEntry {
  id: number
  kind: 'log' | 'info' | 'warn' | 'error' | 'debug' | 'trace' | 'result'
  text: string
  title?: string
  line?: number
  timestamp: number
  inspect?: InspectNode
}

export interface SnapshotRecord {
  id: string
  tabId: string
  name: string
  code: string
  language: Language
  runtime: Runtime
  status: 'success' | 'error'
  durationMs: number
  output: string
  createdAt: number
  updatedAt: number
}

export interface BenchBaseline {
  id: string
  label: string
  createdAt: number
  runtime: Runtime
  appVersion: string
  nodeVersion: string
  platform: string
  results: LabBenchResult[]
}

export interface TimelineEntry {
  id: number
  line: number
  status: 'ok' | 'error'
  durationMs: number
  text?: string
}

export interface RunRecord {
  id: string
  timestamp: number
  code: string
  language: Language
  runtime: Runtime
  cwd: string
  envKeys: string[]
  status: 'success' | 'error'
  durationMs: number
  entries: ConsoleEntry[]
  timeline: TimelineEntry[]
  pinned: boolean
  packageHash?: string
  tests?: LabTestResult[]
  benches?: LabBenchResult[]
}

export interface EditorSettings {
  /* General */
  autoRun: boolean
  autoLog: boolean
  clearOnRun: boolean
  confirmClose: boolean
  autoSave: boolean
  defaultRuntime: Runtime
  defaultLanguage: Language

  /* Editor */
  inlineDiagnostics: boolean
  vimMode: boolean
  autoCloseBrackets: boolean
  fontLigatures: boolean
  invisibles: boolean
  highlightActiveLine: boolean
  suggestions: boolean
  hoverInfo: boolean
  signatures: boolean
  wordWrap: boolean
  minimap: boolean
  lineNumbers: boolean
  tabSize: number
  fontSize: number
  fontFamily: string

  /* Formatting */
  autoFormat: boolean
  printWidth: number
  formatTabWidth: number
  semi: boolean
  singleQuote: boolean
  quoteProps: 'as-needed' | 'consistent' | 'preserve'
  jsxSingleQuote: boolean
  trailingComma: 'none' | 'es5' | 'all'
  bracketSpacing: boolean
  arrowParens: 'always' | 'avoid'

  /* Appearance */
  theme: ThemeId
  themeMode: ThemeMode
  layout: WorkspaceLayout
  showTabBarSingle: boolean
  showActivityBar: boolean
  showStatusBar: boolean
  /* Accessibility */
  highContrast: boolean
  reduceMotion: boolean

  /* Advanced */
  showUndefined: boolean
  loopProtection: boolean
  autoUpdates: boolean
  updateFeed: string

  /* NPM */
  npmPath: string
  npmrc: string
}

export type AiProtocol = 'openai' | 'anthropic'
export type AiProviderGroup = 'Cloud providers' | 'Local & offline' | 'Custom'

export interface AiProviderPreset {
  id: string
  label: string
  group: AiProviderGroup
  protocol: AiProtocol
  baseUrl: string
  model: string
  suggestions: string[]
  keyRequired: boolean
  keyUrl?: string
  note?: string
}

export const AI_PROVIDER_GROUPS: AiProviderGroup[] = [
  'Cloud providers',
  'Local & offline',
  'Custom'
]

export const AI_PROVIDERS: AiProviderPreset[] = [
  {
    id: 'openai',
    label: 'OpenAI',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.openai.com/v1',
    model: 'gpt-4o-mini',
    suggestions: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'o4-mini'],
    keyRequired: true,
    keyUrl: 'https://platform.openai.com/api-keys'
  },
  {
    id: 'anthropic',
    label: 'Anthropic (Claude)',
    group: 'Cloud providers',
    protocol: 'anthropic',
    baseUrl: 'https://api.anthropic.com',
    model: 'claude-3-5-sonnet-latest',
    suggestions: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest', 'claude-3-opus-latest'],
    keyRequired: true,
    keyUrl: 'https://console.anthropic.com/settings/keys'
  },
  {
    id: 'google-gemini',
    label: 'Google Gemini',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.0-flash',
    suggestions: ['gemini-2.0-flash', 'gemini-2.5-pro', 'gemini-2.5-flash', 'gemini-1.5-pro'],
    keyRequired: true,
    keyUrl: 'https://aistudio.google.com/app/apikey',
    note: 'Google exposes an OpenAI-compatible endpoint for Gemini models.'
  },
  {
    id: 'mistral',
    label: 'Mistral AI',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.mistral.ai/v1',
    model: 'mistral-large-latest',
    suggestions: ['mistral-large-latest', 'mistral-small-latest', 'codestral-latest'],
    keyRequired: true,
    keyUrl: 'https://console.mistral.ai/api-keys/'
  },
  {
    id: 'groq',
    label: 'Groq',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    suggestions: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768'],
    keyRequired: true,
    keyUrl: 'https://console.groq.com/keys'
  },
  {
    id: 'openrouter',
    label: 'OpenRouter',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'openai/gpt-4o-mini',
    suggestions: [
      'openai/gpt-4o-mini',
      'anthropic/claude-3.5-sonnet',
      'google/gemini-2.0-flash-001'
    ],
    keyRequired: true,
    keyUrl: 'https://openrouter.ai/keys',
    note: 'One key for many cloud models and providers.'
  },
  {
    id: 'deepseek',
    label: 'DeepSeek',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.deepseek.com/v1',
    model: 'deepseek-chat',
    suggestions: ['deepseek-chat', 'deepseek-reasoner'],
    keyRequired: true,
    keyUrl: 'https://platform.deepseek.com/api_keys'
  },
  {
    id: 'xai',
    label: 'xAI (Grok)',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.x.ai/v1',
    model: 'grok-2-latest',
    suggestions: ['grok-2-latest', 'grok-2-vision-latest', 'grok-beta'],
    keyRequired: true,
    keyUrl: 'https://console.x.ai/'
  },
  {
    id: 'together',
    label: 'Together AI',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.together.xyz/v1',
    model: 'meta-llama/Llama-3.3-70B-Instruct-Turbo',
    suggestions: [
      'meta-llama/Llama-3.3-70B-Instruct-Turbo',
      'Qwen/Qwen2.5-72B-Instruct-Turbo',
      'deepseek-ai/DeepSeek-R1'
    ],
    keyRequired: true,
    keyUrl: 'https://api.together.xyz/settings/api-keys'
  },
  {
    id: 'fireworks',
    label: 'Fireworks AI',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.fireworks.ai/inference/v1',
    model: 'accounts/fireworks/models/llama-v3p3-70b-instruct',
    suggestions: [
      'accounts/fireworks/models/llama-v3p3-70b-instruct',
      'accounts/fireworks/models/deepseek-r1'
    ],
    keyRequired: true,
    keyUrl: 'https://fireworks.ai/account/api-keys'
  },
  {
    id: 'perplexity',
    label: 'Perplexity',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.perplexity.ai',
    model: 'sonar',
    suggestions: ['sonar', 'sonar-pro', 'sonar-reasoning'],
    keyRequired: true,
    keyUrl: 'https://www.perplexity.ai/settings/api'
  },
  {
    id: 'cohere',
    label: 'Cohere',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.cohere.ai/compatibility/v1',
    model: 'command-r-plus',
    suggestions: ['command-r-plus', 'command-r', 'command-a-03-2025'],
    keyRequired: true,
    keyUrl: 'https://dashboard.cohere.com/api-keys',
    note: 'Uses Cohere’s OpenAI-compatible endpoint.'
  },
  {
    id: 'cerebras',
    label: 'Cerebras',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.cerebras.ai/v1',
    model: 'llama3.3-70b',
    suggestions: ['llama3.3-70b', 'llama3.1-8b'],
    keyRequired: true,
    keyUrl: 'https://cloud.cerebras.ai/'
  },
  {
    id: 'deepinfra',
    label: 'DeepInfra',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.deepinfra.com/v1/openai',
    model: 'meta-llama/Llama-3.3-70B-Instruct',
    suggestions: ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct'],
    keyRequired: true,
    keyUrl: 'https://deepinfra.com/dash/api_keys'
  },
  {
    id: 'hyperbolic',
    label: 'Hyperbolic',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.hyperbolic.xyz/v1',
    model: 'meta-llama/Llama-3.3-70B-Instruct',
    suggestions: ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct'],
    keyRequired: true,
    keyUrl: 'https://app.hyperbolic.xyz/settings'
  },
  {
    id: 'nebius',
    label: 'Nebius AI Studio',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.studio.nebius.ai/v1',
    model: 'meta-llama/Llama-3.3-70B-Instruct',
    suggestions: ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct'],
    keyRequired: true,
    keyUrl: 'https://studio.nebius.ai/'
  },
  {
    id: 'novita',
    label: 'Novita AI',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.novita.ai/v3/openai',
    model: 'deepseek/deepseek-r1',
    suggestions: ['deepseek/deepseek-r1', 'meta-llama/llama-3.3-70b-instruct'],
    keyRequired: true,
    keyUrl: 'https://novita.ai/settings/key-management'
  },
  {
    id: 'sambanova',
    label: 'SambaNova',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.sambanova.ai/v1',
    model: 'Meta-Llama-3.3-70B-Instruct',
    suggestions: ['Meta-Llama-3.3-70B-Instruct', 'Meta-Llama-3.1-8B-Instruct'],
    keyRequired: true,
    keyUrl: 'https://cloud.sambanova.ai/'
  },
  {
    id: 'github-models',
    label: 'GitHub Models',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://models.inference.ai.azure.com',
    model: 'gpt-4o-mini',
    suggestions: ['gpt-4o-mini', 'gpt-4o', 'Phi-3.5-mini-instruct'],
    keyRequired: true,
    keyUrl: 'https://github.com/settings/tokens',
    note: 'Use a GitHub personal access token as the API key.'
  },
  {
    id: 'nvidia',
    label: 'NVIDIA NIM',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://integrate.api.nvidia.com/v1',
    model: 'meta/llama-3.3-70b-instruct',
    suggestions: ['meta/llama-3.3-70b-instruct', 'nvidia/llama-3.1-nemotron-70b-instruct'],
    keyRequired: true,
    keyUrl: 'https://build.nvidia.com/'
  },
  {
    id: 'qwen',
    label: 'Alibaba Qwen (DashScope)',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    suggestions: ['qwen-plus', 'qwen-max', 'qwen-turbo', 'qwen2.5-coder-32b-instruct'],
    keyRequired: true,
    keyUrl: 'https://bailian.console.aliyun.com/'
  },
  {
    id: 'moonshot',
    label: 'Moonshot AI',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.moonshot.ai/v1',
    model: 'moonshot-v1-8k',
    suggestions: ['moonshot-v1-8k', 'moonshot-v1-32k', 'kimi-latest'],
    keyRequired: true,
    keyUrl: 'https://platform.moonshot.ai/console/api-keys'
  },
  {
    id: 'zhipu',
    label: 'Z.ai / Zhipu',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.z.ai/api/paas/v4',
    model: 'glm-4-plus',
    suggestions: ['glm-4-plus', 'glm-4-flash', 'glm-4.5'],
    keyRequired: true,
    keyUrl: 'https://z.ai/manage-apikey/apikey-list'
  },
  {
    id: 'minimax',
    label: 'MiniMax',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.minimax.io/v1',
    model: 'MiniMax-Text-01',
    suggestions: ['MiniMax-Text-01', 'abab6.5s-chat'],
    keyRequired: true,
    keyUrl: 'https://platform.minimax.io/user-center/basic-information/interface-key'
  },
  {
    id: 'upstage',
    label: 'Upstage Solar',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.upstage.ai/v1/solar',
    model: 'solar-pro',
    suggestions: ['solar-pro', 'solar-mini'],
    keyRequired: true,
    keyUrl: 'https://console.upstage.ai/api-keys'
  },
  {
    id: 'huggingface',
    label: 'Hugging Face Router',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://router.huggingface.co/v1',
    model: 'meta-llama/Llama-3.3-70B-Instruct',
    suggestions: ['meta-llama/Llama-3.3-70B-Instruct', 'Qwen/Qwen2.5-72B-Instruct'],
    keyRequired: true,
    keyUrl: 'https://huggingface.co/settings/tokens'
  },
  {
    id: 'vercel-ai-gateway',
    label: 'Vercel AI Gateway',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://ai-gateway.vercel.sh/v1',
    model: 'openai/gpt-4o-mini',
    suggestions: ['openai/gpt-4o-mini', 'anthropic/claude-3.5-sonnet'],
    keyRequired: true,
    keyUrl: 'https://vercel.com/dashboard/ai-gateway/api-keys'
  },
  {
    id: 'baseten',
    label: 'Baseten',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://inference.baseten.co/v1',
    model: 'model-name',
    suggestions: ['model-name'],
    keyRequired: true,
    keyUrl: 'https://baseten.co/settings/api-keys'
  },
  {
    id: 'tencent-hunyuan',
    label: 'Tencent Hunyuan',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.hunyuan.cloud.tencent.com/v1',
    model: 'hunyuan-turbos-latest',
    suggestions: ['hunyuan-turbos-latest', 'hunyuan-large'],
    keyRequired: true,
    keyUrl: 'https://console.cloud.tencent.com/hunyuan'
  },
  {
    id: 'baichuan',
    label: 'Baichuan',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.baichuan-ai.com/v1',
    model: 'Baichuan4',
    suggestions: ['Baichuan4', 'Baichuan3-Turbo'],
    keyRequired: true,
    keyUrl: 'https://platform.baichuan-ai.com/console/apikey'
  },
  {
    id: 'stepfun',
    label: 'StepFun',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.stepfun.com/v1',
    model: 'step-2-16k',
    suggestions: ['step-2-16k', 'step-1-8k'],
    keyRequired: true,
    keyUrl: 'https://platform.stepfun.com/interface-key'
  },
  {
    id: 'lingyi',
    label: '01.AI (Yi)',
    group: 'Cloud providers',
    protocol: 'openai',
    baseUrl: 'https://api.lingyiwanwu.com/v1',
    model: 'yi-lightning',
    suggestions: ['yi-lightning', 'yi-large'],
    keyRequired: true,
    keyUrl: 'https://platform.lingyiwanwu.com/apikeys'
  },
  {
    id: 'ollama',
    label: 'Ollama',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:11434/v1',
    model: 'llama3.2',
    suggestions: ['llama3.2', 'qwen2.5-coder', 'deepseek-r1', 'mistral'],
    keyRequired: false,
    note: 'Runs models on this PC. Start Ollama, then pull a model with "ollama pull llama3.2".'
  },
  {
    id: 'lm-studio',
    label: 'LM Studio',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:1234/v1',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false,
    note: 'Start the LM Studio local server and load a model first.'
  },
  {
    id: 'llama-cpp',
    label: 'llama.cpp server',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:8080/v1',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false,
    note: 'Works with llama-server and other llama.cpp OpenAI-compatible servers.'
  },
  {
    id: 'vllm',
    label: 'vLLM',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:8000/v1',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false,
    note: 'Use the model name that vLLM reports at /v1/models.'
  },
  {
    id: 'localai',
    label: 'LocalAI',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:8080/v1',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false
  },
  {
    id: 'jan',
    label: 'Jan',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:1337/v1',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false,
    note: 'Enable Jan’s local API server first.'
  },
  {
    id: 'textgenwebui',
    label: 'Text generation web UI',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:5000/v1',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false
  },
  {
    id: 'koboldcpp',
    label: 'KoboldCpp',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:5001/v1',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false
  },
  {
    id: 'gpt4all',
    label: 'GPT4All',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:4891/v1',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false
  },
  {
    id: 'anythingllm',
    label: 'AnythingLLM',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:3001/api/v1/openai',
    model: 'local-model',
    suggestions: ['local-model'],
    keyRequired: false,
    note: 'Uses AnythingLLM’s local OpenAI-compatible endpoint.'
  },
  {
    id: 'litellm',
    label: 'LiteLLM proxy',
    group: 'Local & offline',
    protocol: 'openai',
    baseUrl: 'http://localhost:4000/v1',
    model: 'gpt-4o-mini',
    suggestions: ['gpt-4o-mini', 'claude-3-5-sonnet-latest'],
    keyRequired: false,
    note: 'Point this at your running LiteLLM gateway.'
  },
  {
    id: 'custom-openai',
    label: 'Custom OpenAI-compatible',
    group: 'Custom',
    protocol: 'openai',
    baseUrl: 'http://localhost:8000/v1',
    model: 'your-model',
    suggestions: ['your-model'],
    keyRequired: false,
    note: 'Any server or gateway that implements /chat/completions and /models.'
  },
  {
    id: 'custom-anthropic',
    label: 'Custom Anthropic-compatible',
    group: 'Custom',
    protocol: 'anthropic',
    baseUrl: 'http://localhost:8080',
    model: 'your-model',
    suggestions: ['your-model'],
    keyRequired: false,
    note: 'Any server or gateway that implements the Anthropic Messages API.'
  }
]

export function getAiProvider(id: string): AiProviderPreset {
  return AI_PROVIDERS.find((provider) => provider.id === id) ?? AI_PROVIDERS[0]
}

export interface AiConfig {
  provider: string
  protocol: AiProtocol
  baseUrl: string
  model: string
  systemPrompt: string
}

export interface AiChatMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  error?: boolean
}

export type AssistantRequestKind = 'default' | 'explain' | 'fix'

export interface AssistantRequest {
  id: string
  prompt: string
  context?: string
  kind?: AssistantRequestKind
}

export interface AssistantVerification {
  status: 'running' | 'passed' | 'failed'
  message: string
  detail?: string
}

export const THEMES: Array<{
  id: ThemeId
  label: string
  description: string
  swatches: [string, string, string, string, string]
}> = [
  {
    id: 'bespin',
    label: 'Bespin',
    description: 'Warm desert tones on charcoal',
    swatches: ['#28211c', '#cf6a4c', '#54be0d', '#f9ee98', '#baae9e']
  },
  {
    id: 'blackboard',
    label: 'Blackboard',
    description: 'Bold chalk colors on black',
    swatches: ['#0c1021', '#fbde2d', '#61ce3c', '#ff6400', '#f8f8f8']
  },
  {
    id: 'colorcode',
    label: 'ColorCode',
    description: 'Vivid spectrum on deep ink',
    swatches: ['#16161d', '#ff5f87', '#ffd166', '#4ec9b0', '#e8e8f0']
  },
  {
    id: 'dracula',
    label: 'Dracula',
    description: 'Purple, pink and midnight',
    swatches: ['#282a36', '#ff79c6', '#f1fa8c', '#50fa7b', '#f8f8f2']
  },
  {
    id: 'duotone-dark',
    label: 'Duotone Dark',
    description: 'Muted violet duotone',
    swatches: ['#2a2734', '#ffcc99', '#ffb870', '#c4a7ff', '#eeebff']
  },
  {
    id: 'lesser-dark',
    label: 'Lesser Dark',
    description: 'Understated dark with gold',
    swatches: ['#1d1f21', '#f0c674', '#b5bd68', '#81a2be', '#c5c8c6']
  },
  {
    id: 'lucario',
    label: 'Lucario',
    description: 'Cyber blue and coral',
    swatches: ['#1e1e28', '#ff8080', '#a5e075', '#7ac4ff', '#e8e8f0']
  },
  {
    id: 'material',
    label: 'Material',
    description: 'Material Design ocean palette',
    swatches: ['#263238', '#c792ea', '#c3e88d', '#82aaff', '#eeffff']
  },
  {
    id: 'monokai',
    label: 'Monokai',
    description: 'Classic Monokai contrast',
    swatches: ['#272822', '#f92672', '#e6db74', '#a6e22e', '#f8f8f2']
  },
  {
    id: 'neo',
    label: 'Neo',
    description: 'Neon pink on near-black',
    swatches: ['#0f1115', '#ff6ac1', '#b8e986', '#5ad4e6', '#d7dae0']
  },
  {
    id: 'tomorrow-night-bright',
    label: 'Tomorrow Night Bright',
    description: 'Bright Tomorrow night colors',
    swatches: ['#000000', '#c397d8', '#b9ca4a', '#7aa6da', '#eaeaea']
  },
  {
    id: 'visual-studio',
    label: 'Visual Studio',
    description: 'Visual Studio dark defaults',
    swatches: ['#1e1e1e', '#569cd6', '#ce9178', '#dcdcaa', '#d4d4d4']
  },
  {
    id: 'ayu',
    label: 'Ayu',
    description: 'Warm amber on deep blue',
    swatches: ['#0a0e14', '#ff8f40', '#aad94c', '#ffb454', '#b3b1ad']
  },
  {
    id: 'one-dark',
    label: 'One Dark',
    description: 'Atom One Dark',
    swatches: ['#282c34', '#c678dd', '#98c379', '#61afef', '#abb2bf']
  },
  {
    id: 'shades-of-purple',
    label: 'Shades of Purple',
    description: 'Royal purple with gold',
    swatches: ['#2d2b55', '#ff9d00', '#a5ff90', '#fad000', '#ffffff']
  },
  {
    id: 'synthwave-84',
    label: "SynthWave '84",
    description: 'Retro neon synthwave',
    swatches: ['#262335', '#f92aad', '#ff8b39', '#36f9f6', '#ffffff']
  },
  {
    id: 'jssandbox-dark',
    label: 'JsSandbox Dark',
    description: 'Electric blue on deep charcoal',
    swatches: ['#0b0f14', '#ff7b72', '#a5d6ff', '#1e90ff', '#e6edf3']
  },
  {
    id: 'jssandbox-light',
    label: 'Daylight',
    description: 'Bright and low-friction',
    swatches: ['#f6f8fb', '#cf222e', '#0a3069', '#1e90ff', '#1c2533']
  },
  {
    id: 'midnight',
    label: 'Midnight',
    description: 'Indigo tinted dark',
    swatches: ['#070a14', '#ff8fa3', '#a9c7ff', '#1e90ff', '#e8ebff']
  },
  {
    id: 'graphite',
    label: 'Graphite',
    description: 'Neutral dark with warm accents',
    swatches: ['#121212', '#ff7b72', '#a5d6ff', '#ff9142', '#f1f1f1']
  }
]

export function isLightTheme(theme: ThemeId): boolean {
  return theme === 'jssandbox-light'
}

export const FONT_OPTIONS: Array<{ label: string; value: string }> = [
  {
    label: 'Cascadia Code',
    value: '"Cascadia Code", "Cascadia Mono", "JetBrains Mono", Consolas, monospace'
  },
  {
    label: 'DejaVu Sans Mono',
    value: '"DejaVu Sans Mono", "Cascadia Code", Consolas, monospace'
  },
  {
    label: 'JetBrains Mono',
    value: '"JetBrains Mono", "Cascadia Code", Consolas, monospace'
  },
  {
    label: 'Fira Code',
    value: '"Fira Code", "Cascadia Code", Consolas, monospace'
  },
  {
    label: 'Consolas',
    value: 'Consolas, "Cascadia Code", monospace'
  },
  {
    label: 'System monospace',
    value: 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace'
  }
]

export const LANGUAGE_LABELS: Record<Language, string> = {
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  jsx: 'JSX',
  tsx: 'TSX'
}

export const RUNTIME_LABELS: Record<Runtime, string> = {
  node: 'Node.js',
  browser: 'Browser',
  hybrid: 'Browser & Node.js'
}

export const DEFAULT_NPMRC = `registry=https://registry.npmjs.org/
strict-ssl=true
`

export const DEFAULT_CODE = `// JsSandbox — a free, instant JavaScript playground.
// Edit anything; results update as you type.

const team = [
  { name: 'Ada', commits: 128 },
  { name: 'Grace', commits: 142 },
  { name: 'Linus', commits: 96 }
]

team
  .sort((a, b) => b.commits - a.commits)
  .map((member) => \`\${member.name}: \${member.commits} commits\`)
`

export const DEFAULT_SETTINGS: EditorSettings = {
  autoRun: true,
  autoLog: true,
  clearOnRun: true,
  confirmClose: false,
  autoSave: false,
  defaultRuntime: 'node',
  defaultLanguage: 'javascript',

  inlineDiagnostics: true,
  vimMode: false,
  autoCloseBrackets: true,
  fontLigatures: true,
  invisibles: false,
  highlightActiveLine: true,
  suggestions: true,
  hoverInfo: true,
  signatures: false,
  wordWrap: true,
  minimap: false,
  lineNumbers: true,
  tabSize: 2,
  fontSize: 13.5,
  fontFamily: '"Cascadia Code", "Cascadia Mono", "JetBrains Mono", Consolas, monospace',

  autoFormat: false,
  printWidth: 80,
  formatTabWidth: 2,
  semi: true,
  singleQuote: false,
  quoteProps: 'as-needed',
  jsxSingleQuote: false,
  trailingComma: 'es5',
  bracketSpacing: true,
  arrowParens: 'always',

  theme: 'jssandbox-dark',
  themeMode: 'dark',
  layout: 'horizontal',
  showTabBarSingle: true,
  showActivityBar: true,
  showStatusBar: true,
  highContrast: false,
  reduceMotion: false,

  showUndefined: false,
  loopProtection: true,
  autoUpdates: true,
  updateFeed: '',

  npmPath: '',
  npmrc: DEFAULT_NPMRC
}

export const DEFAULT_AI_CONFIG: AiConfig = {
  provider: 'openai',
  protocol: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  systemPrompt:
    'You are a concise JavaScript and TypeScript assistant inside a desktop playground. Give working code and short explanations. When you return code, use fenced code blocks.'
}

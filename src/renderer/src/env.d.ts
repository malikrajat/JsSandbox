import type { JsSandboxApi } from '../../shared/types'
import type * as monaco from 'monaco-editor'

declare global {
  interface Window {
    jssandbox: JsSandboxApi
    __jssandboxMonaco?: typeof monaco
  }
}

export {}

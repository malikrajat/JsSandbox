import * as monaco from 'monaco-editor'
import { loader } from '@monaco-editor/react'
import EditorWorker from 'monaco-editor/editor/editor.worker?worker'
import JsonWorker from 'monaco-editor/languages/features/json/json.worker?worker'
import CssWorker from 'monaco-editor/languages/features/css/css.worker?worker'
import HtmlWorker from 'monaco-editor/languages/features/html/html.worker?worker'
import TsWorker from 'monaco-editor/languages/features/typescript/ts.worker?worker'
import { THEMES } from './types'

type MonacoEnvironment = {
  getWorker: (moduleId: string, label: string) => Worker
}
;(self as unknown as { MonacoEnvironment: MonacoEnvironment }).MonacoEnvironment = {
  getWorker(_moduleId, label) {
    if (label === 'json') return new JsonWorker()
    if (label === 'css' || label === 'scss' || label === 'less') return new CssWorker()
    if (label === 'html' || label === 'handlebars' || label === 'razor') return new HtmlWorker()
    if (label === 'typescript' || label === 'javascript') return new TsWorker()
    return new EditorWorker()
  }
}

loader.config({ monaco })

const compilerOptions: monaco.typescript.CompilerOptions = {
  target: monaco.typescript.ScriptTarget.ESNext,
  module: monaco.typescript.ModuleKind.ESNext,
  moduleResolution: monaco.typescript.ModuleResolutionKind.NodeJs,
  baseUrl: 'file:///jssandbox',
  paths: { '*': ['node_modules/*'] },
  allowNonTsExtensions: true,
  allowJs: true,
  checkJs: false,
  esModuleInterop: true,
  allowSyntheticDefaultImports: true,
  skipLibCheck: true,
  strict: false,
  noEmit: true,
  jsx: monaco.typescript.JsxEmit.ReactJSX,
  jsxImportSource: 'react'
}

monaco.typescript.typescriptDefaults.setCompilerOptions(compilerOptions)
monaco.typescript.javascriptDefaults.setCompilerOptions(compilerOptions)
monaco.typescript.typescriptDefaults.setEagerModelSync(true)
monaco.typescript.javascriptDefaults.setEagerModelSync(true)

const ignoredDiagnostics = [2307, 2503, 2792, 2875, 7016, 7026, 17004]
monaco.typescript.typescriptDefaults.setDiagnosticsOptions({
  noSemanticValidation: false,
  noSyntaxValidation: false,
  diagnosticCodesToIgnore: ignoredDiagnostics
})
monaco.typescript.javascriptDefaults.setDiagnosticsOptions({
  noSemanticValidation: false,
  noSyntaxValidation: false,
  diagnosticCodesToIgnore: ignoredDiagnostics
})

const nodeAmbientTypes = `
declare const process: {
  argv: string[]
  env: Record<string, string | undefined>
  platform: string
  version: string
  versions: Record<string, string>
  cwd(): string
  exit(code?: number): never
  nextTick(callback: (...args: any[]) => void, ...args: any[]): void
  stdout: { write(data: string): boolean }
  stderr: { write(data: string): boolean }
  hrtime: { bigint(): bigint; (time?: [number, number]): [number, number] }
}
declare const require: {
  (id: string): any
  resolve(id: string): string
  cache: Record<string, any>
  main: any
}
declare const module: { exports: any }
declare const exports: any
declare const __dirname: string
declare const __filename: string
declare const global: typeof globalThis
declare const Buffer: any
declare function setImmediate(callback: (...args: any[]) => void, ...args: any[]): any
declare function clearImmediate(handle: any): void

declare namespace JSX {
  type Element = any
  interface ElementClass { render: any }
  interface ElementAttributesProperty { props: any }
  interface ElementChildrenAttribute { children: any }
  interface IntrinsicElements { [name: string]: any }
}

declare module 'react' {
  const React: any
  export default React
  export const Fragment: any
  export const useState: any
  export const useEffect: any
  export const useLayoutEffect: any
  export const useMemo: any
  export const useRef: any
  export const useCallback: any
  export const useReducer: any
  export const useContext: any
  export const createElement: any
  export const createContext: any
  export const forwardRef: any
  export const memo: any
  export type ReactNode = any
  export type CSSProperties = any
  export type MouseEvent = any
  export type ChangeEvent<T = any> = any
}

declare module 'react-dom/client' {
  export function createRoot(container: Element | null): {
    render(children: any): void
    unmount(): void
  }
}

declare module 'react-dom' {
  const ReactDOM: any
  export default ReactDOM
}

declare module 'react/jsx-runtime' {
  export const Fragment: any
  export function jsx(type: any, props: any, key?: any): any
  export function jsxs(type: any, props: any, key?: any): any
  export function jsxDEV(
    type: any,
    props: any,
    key?: any,
    isStaticChildren?: boolean,
    source?: any,
    self?: any
  ): any
}
`

monaco.typescript.typescriptDefaults.addExtraLib(
  nodeAmbientTypes,
  'file:///jssandbox/node-ambient.d.ts'
)
monaco.typescript.javascriptDefaults.addExtraLib(
  nodeAmbientTypes,
  'file:///jssandbox/node-ambient.d.ts'
)

;(window as unknown as { __jssandboxMonaco: typeof monaco }).__jssandboxMonaco = monaco

monaco.editor.defineTheme('jssandbox-dark', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6b7a90', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'ff7b72' },
    { token: 'keyword.flow', foreground: 'ff7b72' },
    { token: 'string', foreground: 'a5d6ff' },
    { token: 'string.escape', foreground: '79c0ff' },
    { token: 'number', foreground: '79c0ff' },
    { token: 'regexp', foreground: 'a5d6ff' },
    { token: 'type.identifier', foreground: 'ffa657' },
    { token: 'identifier', foreground: 'e6edf3' },
    { token: 'delimiter', foreground: '8b98a9' },
    { token: 'tag', foreground: '7ee787' },
    { token: 'attribute.name', foreground: '79c0ff' },
    { token: 'attribute.value', foreground: 'a5d6ff' },
    { token: 'constant', foreground: '79c0ff' },
    { token: 'variable', foreground: 'ffa657' },
    { token: 'function', foreground: 'd2a8ff' }
  ],
  colors: {
    'editor.background': '#0e1319',
    'editor.foreground': '#e6edf3',
    'editorLineNumber.foreground': '#3b4656',
    'editorLineNumber.activeForeground': '#8b98a9',
    'editor.lineHighlightBackground': '#151c25',
    'editor.lineHighlightBorder': '#00000000',
    'editorCursor.foreground': '#1e90ff',
    'editor.selectionBackground': '#1f3a5f',
    'editor.inactiveSelectionBackground': '#17283d',
    'editor.selectionHighlightBackground': '#1c3350',
    'editorIndentGuide.background1': '#1b2430',
    'editorIndentGuide.activeBackground1': '#2c3a4d',
    'editorBracketHighlight.foreground1': '#79c0ff',
    'editorBracketHighlight.foreground2': '#ffa657',
    'editorBracketHighlight.foreground3': '#d2a8ff',
    'editorWidget.background': '#11161d',
    'editorWidget.border': '#243040',
    'editorSuggestWidget.background': '#11161d',
    'editorSuggestWidget.border': '#243040',
    'editorSuggestWidget.selectedBackground': '#1b2a3d',
    'editorSuggestWidget.highlightForeground': '#1e90ff',
    'editorHoverWidget.background': '#11161d',
    'editorHoverWidget.border': '#243040',
    'editorError.foreground': '#f85149',
    'editorWarning.foreground': '#d29922',
    'scrollbarSlider.background': '#26303d66',
    'scrollbarSlider.hoverBackground': '#35425399',
    'scrollbarSlider.activeBackground': '#41526999',
    'editorGutter.background': '#0e1319',
    'minimap.background': '#0e1319'
  }
})

monaco.editor.defineTheme('jssandbox-light', {
  base: 'vs',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6a737d', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'cf222e' },
    { token: 'keyword.flow', foreground: 'cf222e' },
    { token: 'string', foreground: '0a3069' },
    { token: 'string.escape', foreground: '0550ae' },
    { token: 'number', foreground: '0550ae' },
    { token: 'regexp', foreground: '0a3069' },
    { token: 'type.identifier', foreground: '953800' },
    { token: 'identifier', foreground: '1f2328' },
    { token: 'delimiter', foreground: '57606a' },
    { token: 'tag', foreground: '116329' },
    { token: 'attribute.name', foreground: '0550ae' },
    { token: 'attribute.value', foreground: '0a3069' },
    { token: 'constant', foreground: '0550ae' },
    { token: 'variable', foreground: '953800' },
    { token: 'function', foreground: '8250df' }
  ],
  colors: {
    'editor.background': '#ffffff',
    'editor.foreground': '#1f2328',
    'editorLineNumber.foreground': '#8c959f',
    'editorLineNumber.activeForeground': '#57606a',
    'editor.lineHighlightBackground': '#f6f8fa',
    'editor.lineHighlightBorder': '#00000000',
    'editorCursor.foreground': '#1e90ff',
    'editor.selectionBackground': '#bfdbfe',
    'editor.inactiveSelectionBackground': '#dbeafe',
    'editor.selectionHighlightBackground': '#dbeafe',
    'editorIndentGuide.background1': '#eaeef2',
    'editorIndentGuide.activeBackground1': '#d0d7de',
    'editorBracketHighlight.foreground1': '#0550ae',
    'editorBracketHighlight.foreground2': '#953800',
    'editorBracketHighlight.foreground3': '#8250df',
    'editorWidget.background': '#ffffff',
    'editorWidget.border': '#d0d7de',
    'editorSuggestWidget.background': '#ffffff',
    'editorSuggestWidget.border': '#d0d7de',
    'editorSuggestWidget.selectedBackground': '#eef4ff',
    'editorSuggestWidget.highlightForeground': '#1e90ff',
    'editorHoverWidget.background': '#ffffff',
    'editorHoverWidget.border': '#d0d7de',
    'editorError.foreground': '#cf222e',
    'editorWarning.foreground': '#9a6700',
    'scrollbarSlider.background': '#cbd5e166',
    'scrollbarSlider.hoverBackground': '#aebcd099',
    'scrollbarSlider.activeBackground': '#8fa3bd99',
    'editorGutter.background': '#ffffff',
    'minimap.background': '#ffffff'
  }
})

monaco.editor.defineTheme('midnight', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '5f6b96', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'ff8fa3' },
    { token: 'keyword.flow', foreground: 'ff8fa3' },
    { token: 'string', foreground: 'a9c7ff' },
    { token: 'string.escape', foreground: '8fb4ff' },
    { token: 'number', foreground: '8fb4ff' },
    { token: 'regexp', foreground: 'a9c7ff' },
    { token: 'type.identifier', foreground: 'ffc078' },
    { token: 'identifier', foreground: 'e8ebff' },
    { token: 'delimiter', foreground: '8a94b8' },
    { token: 'tag', foreground: '86efac' },
    { token: 'attribute.name', foreground: '8fb4ff' },
    { token: 'attribute.value', foreground: 'a9c7ff' },
    { token: 'constant', foreground: '8fb4ff' },
    { token: 'variable', foreground: 'ffc078' },
    { token: 'function', foreground: 'c4a7ff' }
  ],
  colors: {
    'editor.background': '#0a0f1e',
    'editor.foreground': '#e8ebff',
    'editorLineNumber.foreground': '#38436b',
    'editorLineNumber.activeForeground': '#8a94b8',
    'editor.lineHighlightBackground': '#101a30',
    'editor.lineHighlightBorder': '#00000000',
    'editorCursor.foreground': '#1e90ff',
    'editor.selectionBackground': '#23305c',
    'editor.inactiveSelectionBackground': '#1a2445',
    'editor.selectionHighlightBackground': '#1d2a52',
    'editorIndentGuide.background1': '#1a2440',
    'editorIndentGuide.activeBackground1': '#2c3b62',
    'editorBracketHighlight.foreground1': '#8fb4ff',
    'editorBracketHighlight.foreground2': '#ffc078',
    'editorBracketHighlight.foreground3': '#c4a7ff',
    'editorWidget.background': '#0e1528',
    'editorWidget.border': '#263255',
    'editorSuggestWidget.background': '#0e1528',
    'editorSuggestWidget.border': '#263255',
    'editorSuggestWidget.selectedBackground': '#1b2a4d',
    'editorSuggestWidget.highlightForeground': '#1e90ff',
    'editorHoverWidget.background': '#0e1528',
    'editorHoverWidget.border': '#263255',
    'editorError.foreground': '#fb7185',
    'editorWarning.foreground': '#fbbf24',
    'scrollbarSlider.background': '#1e2a4a66',
    'scrollbarSlider.hoverBackground': '#2c3b6299',
    'scrollbarSlider.activeBackground': '#3a4d7a99',
    'editorGutter.background': '#0a0f1e',
    'minimap.background': '#0a0f1e'
  }
})

monaco.editor.defineTheme('graphite', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '737373', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'ff7b72' },
    { token: 'keyword.flow', foreground: 'ff7b72' },
    { token: 'string', foreground: 'a5d6ff' },
    { token: 'string.escape', foreground: '79c0ff' },
    { token: 'number', foreground: '79c0ff' },
    { token: 'regexp', foreground: 'a5d6ff' },
    { token: 'type.identifier', foreground: 'ffa657' },
    { token: 'identifier', foreground: 'f1f1f1' },
    { token: 'delimiter', foreground: 'a3a3a3' },
    { token: 'tag', foreground: '7ee787' },
    { token: 'attribute.name', foreground: '79c0ff' },
    { token: 'attribute.value', foreground: 'a5d6ff' },
    { token: 'constant', foreground: '79c0ff' },
    { token: 'variable', foreground: 'ffa657' },
    { token: 'function', foreground: 'd2a8ff' }
  ],
  colors: {
    'editor.background': '#161616',
    'editor.foreground': '#f1f1f1',
    'editorLineNumber.foreground': '#4a4a4a',
    'editorLineNumber.activeForeground': '#a0a0a0',
    'editor.lineHighlightBackground': '#1d1d1d',
    'editor.lineHighlightBorder': '#00000000',
    'editorCursor.foreground': '#1e90ff',
    'editor.selectionBackground': '#3a2a1d',
    'editor.inactiveSelectionBackground': '#2a2119',
    'editor.selectionHighlightBackground': '#33271d',
    'editorIndentGuide.background1': '#292929',
    'editorIndentGuide.activeBackground1': '#3f3f3f',
    'editorBracketHighlight.foreground1': '#79c0ff',
    'editorBracketHighlight.foreground2': '#ffa657',
    'editorBracketHighlight.foreground3': '#d2a8ff',
    'editorWidget.background': '#1d1d1d',
    'editorWidget.border': '#333333',
    'editorSuggestWidget.background': '#1d1d1d',
    'editorSuggestWidget.border': '#333333',
    'editorSuggestWidget.selectedBackground': '#2b2b2b',
    'editorSuggestWidget.highlightForeground': '#1e90ff',
    'editorHoverWidget.background': '#1d1d1d',
    'editorHoverWidget.border': '#333333',
    'editorError.foreground': '#ff7b72',
    'editorWarning.foreground': '#e3b341',
    'scrollbarSlider.background': '#33333366',
    'scrollbarSlider.hoverBackground': '#45454599',
    'scrollbarSlider.activeBackground': '#55555599',
    'editorGutter.background': '#161616',
    'minimap.background': '#161616'
  }
})

monaco.editor.defineTheme('dracula', {
  base: 'vs-dark',
  inherit: true,
  rules: [
    { token: 'comment', foreground: '6272a4', fontStyle: 'italic' },
    { token: 'keyword', foreground: 'ff79c6' },
    { token: 'keyword.flow', foreground: 'ff79c6' },
    { token: 'string', foreground: 'f1fa8c' },
    { token: 'string.escape', foreground: 'ffb86c' },
    { token: 'number', foreground: 'bd93f9' },
    { token: 'regexp', foreground: 'ff5555' },
    { token: 'type.identifier', foreground: '8be9fd' },
    { token: 'identifier', foreground: 'f8f8f2' },
    { token: 'delimiter', foreground: 'a8a8b3' },
    { token: 'tag', foreground: 'ff79c6' },
    { token: 'attribute.name', foreground: '50fa7b' },
    { token: 'attribute.value', foreground: 'f1fa8c' },
    { token: 'constant', foreground: 'bd93f9' },
    { token: 'variable', foreground: '8be9fd' },
    { token: 'function', foreground: '50fa7b' }
  ],
  colors: {
    'editor.background': '#282a36',
    'editor.foreground': '#f8f8f2',
    'editorLineNumber.foreground': '#6272a4',
    'editorLineNumber.activeForeground': '#f8f8f2',
    'editor.lineHighlightBackground': '#44475a33',
    'editor.lineHighlightBorder': '#00000000',
    'editorCursor.foreground': '#1e90ff',
    'editor.selectionBackground': '#44475a',
    'editor.inactiveSelectionBackground': '#44475a88',
    'editor.selectionHighlightBackground': '#44475a66',
    'editorIndentGuide.background1': '#44475a55',
    'editorIndentGuide.activeBackground1': '#6272a4',
    'editorBracketHighlight.foreground1': '#8be9fd',
    'editorBracketHighlight.foreground2': '#f1fa8c',
    'editorBracketHighlight.foreground3': '#50fa7b',
    'editorWidget.background': '#21222c',
    'editorWidget.border': '#44475a',
    'editorSuggestWidget.background': '#21222c',
    'editorSuggestWidget.border': '#44475a',
    'editorSuggestWidget.selectedBackground': '#44475a',
    'editorSuggestWidget.highlightForeground': '#1e90ff',
    'editorHoverWidget.background': '#21222c',
    'editorHoverWidget.border': '#44475a',
    'editorError.foreground': '#ff5555',
    'editorWarning.foreground': '#f1fa8c',
    'scrollbarSlider.background': '#44475a66',
    'scrollbarSlider.hoverBackground': '#6272a499',
    'scrollbarSlider.activeBackground': '#6272a4cc',
    'editorGutter.background': '#282a36',
    'minimap.background': '#282a36'
  }
})

/*
 * Every additional theme is described by the same CSS custom properties the
 * rest of the interface uses. Reading those variables keeps the Monaco editor
 * in sync with the application palette without maintaining a second list of
 * colours by hand.
 */
const PRESET_MONACO_THEMES = new Set([
  'jssandbox-dark',
  'jssandbox-light',
  'midnight',
  'graphite',
  'dracula'
])

function defineThemeFromCss(id: string): void {
  const root = document.documentElement
  const previous = root.dataset.theme
  root.dataset.theme = id
  const style = getComputedStyle(root)
  const css = (name: string, fallback: string): string => {
    const value = style.getPropertyValue(name).trim()
    return value || fallback
  }

  const bg = css('--editor-bg', '#1e1e1e')
  const fg = css('--text', '#d4d4d4')
  const panel = css('--panel-2', '#252526')
  const border = css('--border-strong', '#3f3f46')
  const muted = css('--muted', '#9a9a9a')
  const faint = css('--faint', '#6d6d6d')
  const red = css('--red', '#f44747')
  const green = css('--green', '#4ec9b0')
  const amber = css('--amber', '#dcdcaa')
  const purple = css('--purple', '#c586c0')
  const info = css('--info', '#569cd6')
  const accent = css('--accent', '#007acc')
  const scroll = css('--scroll-thumb', '#3a3a40')
  const lineHighlight = css('--panel-3', panel)
  const indent = css('--border', border)

  monaco.editor.defineTheme(id, {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'comment', foreground: muted.replace('#', ''), fontStyle: 'italic' },
      { token: 'keyword', foreground: red.replace('#', '') },
      { token: 'keyword.flow', foreground: red.replace('#', '') },
      { token: 'string', foreground: green.replace('#', '') },
      { token: 'string.escape', foreground: amber.replace('#', '') },
      { token: 'number', foreground: purple.replace('#', '') },
      { token: 'regexp', foreground: green.replace('#', '') },
      { token: 'type.identifier', foreground: info.replace('#', '') },
      { token: 'identifier', foreground: fg.replace('#', '') },
      { token: 'delimiter', foreground: faint.replace('#', '') },
      { token: 'tag', foreground: green.replace('#', '') },
      { token: 'attribute.name', foreground: info.replace('#', '') },
      { token: 'attribute.value', foreground: green.replace('#', '') },
      { token: 'constant', foreground: purple.replace('#', '') },
      { token: 'variable', foreground: fg.replace('#', '') },
      { token: 'function', foreground: accent.replace('#', '') }
    ],
    colors: {
      'editor.background': bg,
      'editor.foreground': fg,
      'editorLineNumber.foreground': faint,
      'editorLineNumber.activeForeground': muted,
      'editor.lineHighlightBackground': lineHighlight,
      'editor.lineHighlightBorder': '#00000000',
      'editorCursor.foreground': accent,
      'editor.selectionBackground': `${accent}55`,
      'editor.inactiveSelectionBackground': `${accent}33`,
      'editor.selectionHighlightBackground': `${accent}44`,
      'editorIndentGuide.background1': indent,
      'editorIndentGuide.activeBackground1': border,
      'editorBracketHighlight.foreground1': info,
      'editorBracketHighlight.foreground2': amber,
      'editorBracketHighlight.foreground3': purple,
      'editorWidget.background': panel,
      'editorWidget.border': border,
      'editorSuggestWidget.background': panel,
      'editorSuggestWidget.border': border,
      'editorSuggestWidget.selectedBackground': lineHighlight,
      'editorSuggestWidget.highlightForeground': accent,
      'editorHoverWidget.background': panel,
      'editorHoverWidget.border': border,
      'editorError.foreground': red,
      'editorWarning.foreground': amber,
      'scrollbarSlider.background': `${scroll}66`,
      'scrollbarSlider.hoverBackground': `${scroll}99`,
      'scrollbarSlider.activeBackground': `${scroll}cc`,
      'editorGutter.background': bg,
      'minimap.background': bg
    }
  })

  if (previous) root.dataset.theme = previous
  else root.removeAttribute('data-theme')
}

for (const theme of THEMES) {
  if (!PRESET_MONACO_THEMES.has(theme.id)) {
    defineThemeFromCss(theme.id)
  }
}

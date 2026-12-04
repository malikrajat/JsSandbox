import * as prettier from 'prettier/standalone'
import * as pluginBabel from 'prettier/plugins/babel'
import * as pluginEstree from 'prettier/plugins/estree'
import * as pluginTypescript from 'prettier/plugins/typescript'
import type { Language } from '../../../shared/types'
import type { EditorSettings } from '../types'

const PARSERS: Record<Language, string> = {
  javascript: 'babel',
  jsx: 'babel',
  typescript: 'typescript',
  tsx: 'typescript'
}

const EXTENSIONS: Record<Language, string> = {
  javascript: 'js',
  jsx: 'jsx',
  typescript: 'ts',
  tsx: 'tsx'
}

export async function formatSnippet(
  code: string,
  language: Language,
  settings: EditorSettings
): Promise<string> {
  const result = await prettier.format(code, {
    parser: PARSERS[language],
    filepath: `snippet.${EXTENSIONS[language]}`,
    plugins: [pluginBabel, pluginEstree, pluginTypescript],
    printWidth: settings.printWidth,
    tabWidth: settings.formatTabWidth,
    useTabs: false,
    semi: settings.semi,
    singleQuote: settings.singleQuote,
    quoteProps: settings.quoteProps,
    jsxSingleQuote: settings.jsxSingleQuote,
    trailingComma: settings.trailingComma,
    bracketSpacing: settings.bracketSpacing,
    arrowParens: settings.arrowParens,
    endOfLine: 'lf'
  })

  return result.replace(/\n$/, '\n')
}

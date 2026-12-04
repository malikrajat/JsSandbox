import { resolve } from 'node:path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve('src/main/index.ts'),
          runner: resolve('src/main/runner.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    resolve: {
      alias: {
        'monaco-editor/esm/vs/editor/editor.api': resolve(
          'node_modules/monaco-editor/esm/vs/editor/editor.api.js'
        ),
        'monaco-editor/esm/vs/editor/common/commands/shiftCommand': resolve(
          'node_modules/monaco-editor/esm/vs/editor/common/commands/shiftCommand.js'
        )
      }
    },
    plugins: [react()]
  }
})

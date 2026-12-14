import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  root: resolve('src/renderer'),
  publicDir: resolve('src/renderer/public'),
  clearScreen: false,
  envPrefix: ['VITE_', 'TAURI_'],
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
  plugins: [react()],
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
    watch: {
      ignored: ['**/src-tauri/**']
    }
  },
  build: {
    outDir: resolve('dist'),
    emptyOutDir: true,
    target: 'es2020',
    sourcemap: false,
    chunkSizeWarningLimit: 8000
  }
})

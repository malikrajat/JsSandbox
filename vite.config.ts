import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'

// Production builds enforce the strict policy from tauri.conf.json in the HTML
// meta tag as well; the source tag keeps the relaxations needed by Vite HMR.
const PRODUCTION_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; worker-src 'self' blob:; child-src 'self' blob:; connect-src 'self' ipc: http://ipc.localhost; frame-src 'self'; object-src 'none'; base-uri 'self'; form-action 'none'"

function productionCspPlugin(): Plugin {
  return {
    name: 'jssandbox-production-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace(
        /(<meta\s+http-equiv="Content-Security-Policy"\s+content=")[^"]*(")/,
        `$1${PRODUCTION_CSP}$2`
      )
    }
  }
}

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
  plugins: [react(), productionCspPlugin()],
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

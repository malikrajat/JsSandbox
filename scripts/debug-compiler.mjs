import * as esbuild from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import { createRequire } from 'node:module'

esbuild.buildSync({
  entryPoints: ['src/engine/compiler.ts'],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  outfile: 'screenshots/compiler-debug.cjs',
  external: ['esbuild', 'typescript']
})

const require = createRequire(import.meta.url)
const { compileSnippet } = require(path.resolve('screenshots/compiler-debug.cjs'))
const code = `console.log('before')
const answer = Math.pow(5, 5)
console.log(answer)
const a = 2
a = 3
console.log('after the error')
[1, 2, 3].map((n) => n * 2)
`
const result = await compileSnippet(code, 'javascript', process.cwd(), { runtime: 'node' })
console.log('native:', result.native)
console.log(result.ok ? result.code : result.error.text)
fs.unlinkSync('screenshots/compiler-debug.cjs')

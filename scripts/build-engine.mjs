import { build } from 'esbuild'
import { createHash } from 'node:crypto'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = dirname(dirname(fileURLToPath(import.meta.url)))
const outDir = join(root, 'src-tauri', 'resources', 'engine')
const typesDir = join(root, 'src-tauri', 'resources', 'types')
const nodeModules = join(root, 'node_modules')

const RUNTIME_SEEDS = [
  'esbuild',
  'typescript',
  'react',
  'react-dom',
  'scheduler'
]

const TYPE_SEEDS = [
  '@types/react',
  '@types/react-dom',
  '@types/prop-types',
  'csstype'
]

async function collectPackages(seeds, { includeTypes }) {
  const collected = new Map()
  const queue = [...seeds]

  while (queue.length > 0) {
    const name = queue.shift()
    if (!name || collected.has(name)) continue
    if (!includeTypes && name.startsWith('@types/')) continue

    const source = join(nodeModules, name)
    if (!existsSync(join(source, 'package.json'))) continue

    const manifest = JSON.parse(await readFile(join(source, 'package.json'), 'utf8'))
    collected.set(name, manifest.version ?? '0.0.0')

    for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
      const dependencies = manifest[field]
      if (!dependencies || typeof dependencies !== 'object') continue
      for (const dependency of Object.keys(dependencies)) {
        if (!includeTypes && dependency.startsWith('@types/')) continue
        if (existsSync(join(nodeModules, dependency, 'package.json'))) {
          queue.push(dependency)
        }
      }
    }
  }

  return collected
}

async function copyPackages(packages, destination) {
  for (const name of packages.keys()) {
    const source = join(nodeModules, name)
    const target = join(destination, name)
    await rm(target, { recursive: true, force: true })
    await mkdir(dirname(target), { recursive: true })
    await cp(source, target, {
      recursive: true,
      dereference: true,
      filter: (path) => {
        const rel = relative(source, path)
        if (!rel) return true
        if (rel.split(/[\\/]/).includes('node_modules')) return false
        return true
      }
    })
  }
}

async function main() {
  await mkdir(outDir, { recursive: true })
  await mkdir(join(typesDir, 'node_modules'), { recursive: true })

  const runtime = await collectPackages(RUNTIME_SEEDS, { includeTypes: false })
  const types = await collectPackages(TYPE_SEEDS, { includeTypes: true })

  const fingerprint = createHash('sha256')
    .update(
      JSON.stringify({
        platform: `${process.platform}-${process.arch}`,
        runtime: [...runtime.entries()].sort(),
        types: [...types.entries()].sort()
      })
    )
    .digest('hex')

  const markerPath = join(outDir, '.packages.json')
  let previous = null
  try {
    previous = JSON.parse(await readFile(markerPath, 'utf8'))
  } catch {
    previous = null
  }

  if (previous?.fingerprint !== fingerprint) {
    console.log('[engine] copying runtime packages…')
    await rm(join(outDir, 'node_modules'), { recursive: true, force: true })
    await rm(join(typesDir, 'node_modules'), { recursive: true, force: true })
    await copyPackages(runtime, join(outDir, 'node_modules'))
    console.log('[engine] copying type packages…')
    await copyPackages(types, join(typesDir, 'node_modules'))
    await writeFile(markerPath, `${JSON.stringify({ fingerprint }, null, 2)}\n`, 'utf8')
  } else {
    console.log('[engine] packages are up to date')
  }

  await writeFile(
    join(outDir, 'package.json'),
    `${JSON.stringify(
      {
        name: 'jssandbox-engine',
        private: true,
        version: '3.0.0',
        description: 'Node.js execution engine for JsSandbox'
      },
      null,
      2
    )}\n`,
    'utf8'
  )

  console.log('[engine] bundling compiler…')
  await build({
    entryPoints: [join(root, 'src', 'engine', 'compiler-entry.ts')],
    outfile: join(outDir, 'compiler.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    external: ['esbuild', 'typescript'],
    logLevel: 'warning',
    minify: false,
    keepNames: true,
    charset: 'utf8',
    legalComments: 'none'
  })

  console.log('[engine] bundling runner…')
  await build({
    entryPoints: [join(root, 'src', 'engine', 'runner.ts')],
    outfile: join(outDir, 'runner.cjs'),
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: 'node24',
    external: [],
    logLevel: 'warning',
    minify: false,
    keepNames: true,
    charset: 'utf8',
    legalComments: 'none'
  })

  console.log('[engine] done')
}

main().catch((error) => {
  console.error('[engine] build failed')
  console.error(error)
  process.exitCode = 1
})

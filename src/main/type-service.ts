import { existsSync, readFileSync, statSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { builtinModules } from 'node:module'
import { dirname, join, relative, resolve } from 'node:path'
import type { TypeBundle, TypeFile, TypeRequest } from '../shared/types'

const MAX_FILES = 600
const MAX_BYTES = 12_000_000
const MAX_FILE_BYTES = 2_000_000
const MAX_DEPTH = 16
const MAX_TOP_LEVEL_IMPORTS = 30

const BUILTINS = new Set([
  ...builtinModules,
  ...builtinModules.map((name) => `node:${name}`),
  'node'
])

interface PackageLocation {
  importName: string
  dir: string
  version: string
}

interface TypeContext {
  roots: string[]
  files: Map<string, TypeFile>
  packages: Set<string>
  missing: Set<string>
  visitedFiles: Set<string>
  visitedPackages: Set<string>
  bytes: number
  truncated: boolean
}

function isDirectory(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isDirectory()
  } catch {
    return false
  }
}

function isFile(path: string): boolean {
  try {
    return existsSync(path) && statSync(path).isFile()
  } catch {
    return false
  }
}

function toPosix(path: string): string {
  return path.replace(/\\/g, '/')
}

function extractSpecifiers(code: string): string[] {
  const found = new Set<string>()
  const patterns = [
    /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ]

  for (const pattern of patterns) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(code)) !== null) {
      const specifier = match[1]?.trim()
      if (specifier) found.add(specifier)
    }
  }

  return [...found]
}

function packageNameFromSpecifier(specifier: string): string | null {
  if (!specifier || specifier.startsWith('.') || specifier.startsWith('/')) return null
  if (specifier.includes(':')) return null
  if (specifier.startsWith('@')) {
    const parts = specifier.split('/')
    return parts.length >= 2 ? `${parts[0]}/${parts[1]}` : null
  }
  return specifier.split('/')[0] || null
}

function subpathFromSpecifier(specifier: string): string {
  const name = packageNameFromSpecifier(specifier)
  if (!name) return ''
  return specifier.length > name.length ? specifier.slice(name.length + 1) : ''
}

function typesPackageName(name: string): string {
  return name.startsWith('@')
    ? `@types/${name.slice(1).replace('/', '__')}`
    : `@types/${name}`
}

function readJson(path: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(readFileSync(path, 'utf8')) as unknown
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

function resolveFileCandidate(base: string): string | null {
  const isDeclaration = (path: string) =>
    /\.(d\.ts|d\.mts|d\.cts|ts|tsx)$/i.test(path)

  const candidates: string[] = []
  if (isDeclaration(base)) candidates.push(base)
  candidates.push(`${base}.d.ts`, `${base}.d.mts`, `${base}.d.cts`, `${base}.ts`)
  if (base.endsWith('.js')) {
    candidates.push(base.replace(/\.js$/, '.d.ts'))
  } else if (base.endsWith('.mjs')) {
    candidates.push(base.replace(/\.mjs$/, '.d.mts'))
  } else if (base.endsWith('.cjs')) {
    candidates.push(base.replace(/\.cjs$/, '.d.cts'))
  }
  candidates.push(join(base, 'index.d.ts'), join(base, 'index.d.mts'), join(base, 'index.d.cts'))

  for (const candidate of candidates) {
    if (isDeclaration(candidate) && isFile(candidate)) return candidate
  }
  return null
}

function exportTarget(value: unknown, key: string): string | null {
  if (typeof value === 'string') return value
  if (Array.isArray(value)) {
    for (const item of value) {
      const target = exportTarget(item, key)
      if (target) return target
    }
    return null
  }
  if (!value || typeof value !== 'object') return null

  const record = value as Record<string, unknown>
  if (key in record) return exportTarget(record[key], key)

  if (key === '.' && !Object.keys(record).some((entry) => entry.startsWith('.'))) {
    for (const condition of ['types', 'import', 'require', 'node', 'browser', 'default']) {
      if (condition in record) {
        const target = exportTarget(record[condition], key)
        if (target) return target
      }
    }
  }
  return null
}

function resolveTypesEntry(pkgDir: string, specifierSubpath: string): string | null {
  const pkg = readJson(join(pkgDir, 'package.json'))
  const candidates: string[] = []

  if (specifierSubpath) {
    const target = exportTarget(pkg?.exports, `./${specifierSubpath}`)
    if (target) candidates.push(resolve(pkgDir, target))
    candidates.push(join(pkgDir, specifierSubpath))
  } else {
    if (typeof pkg?.types === 'string') candidates.push(resolve(pkgDir, pkg.types))
    if (typeof pkg?.typings === 'string') candidates.push(resolve(pkgDir, pkg.typings))
    const target = exportTarget(pkg?.exports, '.')
    if (target) candidates.push(resolve(pkgDir, target))
    candidates.push(join(pkgDir, 'index'))
  }

  for (const candidate of candidates) {
    const file = resolveFileCandidate(candidate)
    if (file) return file
  }
  return null
}

function locatePackageTypes(
  importName: string,
  roots: string[],
  subpath: string
): PackageLocation | null {
  const candidates: Array<{ dir: string; version: string }> = []

  for (const root of roots) {
    const direct = join(root, importName)
    if (isDirectory(direct)) {
      candidates.push({
        dir: direct,
        version: String(readJson(join(direct, 'package.json'))?.version ?? '0.0.0')
      })
    }
  }

  const typesName = typesPackageName(importName)
  const typesDirectory = typesName.slice('@types/'.length)
  for (const root of roots) {
    const typesDir = join(root, '@types', typesDirectory)
    if (isDirectory(typesDir)) {
      candidates.push({
        dir: typesDir,
        version: String(readJson(join(typesDir, 'package.json'))?.version ?? '0.0.0')
      })
    }
  }

  for (const candidate of candidates) {
    if (resolveTypesEntry(candidate.dir, subpath)) {
      return {
        importName,
        dir: candidate.dir,
        version: candidate.version
      }
    }
  }
  return null
}

function virtualRoot(importName: string): string {
  return `file:///jssandbox/node_modules/${importName}`
}

function virtualFile(importName: string, pkgDir: string, file: string): string | null {
  const rel = toPosix(relative(pkgDir, file))
  if (!rel || rel.startsWith('../')) return null
  return `${virtualRoot(importName)}/${rel}`
}

function addVirtualFile(
  ctx: TypeContext,
  pkg: PackageLocation,
  absolutePath: string,
  content: string
): string | null {
  const path = virtualFile(pkg.importName, pkg.dir, absolutePath)
  if (!path) return null
  ctx.files.set(path, { path, content })
  return path
}

async function addPackageJson(
  ctx: TypeContext,
  pkg: PackageLocation,
  entryFile: string
): Promise<void> {
  const path = `${virtualRoot(pkg.importName)}/package.json`
  if (ctx.files.has(path)) return
  const types = toPosix(relative(pkg.dir, entryFile))
  if (!types || types.startsWith('../')) return
  const content = JSON.stringify(
    { name: pkg.importName, version: pkg.version, types },
    null,
    2
  )
  ctx.files.set(path, { path, content })
}

function fileReferences(content: string): {
  relative: string[]
  packages: string[]
  referenceTypes: string[]
} {
  const relativeRefs = new Set<string>()
  const packageRefs = new Set<string>()
  const referenceTypes = new Set<string>()

  const patterns = [
    /(?:import|export)\s+(?:type\s+)?(?:[^'"]*?\s+from\s+)?['"]([^'"]+)['"]/g,
    /\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)/g,
    /\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g
  ]

  const addSpecifier = (specifier: string) => {
    if (!specifier) return
    if (specifier.startsWith('.')) {
      relativeRefs.add(specifier)
    } else if (
      !specifier.startsWith('/') &&
      !specifier.includes(':') &&
      !BUILTINS.has(specifier)
    ) {
      packageRefs.add(specifier)
    }
  }

  for (const pattern of patterns) {
    let match: RegExpExecArray | null
    while ((match = pattern.exec(content)) !== null) addSpecifier(match[1]?.trim() ?? '')
  }

  const pathPattern = /\/\/\/\s*<reference\s+path=['"]([^'"]+)['"]/g
  let pathMatch: RegExpExecArray | null
  while ((pathMatch = pathPattern.exec(content)) !== null) {
    relativeRefs.add(pathMatch[1])
  }

  const typesPattern = /\/\/\/\s*<reference\s+types=['"]([^'"]+)['"]/g
  let typesMatch: RegExpExecArray | null
  while ((typesMatch = typesPattern.exec(content)) !== null) {
    const name = typesMatch[1]?.trim()
    if (name && name !== 'node' && !BUILTINS.has(name)) referenceTypes.add(name)
  }

  return {
    relative: [...relativeRefs],
    packages: [...packageRefs, ...referenceTypes],
    referenceTypes: [...referenceTypes]
  }
}

function resolveRelativeType(fromFile: string, specifier: string): string | null {
  const base = resolve(dirname(fromFile), specifier)
  return resolveFileCandidate(base)
}

async function addTypeFile(
  ctx: TypeContext,
  pkg: PackageLocation,
  absolutePath: string,
  depth: number
): Promise<void> {
  if (ctx.files.size >= MAX_FILES || ctx.bytes >= MAX_BYTES) {
    ctx.truncated = true
    return
  }
  if (ctx.visitedFiles.has(absolutePath)) return
  ctx.visitedFiles.add(absolutePath)

  let content: string
  try {
    if (!isFile(absolutePath)) return
    const info = statSync(absolutePath)
    if (info.size > MAX_FILE_BYTES) {
      ctx.truncated = true
      return
    }
    content = await readFile(absolutePath, 'utf8')
  } catch {
    return
  }

  ctx.bytes += content.length
  if (!addVirtualFile(ctx, pkg, absolutePath, content)) return

  if (depth >= MAX_DEPTH) {
    ctx.truncated = true
    return
  }

  const references = fileReferences(content)
  for (const relativeSpecifier of references.relative) {
    const resolved = resolveRelativeType(absolutePath, relativeSpecifier)
    if (resolved) await addTypeFile(ctx, pkg, resolved, depth + 1)
  }

  for (const dependency of references.packages) {
    await addPackage(ctx, dependency, depth + 1, false)
  }
}

async function addPackage(
  ctx: TypeContext,
  specifier: string,
  depth: number,
  topLevel: boolean
): Promise<void> {
  const name = packageNameFromSpecifier(specifier)
  if (!name || BUILTINS.has(name)) return
  if (depth > MAX_DEPTH) {
    ctx.truncated = true
    return
  }

  const subpath = subpathFromSpecifier(specifier)
  const key = `${name}|${subpath}`
  if (ctx.visitedPackages.has(key)) return
  ctx.visitedPackages.add(key)

  const location = locatePackageTypes(name, ctx.roots, subpath)
  if (!location) {
    if (topLevel) ctx.missing.add(name)
    return
  }

  if (topLevel) ctx.packages.add(name)

  const rootEntry = resolveTypesEntry(location.dir, '')
  if (rootEntry) {
    await addPackageJson(ctx, location, rootEntry)
    await addTypeFile(ctx, location, rootEntry, depth)
  }

  if (subpath) {
    const subEntry = resolveTypesEntry(location.dir, subpath)
    if (subEntry) {
      await addTypeFile(ctx, location, subEntry, depth)
    } else if (topLevel) {
      ctx.missing.add(name)
    }
  }
}

export class TypeService {
  constructor(private readonly fallbackRoots: string[] = []) {}

  async load(request: TypeRequest): Promise<TypeBundle> {
    const empty: TypeBundle = { files: [], packages: [], missing: [], truncated: false }
    if (!request || typeof request.cwd !== 'string' || typeof request.code !== 'string') {
      return empty
    }

    const workspaceModules = join(request.cwd, 'node_modules')
    const roots = [workspaceModules, ...this.fallbackRoots].filter(
      (root, index, all) => !!root && all.indexOf(root) === index
    )

    const ctx: TypeContext = {
      roots,
      files: new Map(),
      packages: new Set(),
      missing: new Set(),
      visitedFiles: new Set(),
      visitedPackages: new Set(),
      bytes: 0,
      truncated: false
    }

    const specifiers = extractSpecifiers(request.code).slice(0, MAX_TOP_LEVEL_IMPORTS)
    for (const specifier of specifiers) {
      await addPackage(ctx, specifier, 0, true)
    }

    return {
      files: [...ctx.files.values()].sort((a, b) => a.path.localeCompare(b.path)),
      packages: [...ctx.packages].sort(),
      missing: [...ctx.missing].sort(),
      truncated: ctx.truncated
    }
  }
}

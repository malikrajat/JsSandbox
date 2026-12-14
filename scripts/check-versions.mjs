import { readFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { join } from 'node:path'

const root = process.cwd()
const errors = []

async function read(path) {
  return readFile(join(root, path), 'utf8')
}

async function json(path) {
  return JSON.parse(await read(path))
}

const packageJson = await json('package.json')
const version = packageJson.version
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  errors.push(`package.json has an invalid version: ${version}`)
}

const packageLock = await json('package-lock.json')
if (packageLock.version !== version) {
  errors.push(`package-lock.json version ${packageLock.version} != ${version}`)
}
if (packageLock.packages?.['']?.version !== version) {
  errors.push(`package-lock.json root package version != ${version}`)
}

const tauri = await json('src-tauri/tauri.conf.json')
if (tauri.version !== version) {
  errors.push(`src-tauri/tauri.conf.json version ${tauri.version} != ${version}`)
}

const cargo = await read('src-tauri/Cargo.toml')
const cargoVersion = cargo.match(/^\[package\][\s\S]*?^version = "([^"]+)"/m)?.[1]
if (cargoVersion !== version) {
  errors.push(`src-tauri/Cargo.toml version ${cargoVersion} != ${version}`)
}

const cargoLock = await read('src-tauri/Cargo.lock')
const lockVersion = cargoLock.match(
  /\[\[package\]\]\s*\nname = "jssandbox"\s*\nversion = "([^"]+)"/
)?.[1]
if (lockVersion !== version) {
  errors.push(`src-tauri/Cargo.lock jssandbox version ${lockVersion} != ${version}`)
}

const readme = await read('README.md')
const readmeVersion = readme.match(/\*\*Version (\d+\.\d+\.\d+)\*\*/)?.[1]
if (readmeVersion !== version) {
  errors.push(`README.md version ${readmeVersion} != ${version}`)
}

const license = await read('LICENSE')
const licenseVersion = license.match(/^JsSandbox (\d+\.\d+\.\d+)/m)?.[1]
if (licenseVersion !== version) {
  errors.push(`LICENSE version ${licenseVersion} != ${version}`)
}

const feed = await json('docs/update-feed.example.json')
if (feed.version !== version) {
  errors.push(`docs/update-feed.example.json version ${feed.version} != ${version}`)
}

const engineManifest = 'src-tauri/resources/engine/package.json'
if (existsSync(join(root, engineManifest))) {
  const engine = await json(engineManifest)
  if (engine.version !== version) {
    errors.push(`${engineManifest} version ${engine.version} != ${version}`)
  }
}

if (errors.length > 0) {
  console.error('Version mismatch:')
  for (const error of errors) console.error(`  - ${error}`)
  process.exit(1)
}

console.log(`Version ${version} is consistent across the project.`)

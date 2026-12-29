import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

test('every registered Tauri command has an app permission granted to the main window', () => {
  const lib = readFileSync('src-tauri/src/lib.rs', 'utf8')
  const handler = lib.match(/generate_handler!\[([\s\S]*?)\]/)?.[1] ?? ''
  const commands = [...handler.matchAll(/commands::(\w+)/g)].map((match) => match[1])
  assert.ok(commands.length > 0)

  const build = readFileSync('src-tauri/build.rs', 'utf8')
  const manifestCommands = [...build.matchAll(/"([a-z_]+)"/g)].map((match) => match[1])
  const capability = JSON.parse(readFileSync('src-tauri/capabilities/default.json', 'utf8'))
  const granted = capability.permissions
    .filter((permission) => permission.startsWith('allow-'))
    .map((permission) => permission.slice('allow-'.length).replaceAll('-', '_'))

  assert.deepEqual([...manifestCommands].sort(), [...commands].sort())
  assert.deepEqual([...granted].sort(), [...commands].sort())
  assert.equal(capability.permissions.includes('core:default'), false)
})
